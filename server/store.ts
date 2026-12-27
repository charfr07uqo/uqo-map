/**
 * Conserve les modifications de l'administration (noms, bornes, plan) dans un
 * fichier JSON. Chaque écriture est validée puis remplacée d'un seul coup,
 * pour qu'une panne ne laisse jamais un fichier à moitié écrit.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { isSimpleRing } from '../shared/shape.ts'
import { DEFAULT_BUILDING } from '../shared/sites.ts'
import {
  doorKey, EMPTY_LAYOUT, EMPTY_OVERRIDES, NO_CHANGES, type Bilingual, type Building, type BuildingOverrides, type Door, type FloorId, type FloorLayout, type Kiosk, type Overrides, type Ring,
  type Space, type SpaceOverride, type SpaceShape,
} from '../shared/types.ts'

/** Saisie refusée ; le message est un code traduit par l'interface. */
export class ValidationError extends Error {}

/** Quelqu'un d'autre a enregistré entre-temps. */
export class ConflictError extends Error {}

type Json = Record<string, unknown>

const KINDS = ['room', 'corridor', 'washroom', 'stair', 'elevator']
const SECTORS = ['', 'A', 'B', 'C', 'D', 'E', 'F', 'R']
/** Les cages d'escalier et d'ascenseur relient les étages : leur nature ne change pas. */
const isFixed = (kind: string): boolean => kind === 'stair' || kind === 'elevator'

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') throw new ValidationError(`${field}_invalid`)
  // caractères de contrôle et espaces multiples retirés
  const clean = value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim()
  if (clean.length > max) throw new ValidationError(`${field}_too_long`)
  return clean
}

function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new ValidationError('layout_invalid')
  return value
}

/** Coordonnée en mètres, arrondie au millimètre. */
function metres(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 500) throw new ValidationError('layout_invalid')
  return Math.round(value * 1000) / 1000
}

/** Plan d'un pavillon, avec ses locaux indexés. */
interface Plans {
  id: string
  building: Building
  spaces: Map<string, Space>
}

/** Fichier écrit avant l'ajout des autres pavillons : tout appartenait au premier. */
type LegacyOverrides = Partial<BuildingOverrides>

export class Store {
  private readonly file: string
  private readonly plans: Map<string, Plans>
  private data: Overrides = structuredClone(EMPTY_OVERRIDES)
  private queue: Promise<unknown> = Promise.resolve()
  private readonly listeners = new Set<(revision: number) => void>()

  /** Seuls les pavillons dont le plan est fourni acceptent des modifications. */
  constructor(file: string, buildings: Record<string, Building>) {
    this.file = file
    this.plans = new Map(Object.entries(buildings).map(([id, building]) => [id, { id, building, spaces: new Map(building.spaces.map((space) => [space.id, space])) }]))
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
    const parsed = JSON.parse(raw) as Partial<Overrides> & LegacyOverrides
    const legacy: Overrides['buildings'] = parsed.spaces || parsed.layouts ? { [DEFAULT_BUILDING]: { spaces: parsed.spaces ?? {}, layouts: parsed.layouts ?? {} } } : {}
    this.data = {
      revision: parsed.revision ?? 0,
      buildings: parsed.buildings ?? legacy,
      kiosks: (parsed.kiosks ?? []).map((kiosk) => ({ ...kiosk, building: kiosk.building ?? DEFAULT_BUILDING })),
    }
  }

  get overrides(): Overrides {
    return this.data
  }

  onChange(listener: (revision: number) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private planOf(building: unknown): Plans {
    const plans = typeof building === 'string' ? this.plans.get(building) : undefined
    if (!plans) throw new ValidationError('building_unknown')
    return plans
  }

  /** Vérifie que le local vient du plan, ou de l'éditeur. */
  private checkSpace(plans: Plans, id: string): void {
    const { layouts } = this.data.buildings[plans.id] ?? NO_CHANGES
    if (!plans.spaces.has(id) && !Object.values(layouts).some((layout) => Object.hasOwn(layout.spaces, id))) throw new ValidationError('space_unknown')
  }

  setSpace(building: string, id: string, input: unknown): Promise<Overrides> {
    const plans = this.planOf(building)
    this.checkSpace(plans, id)
    const change = this.parseSpace(input)
    return this.commitTo(plans, ({ spaces }) => {
      if (Object.keys(change).length) spaces[id] = change
      else delete spaces[id]
    })
  }

  resetSpace(building: string, id: string): Promise<Overrides> {
    const plans = this.planOf(building)
    this.checkSpace(plans, id)
    return this.commitTo(plans, ({ spaces }) => void delete spaces[id])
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

  /** Remplace le plan modifié d'un étage ; refusé si la version de départ n'est plus la dernière. */
  setLayout(building: string, floor: string, input: unknown): Promise<Overrides> {
    const plans = this.planOf(building)
    const id = this.floorId(plans, floor)
    const layout = this.parseLayout(plans, id, input)
    return this.commitTo(plans, (data) => {
      const current = data.layouts[id]?.version ?? 0
      if (layout.version !== current) throw new ConflictError('layout_conflict')
      data.layouts[id] = { ...layout, version: current + 1 }
      // noms donnés à des locaux ajoutés puis supprimés
      for (const key of Object.keys(data.spaces)) if (key.startsWith(`${id}:`) && !plans.spaces.has(key) && !Object.hasOwn(layout.spaces, key)) delete data.spaces[key]
    })
  }

  private floorId({ building }: Plans, value: unknown): FloorId {
    const floor = building.floors.find((item) => item.id === value)
    if (!floor) throw new ValidationError('floor_unknown')
    return floor.id
  }

  private parseLayout({ building, spaces: planSpaces }: Plans, floor: FloorId, input: unknown): FloorLayout {
    if (!isObject(input) || !isObject(input.spaces) || !Number.isInteger(input.version)) throw new ValidationError('layout_invalid')
    const out: FloorLayout = { ...structuredClone(EMPTY_LAYOUT), version: input.version as number }
    const shapes = Object.entries(input.spaces)
    if (shapes.length > 1000) throw new ValidationError('layout_invalid')
    for (const [id, shape] of shapes) {
      const original = planSpaces.get(id)
      if (original ? original.floor !== floor : !new RegExp(`^${floor}:n[1-9]\\d{0,4}$`).test(id)) throw new ValidationError('space_unknown')
      out.spaces[id] = this.parseShape(shape, original)
    }
    out.removed = list(input.removed, 1000).map((id) => {
      const original = typeof id === 'string' ? planSpaces.get(id) : undefined
      if (!original || original.floor !== floor || isFixed(original.kind) || Object.hasOwn(out.spaces, original.id)) throw new ValidationError('layout_invalid')
      return original.id
    })
    out.addedDoors = list(input.addedDoors, 1000).map((door): Door => {
      const [a, b, c, d, outside] = list(door, 5).map(metres)
      const width = Math.hypot(c - a, d - b)
      if (!(width > 0.4 && width < 10) || (outside !== 0 && outside !== 1)) throw new ValidationError('layout_invalid')
      return [a, b, c, d, outside]
    })
    const doors = new Set(building.floors.find((item) => item.id === floor)!.doors.map(doorKey))
    out.removedDoors = list(input.removedDoors, 2000).map((key) => {
      if (typeof key !== 'string' || !doors.has(key)) throw new ValidationError('layout_invalid')
      return key
    })
    // absents des plans enregistrés avant l'ajout de ce réglage
    const present = (id: unknown): id is string => typeof id === 'string' && !out.removed.includes(id) && (planSpaces.get(id)?.floor === floor || Object.hasOwn(out.spaces, id))
    const standing = new Set([...doors].filter((key) => !out.removedDoors.includes(key)).concat(out.addedDoors.map(doorKey)))
    out.restrictedSpaces = list(input.restrictedSpaces ?? [], 2000).map((id) => {
      if (!present(id)) throw new ValidationError('layout_invalid')
      return id
    })
    out.restrictedDoors = list(input.restrictedDoors ?? [], 3000).map((key) => {
      if (typeof key !== 'string' || !standing.has(key)) throw new ValidationError('layout_invalid')
      return key
    })
    return out
  }

  private parseShape(input: unknown, original: Space | undefined): SpaceShape {
    if (!isObject(input)) throw new ValidationError('layout_invalid')
    const rings = list(input.rings, 30).map((ring): Ring => list(ring, 1600).map(metres))
    if (!rings.length || rings.some((ring) => ring.length < 6 || ring.length % 2 || !isSimpleRing(ring))) throw new ValidationError('shape_invalid')
    const { kind, sector } = input
    if (!KINDS.includes(kind as string) || !SECTORS.includes(sector as string)) throw new ValidationError('layout_invalid')
    if (original ? (isFixed(original.kind) || isFixed(kind as string)) && kind !== original.kind : isFixed(kind as string)) throw new ValidationError('layout_invalid')
    const shape: SpaceShape = { rings, kind: kind as SpaceShape['kind'], sector: sector as SpaceShape['sector'] }
    const code = !original && input.code !== undefined ? text(input.code, 'code', 20) : ''
    return code ? { ...shape, code } : shape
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
    const plans = this.planOf(input.building)
    const floor = this.floorId(plans, input.floor)
    const p = input.p
    if (!Array.isArray(p) || p.length !== 2 || !p.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 5000))
      throw new ValidationError('position_invalid')
    const heading = input.heading
    if (typeof heading !== 'number' || !Number.isFinite(heading)) throw new ValidationError('heading_invalid')
    return { id, name, building: plans.id, floor, p: [p[0], p[1]], heading: ((Math.round(heading) % 360) + 360) % 360 }
  }

  /** Modifie un seul pavillon. */
  private commitTo({ id }: Plans, change: (data: BuildingOverrides) => void): Promise<Overrides> {
    return this.commit((data) => change((data.buildings[id] ??= structuredClone(NO_CHANGES))))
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
