/**
 * Point d'entrée du serveur. Variables d'environnement :
 *   PORT (3000), HOST (toutes les interfaces), DATA_DIR (./data),
 *   UQO_ADMIN_PASSWORD (facultatif), TRUST_PROXY=1 derrière un relais HTTPS.
 * Commande : node server/index.ts mot-de-passe   → change le mot de passe.
 */
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { BUILDINGS } from '../shared/sites.ts'
import type { Building } from '../shared/types.ts'
import { createApp } from './app.ts'
import { Auth, MIN_PASSWORD_LENGTH } from './auth.ts'
import { StaticFiles } from './static.ts'
import { Store } from './store.ts'

const root = join(import.meta.dirname, '..')
const dataDir = process.env.DATA_DIR ?? join(root, 'data')
const auth = new Auth(join(dataDir, 'admin.json'))

if (process.argv[2] === 'mot-de-passe') {
  const prompt = createInterface({ input: stdin, output: stdout })
  const password = await prompt.question(`Nouveau mot de passe (${MIN_PASSWORD_LENGTH} caractères ou plus) : `)
  prompt.close()
  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error('Mot de passe trop court : rien n’a été changé.')
    process.exit(1)
  }
  await auth.setPassword(password)
  console.log('Mot de passe enregistré. Redémarrez le serveur pour l’appliquer.')
  process.exit(0)
}

// un pavillon devient modifiable dès que son plan est déposé dans src/data/buildings
const plansDir = join(root, 'src/data/buildings')
const buildings: Record<string, Building> = {}
for (const file of await readdir(plansDir)) {
  const id = file.replace(/\.json$/, '')
  if (BUILDINGS.has(id)) buildings[id] = JSON.parse(await readFile(join(plansDir, file), 'utf8')) as Building
  else console.warn(`Plan ignoré : « ${file} » ne correspond à aucun pavillon de src/data/sites.json.`)
}
const store = new Store(join(dataDir, 'modifications.json'), buildings)
await store.load()
const created = await auth.load(process.env.UQO_ADMIN_PASSWORD)
const port = Number(process.env.PORT ?? 3000)
const app = createApp({ store, auth, files: new StaticFiles(join(root, 'dist')), trustProxy: process.env.TRUST_PROXY === '1' })

app.listen(port, process.env.HOST, () => {
  console.log(`Carte de l’UQO : http://localhost:${port}   (administration : /admin)`)
  if (created) console.log(`\nMot de passe d’administration créé : ${created}\nNotez-le : il ne sera plus affiché. Pour le changer : npm run mot-de-passe\n`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    app.close()
    app.closeAllConnections()
    process.exit(0)
  })
