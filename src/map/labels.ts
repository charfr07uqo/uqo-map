/**
 * Dessine par-dessus la vue 3D les étiquettes, pictogrammes, numéros de porte
 * et repères de départ/arrivée, en évitant les chevauchements.
 */
import type { StreetLabel } from '../../shared/sites.ts'
import type { Amenity, Entrance, Space } from '../../shared/types.ts'
import { ICONS, type IconName } from '../components/iconPaths.ts'
import { COLORS } from './palette.ts'

const FONT = 'Switzer, "Segoe UI", system-ui, sans-serif'
const INK = '#14212A'
/** Sous cette échelle, en pixels par mètre, le pavillon n'est plus qu'un nom sur la carte. */
export const MIN_DETAIL_SCALE = 1.1

export interface Marker {
  kind: 'start' | 'end' | 'here'
  /** Texte affiché au-dessus du repère. */
  text?: string
  x: number
  y: number
}

export interface LabelScene {
  width: number
  height: number
  ratio: number
  /** Pixels par mètre au centre de la vue. */
  scale: number
  /** Grossissement du texte (borne tactile). */
  textScale: number
  lang: 'fr' | 'en'
  time: number
  /** Projette un point de l'étage actif ; null s'il est hors champ. */
  project: (x: number, y: number) => [number, number] | null
  spaces: Space[]
  entrances: Entrance[]
  marks: { number: string; p: [number, number] }[]
  amenities: Amenity[]
  stairs: [number, number][]
  selected: Space | null
  hovered: Space | null
  /** Opacité des étiquettes d'étage (0 dans la vue du bâtiment entier). */
  detail: number
  markers: Marker[]
  /** Noms de rue, projetés à la hauteur du sol. */
  streets: StreetLabel[]
  ground: (x: number, y: number) => [number, number] | null
  /** Vrai sur la photo aérienne, où le texte doit être clair. */
  photo: boolean
  /** Une étiquette fixe (nom de pavillon) passe avant les autres textes. */
  tags: { text: string; short: string; x: number; y: number; active: boolean; opacity: number; fixed?: boolean }[]
}

interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

const paths = new Map<IconName, { fill?: Path2D; stroke?: Path2D }>()

function iconPath(name: IconName): { fill?: Path2D; stroke?: Path2D } {
  let path = paths.get(name)
  if (!path) {
    const shape: { fill?: string; stroke?: string } = ICONS[name]
    path = { fill: shape.fill ? new Path2D(shape.fill) : undefined, stroke: shape.stroke ? new Path2D(shape.stroke) : undefined }
    paths.set(name, path)
  }
  return path
}

export class LabelLayer {
  private readonly context: CanvasRenderingContext2D
  private readonly widths = new Map<string, number>()
  private boxes: Box[] = []

  constructor(canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d')!
  }

  /** Oublie les largeurs mesurées (après le chargement de la police). */
  resetMetrics(): void {
    this.widths.clear()
  }

  private measure(text: string, font: string): number {
    const key = font + text
    let width = this.widths.get(key)
    if (width === undefined) {
      this.context.font = font
      width = this.context.measureText(text).width
      this.widths.set(key, width)
    }
    return width
  }

  private reserve(box: Box, force = false): boolean {
    if (!force && this.boxes.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) return false
    this.boxes.push(box)
    return true
  }

  private icon(name: IconName, x: number, y: number, size: number, color: string): void {
    const { context } = this
    const path = iconPath(name)
    context.save()
    context.translate(x - size / 2, y - size / 2)
    context.scale(size / 24, size / 24)
    context.fillStyle = context.strokeStyle = color
    context.lineWidth = 2.2
    context.lineJoin = context.lineCap = 'round'
    if (path.fill) context.fill(path.fill)
    if (path.stroke) context.stroke(path.stroke)
    context.restore()
  }

  private badge(name: IconName, x: number, y: number, size: number, background: string): boolean {
    const half = size / 2
    if (!this.reserve({ x0: x - half, y0: y - half, x1: x + half, y1: y + half })) return false
    const { context } = this
    context.beginPath()
    context.roundRect(x - half, y - half, size, size, size * 0.28)
    context.fillStyle = background
    context.fill()
    context.lineWidth = 1.5
    context.strokeStyle = '#fff'
    context.stroke()
    this.icon(name, x, y, size * 0.72, '#fff')
    return true
  }

  private text(lines: { text: string; font: string; size: number }[], x: number, y: number, color: string, halo: string): void {
    const { context } = this
    const height = lines.reduce((sum, line) => sum + line.size * 1.16, 0)
    let top = y - height / 2
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.lineJoin = 'round'
    for (const line of lines) {
      const middle = top + line.size * 0.6
      context.font = line.font
      context.strokeStyle = halo
      context.lineWidth = Math.max(2.5, line.size * 0.28)
      context.strokeText(line.text, x, middle)
      context.fillStyle = color
      context.fillText(line.text, x, middle)
      top += line.size * 1.16
    }
  }

  /** Coupe un nom en deux lignes équilibrées s'il est long. */
  private wrap(text: string, font: string, max: number): string[] {
    if (this.measure(text, font) <= max || !text.includes(' ')) return [text]
    const words = text.split(' ')
    let best = [text]
    let bestWidth = Infinity
    for (let i = 1; i < words.length; i++) {
      const parts = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
      const width = Math.max(...parts.map((part) => this.measure(part, font)))
      if (width < bestWidth) {
        best = parts
        bestWidth = width
      }
    }
    return best
  }

  private drawSpace(space: Space, scene: LabelScene, forced: boolean): void {
    const at = scene.project(space.center[0], space.center[1])
    if (!at) return
    const k = scene.textScale
    const radius = space.radius * scene.scale
    const lines: { text: string; font: string; size: number }[] = []
    const name = space.label?.[scene.lang]
    const roomy = Math.sqrt(space.area) * scene.scale
    if (name && (forced || roomy > 46 * k)) {
      const size = Math.min(15, Math.max(11.5, 10 + roomy / 90)) * k
      const font = `650 ${size}px ${FONT}`
      const wrapped = this.wrap(name, font, Math.max(roomy * 0.95, 92 * k))
      const width = Math.max(...wrapped.map((text) => this.measure(text, font)))
      if (forced || width < roomy * 1.25) lines.push(...wrapped.map((text) => ({ text, font, size })))
    }
    if (space.code) {
      const size = (lines.length ? 10.5 : Math.min(13, Math.max(10, 7 + radius / 7))) * k
      const font = `${lines.length ? 500 : 600} ${size}px ${FONT}`
      const width = this.measure(space.code, font)
      if (forced || lines.length || (width < radius * 2.7 && size < radius * 2.2)) lines.push({ text: space.code, font, size })
    }
    if (!lines.length) return
    const width = Math.max(...lines.map((line) => this.measure(line.text, line.font)))
    const height = lines.reduce((sum, line) => sum + line.size * 1.16, 0)
    const [x, y] = at
    const pad = 2
    if (!this.reserve({ x0: x - width / 2 - pad, y0: y - height / 2 - pad, x1: x + width / 2 + pad, y1: y + height / 2 + pad }, forced)) return
    if (forced) {
      const { context } = this
      context.beginPath()
      context.roundRect(x - width / 2 - 9 * k, y - height / 2 - 5 * k, width + 18 * k, height + 10 * k, 7 * k)
      context.fillStyle = COLORS.selection
      context.fill()
      this.text(lines, x, y, '#fff', COLORS.selection)
    } else this.text(lines, x, y, space.kind === 'corridor' ? '#5B707C' : INK, 'rgba(255,255,255,.82)')
  }

  private drawEntrance(number: string, at: [number, number], size: number, square: boolean): void {
    const [x, y] = at
    const half = size / 2
    if (!this.reserve({ x0: x - half, y0: y - half, x1: x + half, y1: y + half })) return
    const { context } = this
    context.beginPath()
    if (square) context.rect(x - half, y - half, size, size)
    else context.arc(x, y, half, 0, Math.PI * 2)
    context.fillStyle = square ? '#F0F3F5' : '#fff'
    context.fill()
    context.lineWidth = square ? 1.2 : size / 10
    context.strokeStyle = square ? '#7B8F9A' : INK
    context.stroke()
    context.font = `700 ${size * 0.56}px ${FONT}`
    context.fillStyle = square ? '#5B707C' : INK
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(number, x, y + size * 0.03)
  }

  /** Étiquette pleine pointant vers un repère. */
  private drawFlag(x: number, y: number, text: string, k: number): void {
    const { context } = this
    context.font = `650 ${13 * k}px Switzer, sans-serif`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    const width = context.measureText(text).width + 18 * k
    const height = 24 * k
    context.fillStyle = COLORS.selection
    context.beginPath()
    context.roundRect(x - width / 2, y - height, width, height, 5 * k)
    context.moveTo(x - 6 * k, y - 0.5)
    context.lineTo(x, y + 6 * k)
    context.lineTo(x + 6 * k, y - 0.5)
    context.fill()
    context.fillStyle = '#fff'
    context.fillText(text, x, y - height / 2)
  }

  private drawMarker(marker: Marker, scene: LabelScene): void {
    const { context } = this
    const k = scene.textScale
    const { x, y } = marker
    if (marker.kind === 'here' || marker.kind === 'start') {
      const pulse = marker.kind === 'here' ? (scene.time / 1800) % 1 : 0
      if (pulse) {
        context.beginPath()
        context.arc(x, y, (10 + pulse * 26) * k, 0, Math.PI * 2)
        context.fillStyle = `rgba(0,84,119,${0.3 * (1 - pulse)})`
        context.fill()
      }
      context.beginPath()
      context.arc(x, y, 9 * k, 0, Math.PI * 2)
      context.fillStyle = '#fff'
      context.fill()
      context.beginPath()
      context.arc(x, y, 6 * k, 0, Math.PI * 2)
      context.fillStyle = COLORS.selection
      context.fill()
      if (marker.text) this.drawFlag(x, y - 16 * k, marker.text, k)
      return
    }
    const r = 12 * k
    const top = y - 30 * k
    context.beginPath()
    context.ellipse(x, y, 6 * k, 3 * k, 0, 0, Math.PI * 2)
    context.fillStyle = 'rgba(20,33,42,.3)'
    context.fill()
    context.beginPath()
    context.arc(x, top, r, Math.PI * 0.86, Math.PI * 0.14)
    context.quadraticCurveTo(x + r * 0.7, top + r * 1.1, x, y)
    context.quadraticCurveTo(x - r * 0.7, top + r * 1.1, x - r * 0.93, top + r * 0.42)
    context.closePath()
    context.fillStyle = COLORS.route
    context.fill()
    context.lineWidth = 2 * k
    context.strokeStyle = '#fff'
    context.stroke()
    context.beginPath()
    context.arc(x, top, 4.4 * k, 0, Math.PI * 2)
    context.fillStyle = '#fff'
    context.fill()
  }

  private tagBox(tag: LabelScene['tags'][number], k: number): Box & { size: number; font: string } {
    const size = 12.5 * k
    const font = `600 ${size}px ${FONT}`
    const width = this.measure(tag.text, font) + 18 * k
    return { x0: tag.x - width / 2, y0: tag.y - size, x1: tag.x + width / 2, y1: tag.y + size, size, font }
  }

  private drawTag(tag: LabelScene['tags'][number], k: number): void {
    const { context } = this
    const box = this.tagBox(tag, k)
    if (!tag.fixed && !this.reserve(box)) return
    const { font } = box
    const [width, height] = [box.x1 - box.x0, box.y1 - box.y0]
    context.globalAlpha = tag.opacity
    context.beginPath()
    context.roundRect(box.x0, box.y0, width, height, height / 2)
    context.fillStyle = tag.active ? COLORS.selection : '#fff'
    context.fill()
    context.lineWidth = 1
    context.strokeStyle = tag.active ? COLORS.selection : '#B9C6CD'
    context.stroke()
    context.font = font
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillStyle = tag.active ? '#fff' : INK
    context.fillText(tag.text, tag.x, tag.y + 0.5)
    context.globalAlpha = 1
  }

  /** Écrit les noms de rue le long de leur tracé, là où il reste de la place. */
  private drawStreets(scene: LabelScene): void {
    if (scene.scale > 14) return
    const { context } = this
    const size = Math.min(14, Math.max(11, 9.5 + scene.scale)) * scene.textScale
    const font = `600 ${size}px ${FONT}`
    const placed = new Map<string, [number, number][]>()
    for (const [name, x, y, dx, dy, length] of scene.streets) {
      const [at, ahead] = [scene.ground(x, y), scene.ground(x + dx * 12, y + dy * 12)]
      if (!at || !ahead) continue
      const [ex, ey] = [ahead[0] - at[0], ahead[1] - at[1]]
      const width = this.measure(name, font)
      if ((Math.hypot(ex, ey) / 12) * length < width * 1.1) continue
      const others = placed.get(name) ?? []
      if (others.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 340 * scene.textScale)) continue
      let angle = Math.atan2(ey, ex)
      if (Math.abs(angle) > Math.PI / 2) angle -= Math.PI * Math.sign(angle)
      const [w, h] = [(Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * size) / 2, (Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * size) / 2]
      if (at[0] - w < 0 || at[0] + w > scene.width || at[1] - h < 0 || at[1] + h > scene.height) continue
      if (!this.reserve({ x0: at[0] - w - 4, y0: at[1] - h - 2, x1: at[0] + w + 4, y1: at[1] + h + 2 })) continue
      placed.set(name, [...others, at])
      context.save()
      context.translate(...at)
      context.rotate(angle)
      context.font = font
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.lineJoin = 'round'
      context.lineWidth = (scene.photo ? 3.5 : 3) * scene.textScale
      context.strokeStyle = scene.photo ? 'rgb(12 24 32 / 0.8)' : 'rgb(251 252 252 / 0.9)'
      context.strokeText(name, 0, 0)
      context.fillStyle = scene.photo ? '#ffffff' : '#5B6F7B'
      context.fillText(name, 0, 0)
      context.restore()
    }
  }

  draw(scene: LabelScene): void {
    const { context } = this
    const k = scene.textScale
    context.setTransform(scene.ratio, 0, 0, scene.ratio, 0, 0)
    context.clearRect(0, 0, scene.width, scene.height)
    this.boxes = []
    // les repères passent en premier dans la réservation de place, mais sont dessinés à la fin
    for (const marker of scene.markers) {
      const tall = marker.kind === 'end'
      this.reserve({ x0: marker.x - 13 * k, y0: marker.y - (tall ? 44 : 12) * k, x1: marker.x + 13 * k, y1: marker.y + (tall ? 4 : 12) * k }, true)
    }
    for (const tag of scene.tags) if (tag.fixed) this.reserve(this.tagBox(tag, k), true)
    if (scene.detail > 0.02 && scene.scale / k >= MIN_DETAIL_SCALE) {
      context.globalAlpha = scene.detail
      if (scene.selected) this.drawSpace(scene.selected, scene, true)
      const doorSize = Math.min(24, Math.max(13, 9 + scene.scale * 2.2)) * k
      for (const entrance of scene.entrances) {
        const at = scene.project(...entrance.p)
        if (at) this.drawEntrance(entrance.number, at, doorSize, false)
      }
      const badgeSize = Math.min(24, 14 + scene.scale * 0.9) * k
      if (scene.scale > 2.6) {
        for (const item of scene.amenities) {
          const at = scene.project(...item.p)
          if (at) this.badge(item.kind, at[0], at[1], badgeSize, item.kind === 'washroom' ? '#1475BD' : '#0B6A3B')
        }
        for (const p of scene.stairs) {
          const at = scene.project(...p)
          if (at) this.badge('stairs', at[0], at[1], badgeSize * 0.86, '#4C6270')
        }
      }
      for (const space of scene.spaces) {
        if (space === scene.selected || space.hidden || space.kind === 'stair' || space.kind === 'elevator') continue
        if (space.kind === 'corridor' && !space.label && scene.scale < 13) continue
        this.drawSpace(space, scene, false)
      }
      if (scene.scale > 4)
        for (const mark of scene.marks) {
          const at = scene.project(...mark.p)
          if (at) this.drawEntrance(mark.number, at, doorSize * 0.8, true)
        }
      context.globalAlpha = 1
    }
    this.drawStreets(scene)
    scene.tags.forEach((tag) => this.drawTag(tag, k))
    scene.markers.forEach((marker) => this.drawMarker(marker, scene))
  }
}
