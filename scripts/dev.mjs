/**
 * Lance en parallèle le serveur Node (API) et Vite (interface) pour le
 * développement. Fonctionne sous Windows, macOS et Linux.
 */
import { spawn } from 'node:child_process'

const children = [
  spawn(process.execPath, ['--watch', 'server/index.ts'], { stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' }),
]
const stop = () => children.forEach((child) => child.kill())
children.forEach((child) => child.on('exit', stop))
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
