/**
 * Conserve les modifications de l'administration (noms, libellés, bornes) dans
 * un fichier JSON. Chaque écriture est validée puis remplacée d'un seul coup,
 * pour qu'une panne ne laisse jamais un fichier à moitié écrit.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { EMPTY_OVERRIDES, type Bilingual, type Building, type Kiosk, type Overrides, type SpaceOverride } from '../shared/types.ts'

/** Saisie refusée ; le message est un code traduit par l'interface. */
export class ValidationError extends Error {}

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') throw new ValidationError(`${field}_invalid`)
  // caractères de contrôle et espaces multiples retirés
  const clean = value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim()
  if (clean.length > max) throw new ValidationError(`${field}_too_long`)
  return clean
}

export class Store {
  private readonly file: string
  private readonly building: Building
  private readonly spaceIds: Set<string>
  private data: Overrides = structuredClone(EMPTY_OVERRIDES)
  private queue: Promise<unknown> = Promise.resolve()
  private readonly listeners = new Set<(revision: number) => void>()

  constructor(file: string, building: Building) {
    this.file = file
    this.building = building
    this.spaceIds = new Set(building.spaces.map((space) => space.id))
  }

  /** Lit le fichier au démarrage ; un fichier absent donne une carte sans modification. */
  async load(): Promise<void> {
    let raw: string
    try {
      raw = await readFile(this.file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      throw error
    }
    const parsed = JSON.parse(raw) as Overrides
    this.data = { revision: parsed.revision ?? 0, spaces: parsed.spaces ?? {}, kiosks: parsed.kiosks ?? [] }
  }

  get overrides(): Overrides {
    return this.data
  }

  onChange(listener: (revision: number) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  setSpace(id: string, input: unknown): Promise<Overrides> {
    if (!this.spaceIds.has(id)) throw new ValidationError('space_unknown')
    const change = this.parseSpace(input)
    return this.commit((data) => {
      if (Object.keys(change).length) data.spaces[id] = change
      else delete data.spaces[id]
    })
  }

  resetSpace(id: string): Promise<Overrides> {
    if (!this.spaceIds.has(id)) throw new ValidationError('space_unknown')
    return this.commit((data) => void delete data.spaces[id])
  }

  setKiosk(id: string, input: unknown): Promise<Overrides> {
    const kiosk = this.parseKiosk(id, input)
    return this.commit((data) => {
      const at = data.kiosks.findIndex((item) => item.id === id)
      if (at >= 0) data.kiosks[at] = kiosk
      else if (data.kiosks.length >= 200) throw new ValidationError('kiosk_limit')
      else data.kiosks.push(kiosk)
    })
  }

  removeKiosk(id: string): Promise<Overrides> {
    return this.commit((data) => void (data.kiosks = data.kiosks.filter((item) => item.id !== id)))
  }

  private parseSpace(input: unknown): SpaceOverride {
    if (!isObject(input)) throw new ValidationError('body_invalid')
    const out: SpaceOverride = {}
    if (input.code !== undefined) {
      out.code = text(input.code, 'code', 20)
      if (!out.code) throw new ValidationError('code_empty')
    }
    if (input.label !== undefined) {
      if (!isObject(input.label)) throw new ValidationError('label_invalid')
      const label: Bilingual = { fr: text(input.label.fr ?? '', 'label', 80), en: text(input.label.en ?? '', 'label', 80) }
      // un seul champ rempli sert dans les deux langues
      out.label = { fr: label.fr || label.en, en: label.en || label.fr }
    }
    if (input.keywords !== undefined) out.keywords = text(input.keywords, 'keywords', 200)
    if (input.hidden !== undefined) {
      if (typeof input.hidden !== 'boolean') throw new ValidationError('hidden_invalid')
      if (input.hidden) out.hidden = true
    }
    return out
  }

  private parseKiosk(id: string, input: unknown): Kiosk {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) throw new ValidationError('kiosk_id_invalid')
    if (!isObject(input)) throw new ValidationError('body_invalid')
    const name = text(input.name, 'name', 60)
    if (!name) throw new ValidationError('name_empty')
    const floor = this.building.floors.find((item) => item.id === input.floor)
    if (!floor) throw new ValidationError('floor_unknown')
    const p = input.p
    if (!Array.isArray(p) || p.length !== 2 || !p.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 500))
      throw new ValidationError('position_invalid')
    const heading = input.heading
    if (typeof heading !== 'number' || !Number.isFinite(heading)) throw new ValidationError('heading_invalid')
    return { id, name, floor: floor.id, p: [p[0], p[1]], heading: ((Math.round(heading) % 360) + 360) % 360 }
  }

  /** Applique une modification à une copie, l'écrit, puis la publie ; les écritures se suivent une à une. */
  private commit(change: (data: Overrides) => void): Promise<Overrides> {
    const run = this.queue.then(async () => {
      const next = structuredClone(this.data)
      change(next)
      next.revision++
      await mkdir(dirname(this.file), { recursive: true })
      const temporary = `${this.file}.tmp`
      await writeFile(temporary, JSON.stringify(next, null, 2))
      await rename(temporary, this.file)
      this.data = next
      this.listeners.forEach((listener) => listener(next.revision))
      return next
    })
    this.queue = run.catch(() => undefined)
    return run
  }
}
