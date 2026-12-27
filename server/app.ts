/**
 * Serveur HTTP de la carte : application, lecture publique des modifications,
 * diffusion en direct aux écrans ouverts et API d'administration protégée.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { Auth as AuthType } from './auth.ts'
import { Auth } from './auth.ts'
import type { StaticFiles } from './static.ts'
import { ConflictError, ValidationError, type Store } from './store.ts'

const MAX_BODY = 16 * 1024
/** Un étage entier redessiné tient largement dans cette limite. */
const MAX_LAYOUT = 1024 * 1024
const HEARTBEAT = 25_000

class HttpError extends Error {
  readonly status: number
  constructor(status: number, code: string) {
    super(code)
    this.status = status
  }
}

export interface AppOptions {
  store: Store
  auth: AuthType
  files: StaticFiles
  /** Vrai derrière un relais HTTPS de confiance (en-têtes X-Forwarded-*). */
  trustProxy?: boolean
}

async function readJson(request: IncomingMessage, limit = MAX_BODY): Promise<unknown> {
  if (!/^application\/json\b/i.test(request.headers['content-type'] ?? '')) throw new HttpError(415, 'json_required')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > limit) throw new HttpError(413, 'body_too_large')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'json_invalid')
  }
}

function sessionToken(request: IncomingMessage): string | undefined {
  return /(?:^|;\s*)uqo_admin=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1]
}

/** Refuse les écritures lancées depuis un autre site. */
function checkOrigin(request: IncomingMessage): void {
  const { origin } = request.headers
  const site = request.headers['sec-fetch-site']
  if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'origin_refused')
  if (!site && origin && URL.parse(origin)?.host !== request.headers.host) throw new HttpError(403, 'origin_refused')
}

export function createApp({ store, auth, files, trustProxy = false }: AppOptions): Server {
  const streams = new Set<ServerResponse>()
  store.onChange((revision) => streams.forEach((stream) => stream.write(`data: ${revision}\n\n`)))

  const json = (response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
    response.end(JSON.stringify(body))
  }

  const forwarded = (request: IncomingMessage, name: string) => (trustProxy ? String(request.headers[name] ?? '').split(',').at(-1)!.trim() : '')

  async function api(request: IncomingMessage, response: ServerResponse, path: string): Promise<void> {
    const method = request.method ?? 'GET'
    if (method === 'GET' && path === '/overrides') return json(response, 200, store.overrides)
    if (method === 'GET' && path === '/session') return json(response, 200, { admin: auth.isValid(sessionToken(request)) })
    if (method === 'GET' && path === '/events') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
      response.write(`retry: 5000\ndata: ${store.overrides.revision}\n\n`)
      streams.add(response)
      const heartbeat = setInterval(() => response.write(':\n\n'), HEARTBEAT)
      response.on('close', () => {
        clearInterval(heartbeat)
        streams.delete(response)
      })
      return
    }
    if (method === 'GET') throw new HttpError(404, 'not_found')

    checkOrigin(request)
    const secure = forwarded(request, 'x-forwarded-proto') === 'https'
    if (method === 'POST' && path === '/login') {
      const client = forwarded(request, 'x-forwarded-for') || request.socket.remoteAddress || 'inconnu'
      const wait = auth.retryAfter(client)
      if (wait) return json(response, 429, { error: 'too_many_attempts', retryAfter: wait }, { 'Retry-After': String(wait) })
      const body = (await readJson(request)) as { password?: unknown } | null
      const token = typeof body?.password === 'string' && body.password.length <= 200 ? await auth.login(client, body.password) : null
      if (!token) throw new HttpError(401, 'wrong_password')
      return json(response, 200, { admin: true }, { 'Set-Cookie': Auth.cookie(token, secure) })
    }
    if (method === 'POST' && path === '/logout') {
      auth.logout(sessionToken(request))
      return json(response, 200, { admin: false }, { 'Set-Cookie': Auth.cookie('', secure) })
    }

    if (!auth.isValid(sessionToken(request))) throw new HttpError(401, 'login_required')
    // /kiosks/<borne>, /buildings/<pavillon>/spaces/<local> ou /buildings/<pavillon>/layouts/<étage>
    const [, building, inside, insideId, kioskId] = /^\/(?:buildings\/([a-z0-9-]+)\/(spaces|layouts)\/([^/]+)|kiosks\/([^/]+))$/.exec(path) ?? []
    const kind = inside ?? 'kiosks'
    const rawId = insideId ?? kioskId
    if (!rawId) throw new HttpError(404, 'not_found')
    let id: string
    try {
      id = decodeURIComponent(rawId)
    } catch {
      throw new HttpError(400, 'id_invalid')
    }
    if (method === 'PUT' && kind === 'layouts') return json(response, 200, await store.setLayout(building, id, await readJson(request, MAX_LAYOUT)))
    if (method === 'PUT') {
      const body = await readJson(request)
      return json(response, 200, await (kind === 'spaces' ? store.setSpace(building, id, body) : store.setKiosk(id, body)))
    }
    if (method === 'DELETE' && kind !== 'layouts') return json(response, 200, await (kind === 'spaces' ? store.resetSpace(building, id) : store.removeKiosk(id)))
    throw new HttpError(405, 'method_not_allowed')
  }

  return createServer((request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'same-origin')
    response.setHeader('X-Frame-Options', 'SAMEORIGIN')
    response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'")
    const handle = async () => {
      const url = URL.parse(request.url ?? '/', 'http://localhost')
      if (!url) throw new HttpError(400, 'url_invalid')
      if (url.pathname.startsWith('/api/')) return api(request, response, url.pathname.slice(4))
      if (request.method !== 'GET' && request.method !== 'HEAD') throw new HttpError(405, 'method_not_allowed')
      let pathname: string
      try {
        pathname = decodeURIComponent(url.pathname)
      } catch {
        throw new HttpError(400, 'url_invalid')
      }
      if (pathname.includes('\0')) throw new HttpError(400, 'url_invalid')
      return files.serve(request, response, pathname)
    }
    handle().catch((error: unknown) => {
      const status = error instanceof HttpError ? error.status : error instanceof ValidationError ? 400 : error instanceof ConflictError ? 409 : 500
      if (status === 500) console.error(error)
      if (response.headersSent) return void response.end()
      json(response, status, { error: status === 500 ? 'server_error' : (error as Error).message })
    })
  })
}
