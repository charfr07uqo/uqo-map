/**
 * Sert l'application construite (dossier dist) avec compression et mise en
 * cache ; toute adresse inconnue renvoie la page d'accueil de l'application.
 */
import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
}
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.webmanifest'])

interface Asset {
  type: string
  plain: Buffer
  br?: Buffer
  gzip?: Buffer
}

export class StaticFiles {
  private readonly root: string
  private readonly cache = new Map<string, Promise<Asset | null>>()

  constructor(root: string) {
    this.root = root
  }

  private read(path: string): Promise<Asset | null> {
    let asset = this.cache.get(path)
    if (!asset) {
      asset = this.load(path)
      this.cache.set(path, asset)
      // un fichier absent n'est pas retenu : la mémoire reste bornée au contenu de dist
      void asset.then((found) => found ?? this.cache.delete(path))
    }
    return asset
  }

  private async load(path: string): Promise<Asset | null> {
    let plain: Buffer
    try {
      plain = await readFile(path)
    } catch {
      return null
    }
    const extension = extname(path)
    const asset: Asset = { type: TYPES[extension] ?? 'application/octet-stream', plain }
    if (COMPRESSIBLE.has(extension)) {
      asset.gzip = await promisify(gzip)(plain)
      asset.br = await promisify(brotliCompress)(plain, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } })
    }
    return asset
  }

  async serve(request: IncomingMessage, response: ServerResponse, pathname: string): Promise<void> {
    const wanted = normalize(join(this.root, pathname))
    const inside = wanted.startsWith(this.root + sep)
    let asset = inside && extname(wanted) ? await this.read(wanted) : null
    const isFile = asset !== null
    if (!asset && extname(pathname)) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Introuvable')
      return
    }
    asset ??= await this.read(join(this.root, 'index.html'))
    if (!asset) {
      response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' }).end("L'application n'est pas construite : lancez « npm run build ».")
      return
    }
    const accepted = String(request.headers['accept-encoding'] ?? '')
    const encoding = asset.br && /\bbr\b/.test(accepted) ? 'br' : asset.gzip && /\bgzip\b/.test(accepted) ? 'gzip' : null
    const body = encoding ? asset[encoding]! : asset.plain
    response.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Length': body.length,
      Vary: 'Accept-Encoding',
      'Cache-Control': isFile && pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(encoding ? { 'Content-Encoding': encoding } : {}),
    })
    response.end(request.method === 'HEAD' ? undefined : body)
  }
}
