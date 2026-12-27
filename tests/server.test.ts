/** Vérifie l'API : accès protégé, validation, persistance, diffusion en direct. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import type { Overrides } from '../shared/types.ts'
import { createApp } from '../server/app.ts'
import { Auth } from '../server/auth.ts'
import { StaticFiles } from '../server/static.ts'
import { Store } from '../server/store.ts'
import { building } from './helpers.ts'

const PASSWORD = 'mot-de-passe-de-test'
let dir: string
let base: string
let cookie = ''
let app: ReturnType<typeof createApp>

const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(base + path, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'uqo-carte-'))
  await mkdir(join(dir, 'dist'))
  await writeFile(join(dir, 'dist', 'index.html'), '<title>accueil</title>')
  await writeFile(join(dir, 'secret.txt'), 'secret')
  const store = new Store(join(dir, 'data', 'modifications.json'), { tache: building })
  const auth = new Auth(join(dir, 'data', 'admin.json'))
  await auth.load(PASSWORD)
  app = createApp({ store, auth, files: new StaticFiles(join(dir, 'dist')) })
  await new Promise<void>((resolve) => app.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`
})
after(async () => {
  app.closeAllConnections()
  app.close()
  await rm(dir, { recursive: true })
})

test('sans session, aucune écriture', async () => {
  assert.equal((await call('PUT', '/api/buildings/tache/spaces/RDC:B-0250', { code: 'X' })).status, 401)
  assert.equal((await call('DELETE', '/api/kiosks/hall')).status, 401)
  assert.equal((await call('POST', '/api/login', { password: 'faux' })).status, 401)
})

test('connexion, modification, persistance et diffusion', async () => {
  const login = await call('POST', '/api/login', { password: PASSWORD })
  assert.equal(login.status, 200)
  const header = login.headers.get('set-cookie')!
  assert.match(header, /HttpOnly; SameSite=Strict/)
  cookie = header.split(';')[0]
  assert.deepEqual(await (await call('GET', '/api/session')).json(), { admin: true })

  const events = (await fetch(`${base}/api/events`)).body!.getReader()
  const decoder = new TextDecoder()
  assert.match(decoder.decode((await events.read()).value), /data: 0/)

  const saved = await call('PUT', '/api/buildings/tache/spaces/RDC:B-0250', { code: 'B-0250', label: { fr: 'GYMNASE', en: '' }, hidden: false })
  assert.equal(saved.status, 200)
  assert.match(decoder.decode((await events.read()).value), /data: 1/)
  await events.cancel()

  const overrides = (await (await call('GET', '/api/overrides')).json()) as Overrides
  assert.deepEqual(overrides.buildings.tache.spaces['RDC:B-0250'], { code: 'B-0250', label: { fr: 'GYMNASE', en: 'GYMNASE' } })
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'data', 'modifications.json'), 'utf8')), overrides)

  const reloaded = new Store(join(dir, 'data', 'modifications.json'), { tache: building })
  await reloaded.load()
  assert.deepEqual(reloaded.overrides, overrides)
})

test('les saisies invalides sont refusées', async () => {
  const cases: [string, string, unknown][] = [
    ['PUT', '/api/buildings/tache/spaces/RDC:INCONNU', {}], ['PUT', '/api/buildings/tache/spaces/RDC:B-0250', { code: '' }], ['PUT', '/api/buildings/tache/spaces/RDC:B-0250', { code: 'x'.repeat(21) }],
    ['PUT', '/api/buildings/tache/spaces/RDC:B-0250', { label: 'texte' }], ['PUT', '/api/buildings/tache/spaces/RDC:B-0250', []], ['PUT', '/api/kiosks/Hall%20B', { name: 'a' }],
    ['PUT', '/api/kiosks/hall', { name: 'Hall', building: 'tache', floor: '9', p: [0, 0], heading: 0 }], ['PUT', '/api/kiosks/hall', { name: 'Hall', building: 'tache', floor: 'RDC', p: [0, null], heading: 0 }],
    ['PUT', '/api/buildings/tache/spaces/__proto__', {}], ['PUT', '/api/buildings/lucien-brault/spaces/RDC:B-0250', {}], ['PUT', '/api/buildings/constructor/spaces/RDC:B-0250', {}],
    ['PUT', '/api/kiosks/hall', { name: 'Hall', floor: 'RDC', p: [0, 0], heading: 0 }], ['PUT', '/api/buildings/tache/spaces/%E0%A4%A', {}],
  ]
  for (const [method, path, body] of cases) assert.equal((await call(method, path, body)).status, 400, `${path} ${JSON.stringify(body)}`)
  assert.equal((await fetch(`${base}/api/buildings/tache/spaces/RDC:B-0250`, { method: 'PUT', headers: { cookie }, body: '{}' })).status, 415)
  assert.equal((await call('PUT', '/api/buildings/tache/spaces/RDC:B-0250', { keywords: 'x'.repeat(20_000) })).status, 413)
})

test('bornes : création, normalisation du cap et suppression', async () => {
  const saved = (await (await call('PUT', '/api/kiosks/hall-b', { name: 'Hall B', building: 'tache', floor: 'RDC', p: [1, 2], heading: -90 })).json()) as Overrides
  assert.deepEqual(saved.kiosks, [{ id: 'hall-b', name: 'Hall B', building: 'tache', floor: 'RDC', p: [1, 2], heading: 270 }])
  assert.deepEqual(((await (await call('DELETE', '/api/kiosks/hall-b')).json()) as Overrides).kiosks, [])
})

test('des écritures simultanées sont toutes conservées', async () => {
  const ids = building.spaces.slice(0, 20).map((space) => space.id)
  const results = await Promise.all(ids.map((id, i) => call('PUT', `/api/buildings/tache/spaces/${encodeURIComponent(id)}`, { code: `T${i}` })))
  assert.ok(results.every((r) => r.status === 200))
  const { spaces } = ((await (await call('GET', '/api/overrides')).json()) as Overrides).buildings.tache
  ids.forEach((id, i) => assert.equal(spaces[id].code, `T${i}`))
})

test('une écriture lancée depuis un autre site est refusée', async () => {
  assert.equal((await call('DELETE', '/api/buildings/tache/spaces/RDC:B-0250', undefined, { origin: 'https://exemple.test' })).status, 403)
})

test('fichiers : page d’accueil pour les adresses de l’application, rien hors du dossier', async () => {
  assert.match(await (await fetch(`${base}/borne/hall-b`)).text(), /accueil/)
  assert.equal((await fetch(`${base}/absent.js`)).status, 404)
  const escaped = await fetch(`${base}/..%2fsecret.txt`)
  assert.ok(!(await escaped.text()).includes('secret'))
})

test('trop d’essais de mot de passe bloquent le client', async () => {
  let status = 0
  for (let i = 0; i < 8; i++) status = (await call('POST', '/api/login', { password: 'faux' })).status
  assert.equal(status, 429)
})

test('plan modifié : validation, versions et noms des locaux ajoutés', async () => {
  const shape = { rings: [[0, 0, 4, 0, 4, 3, 0, 3]], kind: 'room', sector: 'B', code: 'B-9999' }
  const layout = { version: 0, spaces: { 'RDC:n1': shape }, removed: [], addedDoors: [[1, 0, 1.9, 0, 0]], removedDoors: [] }
  const put = (body: unknown, floor = 'RDC') => call('PUT', `/api/buildings/tache/layouts/${floor}`, body)
  const saved = await put(layout)
  assert.equal(saved.status, 200)
  assert.equal(((await saved.json()) as Overrides).buildings.tache.layouts.RDC?.version, 1)
  // la même version de départ une seconde fois : quelqu'un d'autre a déjà enregistré
  assert.equal((await put(layout)).status, 409)
  // un local ajouté peut recevoir un nom, qui disparaît avec lui
  assert.equal((await call('PUT', '/api/buildings/tache/spaces/RDC:n1', { label: { fr: 'Atelier', en: 'Workshop' } })).status, 200)
  const cleared = (await (await put({ version: 1, spaces: {}, removed: [], addedDoors: [], removedDoors: [] })).json()) as Overrides
  assert.equal(cleared.buildings.tache.layouts.RDC?.version, 2)
  assert.equal(cleared.buildings.tache.spaces['RDC:n1'], undefined)

  const stairs = building.spaces.find((space) => space.floor === 'RDC' && space.kind === 'stair')!
  const next = { ...layout, version: 2 }
  const refused: unknown[] = [
    null,
    { ...next, spaces: { 'RDC:n1': { ...shape, rings: [[0, 0, 2, 2, 2, 0, 0, 2]] } } },
    { ...next, spaces: { 'RDC:n1': { ...shape, rings: [[0, 0, 2, 2, 2, 1e9]] } } },
    { ...next, spaces: { 'RDC:n1': { ...shape, kind: 'elevator' } } },
    { ...next, spaces: { '__proto__x': shape } },
    { ...next, spaces: { '1:C1320': shape } },
    { ...next, removed: [stairs.id] },
    { ...next, addedDoors: [[1, 0, 1, 0, 0]] },
    { ...next, removedDoors: ['1,2,3,4'] },
  ]
  for (const body of refused) assert.equal((await put(body)).status, 400, JSON.stringify(body))
  assert.equal((await put(next, 'ZZ')).status, 400)
  assert.equal((await fetch(`${base}/api/buildings/tache/layouts/RDC`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) })).status, 401)
})

test('deux pavillons gardent leurs modifications séparées, même avec des locaux de même identifiant', async () => {
  const file = join(dir, 'deux', 'modifications.json')
  const store = new Store(file, { tache: building, 'lucien-brault': building })
  await store.setSpace('tache', 'RDC:B-0250', { code: 'T-1' })
  await store.setSpace('lucien-brault', 'RDC:B-0250', { code: 'L-1' })
  await store.resetSpace('tache', 'RDC:B-0250')
  const reloaded = new Store(file, { tache: building, 'lucien-brault': building })
  await reloaded.load()
  assert.deepEqual(reloaded.overrides.buildings.tache.spaces, {})
  assert.equal(reloaded.overrides.buildings['lucien-brault'].spaces['RDC:B-0250'].code, 'L-1')
})

test('un fichier écrit avant le multi-pavillon est repris pour Alexandre-Taché', async () => {
  const file = join(dir, 'ancien.json')
  await writeFile(file, JSON.stringify({ revision: 7, spaces: { 'RDC:B-0250': { code: 'X' } }, kiosks: [{ id: 'hall', name: 'Hall', floor: 'RDC', p: [1, 2], heading: 0 }], layouts: {} }))
  const store = new Store(file, { tache: building })
  await store.load()
  assert.equal(store.overrides.revision, 7)
  assert.equal(store.overrides.buildings.tache.spaces['RDC:B-0250'].code, 'X')
  assert.equal(store.overrides.kiosks[0].building, 'tache')
})
