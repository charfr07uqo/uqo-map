/**
 * Accès à l'administration : mot de passe unique haché avec scrypt, sessions en
 * mémoire et ralentissement des essais répétés.
 */
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, length: number) => Promise<Buffer>

const SESSION_HOURS = 12
const MAX_FAILURES = 6
const LOCK_MINUTES = 10
export const MIN_PASSWORD_LENGTH = 10

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  return `scrypt:${salt.toString('hex')}:${(await scrypt(password, salt, 64)).toString('hex')}`
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [method, salt, hash] = stored.split(':')
  if (method !== 'scrypt' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'hex')
  return timingSafeEqual(expected, await scrypt(password, Buffer.from(salt, 'hex'), expected.length))
}

export class Auth {
  private readonly file: string
  private hash = ''
  private readonly sessions = new Map<string, number>()
  private readonly failures = new Map<string, { count: number; until: number }>()

  constructor(file: string) {
    this.file = file
  }

  /**
   * Prépare le mot de passe : variable d'environnement, sinon fichier, sinon
   * mot de passe aléatoire créé au premier démarrage.
   *
   * @returns Le mot de passe créé, à afficher une seule fois ; sinon null.
   */
  async load(fromEnvironment?: string): Promise<string | null> {
    if (fromEnvironment) {
      if (fromEnvironment.length < MIN_PASSWORD_LENGTH) throw new Error(`UQO_ADMIN_PASSWORD doit compter au moins ${MIN_PASSWORD_LENGTH} caractères.`)
      this.hash = await hashPassword(fromEnvironment)
      return null
    }
    try {
      this.hash = (JSON.parse(await readFile(this.file, 'utf8')) as { password: string }).password
      return null
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    const password = randomBytes(12).toString('base64url')
    await this.setPassword(password)
    return password
  }

  async setPassword(password: string): Promise<void> {
    this.hash = await hashPassword(password)
    await mkdir(dirname(this.file), { recursive: true })
    await writeFile(this.file, JSON.stringify({ password: this.hash }), { mode: 0o600 })
  }

  /** Secondes d'attente imposées à ce client ; 0 s'il peut essayer. */
  retryAfter(client: string): number {
    const entry = this.failures.get(client)
    return entry && entry.count >= MAX_FAILURES ? Math.max(0, Math.ceil((entry.until - Date.now()) / 1000)) : 0
  }

  /** Ouvre une session ; null si le mot de passe est faux. */
  async login(client: string, password: string): Promise<string | null> {
    const now = Date.now()
    for (const [key, entry] of this.failures) if (entry.until < now) this.failures.delete(key)
    // l'essai est compté avant la vérification : des requêtes simultanées ne contournent pas la limite
    const entry = this.failures.get(client) ?? { count: 0, until: 0 }
    entry.count++
    entry.until = now + LOCK_MINUTES * 60_000
    this.failures.set(client, entry)
    if (!(await verifyPassword(password, this.hash))) return null
    this.failures.delete(client)
    for (const [token, expiry] of this.sessions) if (expiry < now) this.sessions.delete(token)
    const token = randomBytes(32).toString('base64url')
    this.sessions.set(token, now + SESSION_HOURS * 3_600_000)
    return token
  }

  isValid(token: string | undefined): boolean {
    return token !== undefined && (this.sessions.get(token) ?? 0) > Date.now()
  }

  logout(token: string | undefined): void {
    if (token) this.sessions.delete(token)
  }

  static cookie(token: string, secure: boolean): string {
    const age = token ? SESSION_HOURS * 3600 : 0
    return `uqo_admin=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`
  }
}
