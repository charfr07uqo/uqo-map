/**
 * Moteur de la carte : une seule scène 3D pour les vues 2D, 2.5D et 3D, avec
 * des transitions continues. Gère la caméra, les gestes, la sélection des
 * locaux, l'itinéraire animé et les étiquettes.
 */
import {
  BufferGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, LineBasicMaterial, LineSegments, Group, HemisphereLight, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera,
  Plane, Quaternion, Raycaster, Euler, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { BUILDINGS, type Zone } from '../../shared/sites.ts'
import type { FloorId, SectorId, Space } from '../../shared/types.ts'
import { loadSite } from '../data/load.ts'
import type { CampusMap } from '../utils/campus.ts'
import { insideRings, type Point } from '../utils/geometry.ts'
import type { Route } from '../utils/routing.ts'
import { FloorModel, flatGeometry, prismGeometry, WALL_HEIGHT } from './floorModel.ts'
import { LabelLayer, MIN_DETAIL_SCALE, type LabelScene, type Marker } from './labels.ts'
import { COLORS } from './palette.ts'
import { BLOCK_HEIGHT, Surroundings } from './surroundings.ts'

export type ViewMode = '2d' | '25d' | '3d'

export interface Padding {
  left: number
  right: number
  top: number
  bottom: number
}

/** État voulu de la carte, fourni par l'interface. */
export interface MapState {
  view: ViewMode
  floor: FloorId
  /** Étages écartés (vrai) ou empilés à leur hauteur réelle dans la vue 3D. */
  spread: boolean
  lang: 'fr' | 'en'
  sector: SectorId | null
  /** Photo aérienne sous le bâtiment, au lieu des rues dessinées. */
  satellite: boolean
  selected: string | null
  route: Route | null
  /** Position « Vous êtes ici » d'une borne. */
  here: { floor: FloorId; p: Point; text?: string } | null
  padding: Padding
}

export interface MapEvents {
  /** Un local (ou rien) a été touché sur l'étage affiché. */
  onPick: (space: Space | null, floor: FloorId, p: Point) => void
  /** L'utilisateur plonge dans un étage, ou remonte à la vue du bâtiment. */
  onDive: (floor: FloorId) => void
  onSurface: () => void
  /** Un autre pavillon a été touché. */
  onBuilding: (id: string) => void
  onYaw: (degrees: number) => void
}

export interface MapOptions {
  textScale: number
  /** Orientation de repos, en degrés (direction du regard, 0 = haut du plan) ; celle du pavillon par défaut. */
  heading?: number
}

interface CameraState {
  x: number
  y: number
  z: number
  /** Logarithme de la distance, pour un zoom régulier. */
  zoom: number
  pitch: number
  yaw: number
  left: number
  right: number
  top: number
  bottom: number
  wall: number
  gap: number
  /** Hauteur du sol autour du bâtiment. */
  ground: number
}

const FOV = 30
const DEG = Math.PI / 180
const TAN = Math.tan((FOV / 2) * DEG)
const PITCH: Record<ViewMode, number> = { '2d': 90, '25d': 54, '3d': 25 }
const GAP_SPREAD = 36
const GAP_REAL = 4.4
const MIN_DISTANCE = 16
const TAP_DISTANCE = 9
const ROUTE_Y = 0.35
/** Distance gardée entre le point visé et le bord de la zone connue, en mètres. */
const EDGE = 300
/** Zone supposée tant que les alentours ne sont pas chargés. */
const UNKNOWN_ZONE: Zone = [-700, -700, 700, 700]
/** Marge autour d'un pavillon sans plan, pour montrer les rues voisines. */
const CONTEXT = 55
/** Au-delà de cette distance du bâtiment, zoomer ne ramène plus vers lui. */
const PULL = 35
const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high)

/** Milieu de la boîte d'un contour. */
function middle(ring: number[]): Point {
  const [xs, zs] = [ring.filter((_, i) => i % 2 === 0), ring.filter((_, i) => i % 2 === 1)]
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2]
}

export class MapEngine {
  private readonly container: HTMLElement
  private readonly renderer: WebGLRenderer
  private readonly labels: LabelLayer
  private readonly canvas: HTMLCanvasElement
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(FOV, 1, 1, 4000)
  private readonly sun = new DirectionalLight('#ffffff', 1.55)
  private readonly raycaster = new Raycaster()
  private readonly events: MapEvents
  private readonly options: MapOptions
  private readonly observer: ResizeObserver
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  private campus: CampusMap
  private models: FloorModel[] = []
  private state: MapState
  private current: CameraState
  private goal: CameraState
  private width = 1
  private height = 1
  private frame = 0
  private lastTime = 0
  private gesture = false
  private disposed = false
  private fitDistance = 200
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private tap: { x: number; y: number; time: number; moved: boolean } | null = null
  private lastTap = { x: 0, y: 0, time: 0 }
  private velocity = { x: 0, z: 0 }
  private readonly highlight = new Group()
  private readonly hoverGroup = new Group()
  private hovered: Space | null = null
  private routeLines: { line: Line2; material: LineMaterial; level: number; toLevel?: number; points?: [Point, Point]; dashed: boolean }[] = []
  private tagBoxes: { x: number; y: number; floor: FloorId }[] = []
  private pavilionBoxes: { x: number; y: number; half: number; id: string }[] = []
  private surfaced = 0
  /** Point visé au moment de plonger dans un étage. */
  private landing: Point | null = null
  /** Gaines d'ascenseur et cages d'escalier reliant les étages en 3D. */
  private readonly shafts = new Group()
  /** Chargés après le plan, pour ne pas retarder son affichage. */
  private surroundings: Surroundings | null = null
  /** Vrai après un changement de campus : la caméra s'y rend d'un coup. */
  private jump = false

  constructor(container: HTMLElement, campus: CampusMap, state: MapState, options: MapOptions, events: MapEvents) {
    this.container = container
    this.campus = campus
    this.state = state
    this.options = options
    this.events = events
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.canvas = document.createElement('canvas')
    for (const element of [this.renderer.domElement, this.canvas]) {
      element.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
      element.setAttribute('aria-hidden', 'true')
      container.append(element)
    }
    this.labels = new LabelLayer(this.canvas)

    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.intensity = 0.38
    this.sun.shadow.radius = 3
    this.sun.shadow.normalBias = 0.12
    Object.assign(this.sun.shadow.camera, { near: 1, far: 420 })
    this.scene.add(this.sun, this.sun.target, new HemisphereLight('#ffffff', '#c9d5dc', 1.95), this.highlight, this.hoverGroup)

    this.buildModels()
    this.buildShafts()
    this.aimSun()
    const start: CameraState = {
      x: 0, y: 0, z: 0, zoom: Math.log(300), pitch: PITCH[state.view], yaw: -this.heading * DEG,
      ...state.padding, wall: state.view === '2d' ? 0 : 1, gap: state.spread ? GAP_SPREAD : GAP_REAL, ground: 0,
    }
    this.current = { ...start }
    this.goal = { ...start }

    container.addEventListener('pointerdown', this.onPointerDown)
    container.addEventListener('pointermove', this.onPointerMove)
    container.addEventListener('pointerup', this.onPointerUp)
    container.addEventListener('pointercancel', this.onPointerUp)
    container.addEventListener('pointerleave', this.onPointerLeave)
    container.addEventListener('wheel', this.onWheel, { passive: false })
    container.addEventListener('contextmenu', this.preventDefault)
    container.addEventListener('keydown', this.onKeyDown)
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(container)
    this.resize()
    this.applyState(null)
    this.home(true)
    void this.loadSurroundings()
    void document.fonts?.ready.then(() => {
      this.labels.resetMetrics()
      this.invalidate()
    })
  }

  // --- Interface publique -------------------------------------------------

  /** Reflète un nouvel état demandé par l'interface. */
  update(state: MapState): void {
    const before = this.state
    this.state = state
    this.applyState(before)
    this.invalidate()
  }

  /** Remplace les données : modification de l'administration, ou autre pavillon. */
  setCampus(campus: CampusMap): void {
    if (campus === this.campus) return
    const before = this.campus.pavilion
    this.campus = campus
    const { pavilion } = campus
    const opacities = this.models.map((model) => model.opacity)
    this.models.forEach((model) => {
      this.scene.remove(model.group)
      model.dispose()
    })
    this.buildModels()
    this.models.forEach((model, i) => {
      model.paint(this.state.sector)
      // un pavillon qui vient d'ouvrir apparaît en fondu
      model.setOpacity(pavilion === before ? opacities[i] : 0)
    })
    if (pavilion !== before) {
      this.setHovered(null)
      this.buildShafts()
      this.aimSun()
      if (pavilion.site === before.site) this.surroundings?.setActive(pavilion.id, campus.hasPlan)
      else {
        this.jump = true
        void this.loadSurroundings()
      }
    }
    this.applySelection()
    this.invalidate()
  }

  /** Cadre l'étage affiché, ou tout le bâtiment en 3D. */
  home(instant = false): void {
    const box = this.models.reduce(
      (all, { bounds }) => [Math.min(all[0], bounds[0]), Math.min(all[1], bounds[1]), Math.max(all[2], bounds[2]), Math.max(all[3], bounds[3])],
      [Infinity, Infinity, -Infinity, -Infinity],
    )
    this.goal.yaw = this.nearestTurn(-this.heading * DEG)
    const bounds = this.state.view === '3d' ? box : this.model(this.state.floor).bounds
    const margin = this.campus.hasPlan ? 0 : CONTEXT
    this.fit([bounds[0] - margin, bounds[1] - margin, bounds[2] + margin, bounds[3] + margin], this.state.view === '3d')
    this.fitDistance = Math.exp(this.goal.zoom)
    if (instant) this.current = { ...this.goal }
    this.invalidate()
  }

  /** Vole jusqu'à un local. */
  focusSpace(space: Space): void {
    const xs = space.rings[0].filter((_, i) => i % 2 === 0)
    const ys = space.rings[0].filter((_, i) => i % 2 === 1)
    const margin = 13
    this.fit([Math.min(...xs) - margin, Math.min(...ys) - margin, Math.max(...xs) + margin, Math.max(...ys) + margin], false)
    this.invalidate()
  }

  focusPoint(p: Point, radius = 22): void {
    this.fit([p[0] - radius, p[1] - radius, p[0] + radius, p[1] + radius], false)
    this.invalidate()
  }

  focusBounds(bounds: [number, number, number, number]): void {
    this.fit(bounds, this.state.view === '3d')
    this.invalidate()
  }

  zoomBy(factor: number): void {
    this.setZoom(this.goal.zoom - Math.log(factor))
    if (factor > 1) this.maybeDive()
    else this.maybeSurface()
    this.invalidate()
  }

  resetNorth(): void {
    this.goal.yaw = this.nearestTurn(-this.heading * DEG)
    this.goal.pitch = PITCH[this.state.view]
    this.invalidate()
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    const { container } = this
    container.removeEventListener('pointerdown', this.onPointerDown)
    container.removeEventListener('pointermove', this.onPointerMove)
    container.removeEventListener('pointerup', this.onPointerUp)
    container.removeEventListener('pointercancel', this.onPointerUp)
    container.removeEventListener('pointerleave', this.onPointerLeave)
    container.removeEventListener('wheel', this.onWheel)
    container.removeEventListener('contextmenu', this.preventDefault)
    container.removeEventListener('keydown', this.onKeyDown)
    this.models.forEach((model) => model.dispose())
    this.clearRoute()
    for (const line of this.shafts.children as LineSegments[]) line.geometry.dispose()
    this.surroundings?.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.canvas.remove()
  }

  // --- Construction et état ------------------------------------------------

  private buildModels(): void {
    const { building, spaces } = this.campus
    this.models = building.floors.map((floor) => new FloorModel(floor, [...spaces.values()].filter((space) => space.floor === floor.id)))
    // les plus grands locaux réservent leur place d'étiquette en premier
    this.models.forEach((model) => {
      model.spaces.sort((a, b) => (b.label ? b.area * 3 : b.area) - (a.label ? a.area * 3 : a.area))
      // sans plan, le pavillon est dessiné avec ses alentours
      if (this.campus.hasPlan) this.scene.add(model.group)
    })
  }

  private get heading(): number {
    return this.options.heading ?? this.campus.pavilion.heading
  }

  private get zone(): Zone {
    return this.surroundings?.data.zone ?? UNKNOWN_ZONE
  }

  /** Garde le point visé dans la partie connue du campus. */
  private aim(x: number, z: number): void {
    const [x0, z0, x1, z1] = this.zone
    this.goal.x = clamp(x, x0 + EDGE, x1 - EDGE)
    this.goal.z = clamp(z, z0 + EDGE, z1 - EDGE)
  }

  private async loadSurroundings(): Promise<void> {
    if (this.surroundings) {
      this.scene.remove(this.surroundings.group)
      this.surroundings.dispose()
      this.surroundings = null
    }
    const { site } = this.campus.pavilion
    try {
      const data = await loadSite(site)
      // un autre campus a pu être ouvert entre-temps
      if (this.disposed || this.surroundings || site !== this.campus.pavilion.site) return
      this.surroundings = new Surroundings(data, this.renderer.capabilities.getMaxAnisotropy(), () => this.invalidate())
      this.surroundings.setActive(this.campus.pavilion.id, this.campus.hasPlan)
      this.surroundings.setSatellite(this.state.satellite)
      this.scene.add(this.surroundings.group)
      this.invalidate()
    } catch (error) {
      // la carte reste complète sans ses alentours
      console.warn(error)
    }
  }

  private buildShafts(): void {
    for (const line of [...this.shafts.children] as LineSegments<BufferGeometry, LineBasicMaterial>[]) {
      line.geometry.dispose()
      line.material.dispose()
      this.shafts.remove(line)
    }
    const { connectors, nav } = this.campus.building
    for (const [kind, color] of [['elevator', '#0B6A3B'], ['stairs', '#7D919C']] as const) {
      const points = connectors
        .filter((item) => item.kind === kind)
        .flatMap(({ stops }) => stops.slice(1).flatMap((stop, i) => [stops[i], stop]))
        .flatMap(({ floor, node }) => [nav.nodes[node][1], this.campus.floors.get(floor)!.level, nav.nodes[node][2]])
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
      this.shafts.add(new LineSegments(geometry, new LineBasicMaterial({ color, transparent: true, opacity: 0 })))
    }
    this.scene.add(this.shafts)
  }

  private model(floor: FloorId): FloorModel {
    return this.models.find((model) => model.floor.id === floor) ?? this.models[0]
  }

  private get level(): number {
    return this.model(this.state.floor).floor.level
  }

  private applyState(before: MapState | null): void {
    const { state, goal } = this
    if (!before || before.sector !== state.sector) this.models.forEach((model) => model.paint(state.sector))
    if (!before || before.selected !== state.selected) this.applySelection()
    if (!before || before.route !== state.route) this.buildRoute()
    if (before && before.floor !== state.floor) this.setHovered(null)
    Object.assign(goal, state.padding)
    goal.gap = state.view === '3d' && !state.spread ? GAP_REAL : GAP_SPREAD
    goal.wall = state.view === '2d' ? 0 : 1
    if (state.view !== '3d') goal.y = this.level * goal.gap
    // sous l'étage affiché, ou sous le plus bas quand tous sont visibles
    goal.ground = (state.view === '3d' ? Math.min(...this.models.map((model) => model.floor.level)) : this.level) * goal.gap
    this.surroundings?.setSatellite(state.satellite)
    if (before && before.view !== state.view) {
      goal.pitch = PITCH[state.view]
      if (before.view === '3d' && this.landing) this.land(this.landing)
      else if (state.view === '3d' || before.view === '3d') this.home()
      this.landing = null
    } else if (before && state.view === '3d' && before.spread !== state.spread) this.home()
  }

  /** Centre la lumière et ses ombres sur le pavillon ouvert. */
  private aimSun(): void {
    const { bounds } = this.model(this.state.floor)
    this.sun.target.position.set((bounds[0] + bounds[2]) / 2, 0, (bounds[1] + bounds[3]) / 2)
    const [halfX, halfZ] = [Math.max((bounds[2] - bounds[0]) / 2 + 15, 115), Math.max((bounds[3] - bounds[1]) / 2 + 15, 95)]
    Object.assign(this.sun.shadow.camera, { left: -halfX, right: halfX, top: halfZ, bottom: -halfZ })
    this.sun.shadow.camera.updateProjectionMatrix()
  }

  private nearestTurn(yaw: number): number {
    const turn = Math.PI * 2
    return yaw + Math.round((this.goal.yaw - yaw) / turn) * turn
  }

  /** Règle la caméra pour cadrer une zone du plan dans la partie libre de l'écran. */
  private fit([x0, z0, x1, z1]: [number, number, number, number], wholeBuilding: boolean): void {
    const { goal } = this
    const levels = this.models.map((model) => model.floor.level)
    const y0 = wholeBuilding ? Math.min(...levels) * goal.gap : this.level * goal.gap
    const y1 = wholeBuilding ? Math.max(...levels) * goal.gap + WALL_HEIGHT : y0 + WALL_HEIGHT * goal.wall
    goal.x = (x0 + x1) / 2
    goal.y = wholeBuilding ? (y0 + y1) / 2 : y0
    goal.z = (z0 + z1) / 2
    const rotation = new Quaternion().setFromEuler(new Euler(-goal.pitch * DEG, goal.yaw, 0, 'YXZ'))
    const right = new Vector3(1, 0, 0).applyQuaternion(rotation)
    const up = new Vector3(0, 1, 0).applyQuaternion(rotation)
    const forward = new Vector3(0, 0, -1).applyQuaternion(rotation)
    const freeWidth = Math.max(this.width - goal.left - goal.right, this.width * 0.25)
    const freeHeight = Math.max(this.height - goal.top - goal.bottom, this.height * 0.25)
    const tanX = (TAN * freeWidth) / this.height
    const tanY = (TAN * freeHeight) / this.height
    let distance = MIN_DISTANCE
    for (const x of [x0, x1])
      for (const y of [y0, y1])
        for (const z of [z0, z1]) {
          const corner = new Vector3(x - goal.x, y - goal.y, z - goal.z)
          const depth = corner.dot(forward)
          distance = Math.max(distance, Math.abs(corner.dot(right)) / tanX - depth, Math.abs(corner.dot(up)) / tanY - depth)
        }
    goal.zoom = Math.log(Math.max(distance * 1.04, MIN_DISTANCE * 1.6))
  }

  private setZoom(zoom: number): void {
    // assez loin pour voir l'autre pavillon du campus
    const [, z0, , z1] = this.zone
    const farthest = Math.max(this.fitDistance * (this.state.view === '3d' ? 2.2 : 3), (z1 - z0) * 0.9)
    this.goal.zoom = clamp(zoom, Math.log(MIN_DISTANCE), Math.log(farthest))
  }

  // --- Sélection et survol ---------------------------------------------------

  private clearGroup(group: Group): void {
    for (const child of [...group.children] as Mesh[]) {
      child.geometry.dispose()
      ;(child.material as MeshBasicMaterial).dispose()
      group.remove(child)
    }
  }

  private applySelection(): void {
    this.clearGroup(this.highlight)
    const space = this.state.selected ? this.campus.spaces.get(this.state.selected) : undefined
    if (!space) return
    const flat = new MeshBasicMaterial({ color: '#2accae', transparent: true, opacity: 0.85, side: DoubleSide })
    const volume = new MeshBasicMaterial({ color: '#2accae', transparent: true, opacity: 0.28, side: DoubleSide, depthWrite: false })
    this.highlight.add(new Mesh(flatGeometry(space.rings, 0.1), flat), new Mesh(prismGeometry(space.rings, WALL_HEIGHT + 0.1), volume))
    this.highlight.children.forEach((child) => (child.renderOrder = 9))
    this.highlight.userData.level = this.campus.floors.get(space.floor)!.level
  }

  private setHovered(space: Space | null): void {
    if (space === this.hovered) return
    this.hovered = space
    this.clearGroup(this.hoverGroup)
    this.container.style.cursor = space ? 'pointer' : ''
    if (space && space.id !== this.state.selected) {
      const material = new MeshBasicMaterial({ color: COLORS.selection, transparent: true, opacity: 0.2, side: DoubleSide })
      const mesh = new Mesh(flatGeometry(space.rings, 0.09), material)
      mesh.renderOrder = 8
      this.hoverGroup.add(mesh)
    }
    this.invalidate()
  }

  // --- Itinéraire --------------------------------------------------------------

  private clearRoute(): void {
    for (const { line, material } of this.routeLines) {
      this.scene.remove(line)
      line.geometry.dispose()
      material.dispose()
    }
    this.routeLines = []
  }

  private addLine(positions: number[], level: number, extra: { toLevel?: number; points?: [Point, Point] } = {}): void {
    const k = this.options.textScale
    const layers = [
      { color: COLORS.routeCasing, width: 11 * k, dashed: false },
      { color: COLORS.route, width: 7 * k, dashed: false },
      { color: '#ffffff', width: 2.6 * k, dashed: true },
    ]
    layers.forEach(({ color, width, dashed }, order) => {
      const geometry = new LineGeometry()
      geometry.setPositions(positions)
      const material = new LineMaterial({ color, linewidth: width, dashed, dashSize: 5 * k, gapSize: 15 * k, transparent: true, depthTest: false, depthWrite: false })
      const line = new Line2(geometry, material)
      line.computeLineDistances()
      line.renderOrder = 20 + order
      line.frustumCulled = false
      this.scene.add(line)
      this.routeLines.push({ line, material, level, dashed, ...extra })
    })
  }

  private buildRoute(): void {
    this.clearRoute()
    const { route } = this.state
    if (!route) return
    for (const part of route.parts) {
      if (part.type === 'walk') {
        if (part.points.length < 2) continue
        this.addLine(part.points.flatMap(([x, z]) => [x, ROUTE_Y, z]), this.campus.floors.get(part.floor)!.level)
      } else {
        const [level, toLevel] = [this.campus.floors.get(part.from)!.level, this.campus.floors.get(part.to)!.level]
        this.addLine([part.start[0], 0, part.start[1], part.end[0], 1, part.end[1]], level, { toLevel, points: [part.start, part.end] })
      }
    }
  }

  /** Étages traversés par l'itinéraire affiché. */
  private routeLevels(): Set<number> | null {
    const { route } = this.state
    if (!route) return null
    return new Set(route.parts.flatMap((part) => (part.type === 'walk' ? [part.floor] : [part.from, part.to])).map((id) => this.campus.floors.get(id)!.level))
  }

  // --- Boucle de rendu -----------------------------------------------------------

  invalidate(): void {
    if (this.frame || this.disposed) return
    this.frame = requestAnimationFrame(this.tick)
  }

  private readonly tick = (time: number): void => {
    this.frame = 0
    const elapsed = Math.min((time - this.lastTime) / 1000, 0.05)
    this.lastTime = time
    const moving = this.step(elapsed)
    this.renderer.render(this.scene, this.camera)
    this.drawLabels(time)
    const alive = !this.reducedMotion.matches && (this.state.route !== null || this.state.here !== null)
    if (moving || alive) this.invalidate()
  }

  private step(elapsed: number): boolean {
    const { current, goal, state } = this
    const instant = this.reducedMotion.matches
    const ease = (rate: number) => (instant ? 1 : 1 - Math.exp(-elapsed * rate))
    let moving = false
    if (this.jump) {
      this.jump = false
      Object.assign(current, goal)
      moving = true
    }
    for (const key of Object.keys(goal) as (keyof CameraState)[]) {
      const delta = goal[key] - current[key]
      if (Math.abs(delta) > 0.0004) {
        current[key] += delta * ease(this.gesture ? 40 : key === 'wall' ? 7 : 5.5)
        moving = true
      } else current[key] = goal[key]
    }

    const levels = this.routeLevels()
    for (const model of this.models) {
      const { level } = model.floor
      let opacity = level === this.level ? 1 : 0
      if (state.view === '3d') opacity = levels && !levels.has(level) ? 0.14 : 1
      const delta = opacity - model.opacity
      if (Math.abs(delta) > 0.004) {
        model.setOpacity(model.opacity + delta * ease(state.view === '3d' ? 5 : 8))
        moving = true
      } else model.setOpacity(opacity)
      model.group.position.y = level * current.gap
      model.walls.scale.y = Math.max(current.wall, 0.02)
      model.walls.children.forEach((child) => (child.castShadow = state.view !== '3d' && level === this.level))
    }

    const highlightLevel = (this.highlight.userData.level as number | undefined) ?? 0
    this.highlight.position.y = highlightLevel * current.gap
    this.highlight.scale.y = Math.max(current.wall, 0.05)
    this.highlight.visible = state.view === '3d' || highlightLevel === this.level
    this.hoverGroup.position.y = this.level * current.gap

    if (this.surroundings) {
      this.surroundings.group.position.y = current.ground
      if (this.surroundings.step(ease(4))) moving = true
    }

    // hauteur des sommets exprimée en étages : l'échelle verticale suit l'écartement
    this.shafts.scale.y = current.gap
    for (const line of this.shafts.children as LineSegments<BufferGeometry, LineBasicMaterial>[]) {
      const target = state.view === '3d' && state.spread ? (levels ? 0.15 : 0.55) : 0
      line.material.opacity += (target - line.material.opacity) * ease(4)
      line.visible = line.material.opacity > 0.02
      if (Math.abs(target - line.material.opacity) > 0.01) moving = true
    }

    this.placeCamera()
    const pixels = this.pixelsPerMeter()
    for (const item of this.routeLines) {
      if (item.points) {
        const [a, b] = item.points
        item.line.geometry.setPositions([a[0], item.level * current.gap + ROUTE_Y, a[1], b[0], item.toLevel! * current.gap + ROUTE_Y, b[1]])
        item.line.computeLineDistances()
        item.line.visible = state.view === '3d'
      } else {
        item.line.position.y = item.level * current.gap
        item.line.visible = state.view === '3d' || item.level === this.level
      }
      if (item.dashed) {
        item.material.dashScale = pixels
        if (!instant) item.material.dashOffset -= elapsed * 34 * this.options.textScale
      }
    }

    if (moving) {
      const y = this.level * current.gap
      const { target } = this.sun
      target.position.y = y
      this.sun.position.set(target.position.x - 55, y + 190, target.position.z - 70)
      this.renderer.shadowMap.needsUpdate = true
      this.events.onYaw(-current.yaw / DEG)
    }
    return moving
  }

  private placeCamera(): void {
    const { camera, current } = this
    const distance = Math.exp(current.zoom)
    camera.quaternion.setFromEuler(new Euler(-current.pitch * DEG, current.yaw, 0, 'YXZ'))
    const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
    camera.position.set(current.x, current.y, current.z).addScaledVector(forward, -distance)
    camera.near = Math.max(distance * 0.05, 0.5)
    camera.far = distance * 3 + 1500
    // le centre visé tombe au milieu de la zone libre de panneaux
    camera.setViewOffset(this.width, this.height, (current.right - current.left) / 2, (current.bottom - current.top) / 2, this.width, this.height)
    camera.updateMatrixWorld()
  }

  private pixelsPerMeter(): number {
    return this.height / (2 * TAN * Math.exp(this.current.zoom))
  }

  private toScreen(x: number, y: number, z: number): [number, number] {
    const v = new Vector3(x, y, z).project(this.camera)
    return [((v.x + 1) / 2) * this.width, ((1 - v.y) / 2) * this.height]
  }

  private drawLabels(time: number): void {
    const { state, current, campus } = this
    const model = this.model(state.floor)
    const y = model.floor.level * current.gap
    const lift = WALL_HEIGHT * current.wall * 0.6
    const single = state.view !== '3d'
    const levelY = (id: FloorId) => campus.floors.get(id)!.level * current.gap
    const markers: Marker[] = []
    const mark = (kind: Marker['kind'], floor: FloorId, p: Point, text?: string) => {
      if (single && floor !== state.floor) return
      const [sx, sy] = this.toScreen(p[0], levelY(floor) + ROUTE_Y, p[1])
      markers.push({ kind, x: sx, y: sy, text })
    }
    const tags: LabelScene['tags'] = []
    const { route } = state
    if (route) {
      const [first, last] = [route.parts[0], route.parts.at(-1)!]
      if (!state.here && first.type === 'walk') mark('start', first.floor, first.points[0])
      if (last.type === 'walk') mark('end', last.floor, last.points.at(-1)!)
      if (single)
        for (const part of route.parts) {
          if (part.type === 'walk') continue
          const ends = [{ on: part.from, p: part.start, other: part.to, sign: '→' }, { on: part.to, p: part.end, other: part.from, sign: '←' }]
          for (const { on, p, other, sign } of ends) {
            if (on !== state.floor) continue
            const [x, sy] = this.toScreen(p[0], levelY(on), p[1])
            tags.push({ text: `${sign} ${campus.floors.get(other)!.name[state.lang]}`, short: other, x, y: sy - 34 * this.options.textScale, active: true, opacity: 1 })
          }
        }
    }
    if (state.here) mark('here', state.here.floor, state.here.p, state.here.text)

    this.tagBoxes = []
    this.pavilionBoxes = []
    const isFar = single && this.pixelsPerMeter() / this.options.textScale < MIN_DETAIL_SCALE
    for (const [id, areas] of Object.entries(this.surroundings?.data.pavilions ?? {})) {
      const isOpen = id === campus.pavilion.id
      if (isOpen && campus.hasPlan && !isFar) continue
      const [cx, cz] = middle(areas[0][0])
      const [x, sy] = this.toScreen(cx, current.ground + BLOCK_HEIGHT, cz)
      if (x < 0 || x > this.width || sy < 0 || sy > this.height) continue
      const text = BUILDINGS.get(id)?.name[state.lang] ?? id
      tags.push({ text, short: id, x, y: sy, active: isOpen, opacity: 1, fixed: true })
      this.pavilionBoxes.push({ x, y: sy, half: (text.length * 3.6 + 12) * this.options.textScale, id })
    }
    if (!single)
      for (const item of this.models) {
        const [x0, z0, x1, z1] = item.bounds
        const corners = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => this.toScreen(x, item.floor.level * current.gap, z))
        const leftmost = corners.reduce((a, b) => (b[0] < a[0] ? b : a))
        const x = Math.min(Math.max(leftmost[0] - 8, current.left + 66 * this.options.textScale), this.width - current.right - 60)
        tags.push({ text: item.floor.name[state.lang], short: item.floor.id, x, y: leftmost[1], active: item.floor.id === state.floor, opacity: Math.max(item.opacity, 0.5) })
        this.tagBoxes.push({ x, y: leftmost[1], floor: item.floor.id })
      }

    this.labels.draw({
      width: this.width,
      height: this.height,
      ratio: this.renderer.getPixelRatio(),
      scale: this.pixelsPerMeter(),
      textScale: this.options.textScale,
      lang: state.lang,
      time: this.reducedMotion.matches ? 0 : time,
      project: (px, pz) => {
        const [sx, sy] = this.toScreen(px, y + lift, pz)
        return sx > -60 && sx < this.width + 60 && sy > -30 && sy < this.height + 30 ? [sx, sy] : null
      },
      spaces: model.spaces,
      entrances: campus.building.entrances.filter((item) => item.floor === state.floor),
      marks: campus.building.marks.filter((item) => item.floor === state.floor),
      amenities: campus.building.amenities.filter((item) => item.floor === state.floor),
      stairs: model.spaces.filter((space) => space.kind === 'stair').map((space) => space.center),
      selected: state.selected && !route ? (model.spaces.find((space) => space.id === state.selected) ?? null) : null,
      hovered: this.hovered,
      detail: single ? Math.min(model.opacity, 1) : 0,
      markers,
      tags,
      streets: this.surroundings?.data.streets ?? [],
      photo: this.surroundings?.isPhoto ?? false,
      ground: (px, pz) => {
        const [sx, sy] = this.toScreen(px, current.ground, pz)
        const [x0, z0, x1, z1] = this.zone
        const visible = Math.min(px - x0, x1 - px, pz - z0, z1 - pz) > 130
        return visible && sx > -40 && sx < this.width + 40 && sy > 0 && sy < this.height ? [sx, sy] : null
      },
    })
  }

  private resize(): void {
    this.width = Math.max(this.container.clientWidth, 1)
    this.height = Math.max(this.container.clientHeight, 1)
    const ratio = Math.min(devicePixelRatio, 2)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(this.width, this.height, false)
    this.canvas.width = this.width * ratio
    this.canvas.height = this.height * ratio
    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()
    this.renderer.shadowMap.needsUpdate = true
    this.invalidate()
  }

  // --- Gestes ------------------------------------------------------------------------

  private readonly preventDefault = (event: Event): void => event.preventDefault()

  private local(event: PointerEvent | WheelEvent): { x: number; y: number } {
    const box = this.container.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }

  /** Point du plan d'un étage sous une position de l'écran. */
  private groundAt(x: number, y: number, level = this.level): Vector3 | null {
    this.raycaster.setFromCamera(new Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera)
    const plane = new Plane(new Vector3(0, 1, 0), -level * this.current.gap)
    return this.raycaster.ray.intersectPlane(plane, new Vector3())
  }

  /** Plan horizontal passant par le point visé, pour le déplacement. */
  private panPoint(x: number, y: number): Vector3 | null {
    this.raycaster.setFromCamera(new Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera)
    const point = this.raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -this.current.y), new Vector3())
    // près de l'horizon, le point s'éloigne sans limite
    return point && point.distanceTo(this.camera.position) < Math.exp(this.current.zoom) * 3 ? point : null
  }

  private spaceAt(p: Vector3 | null): Space | null {
    if (!p) return null
    const model = this.model(this.state.floor)
    return model.spaces.find((space) => Math.abs(space.center[0] - p.x) < 70 && !space.hidden && insideRings([p.x, p.z], space.rings)) ?? null
  }

  private panBy(from: { x: number; y: number }, to: { x: number; y: number }): void {
    const [a, b] = [this.panPoint(from.x, from.y), this.panPoint(to.x, to.y)]
    if (!a || !b) return
    const { goal, current } = this
    const [dx, dz] = [a.x - b.x, a.z - b.z]
    this.velocity = { x: dx, z: dz }
    this.aim(goal.x + dx, goal.z + dz)
    current.x = goal.x
    current.z = goal.z
    this.placeCamera()
  }

  private rotateBy(dx: number, dy: number): void {
    this.goal.yaw -= dx * 0.0055
    if (this.state.view !== '2d') this.goal.pitch = Math.min(Math.max(this.goal.pitch + dy * 0.25, 12), 88)
  }

  /** Zoom en gardant fixe le point sous le curseur ou entre les doigts. */
  private zoomAt(factor: number, x: number, y: number): void {
    const { goal } = this
    const before = goal.zoom
    this.setZoom(goal.zoom - Math.log(factor))
    const ratio = Math.exp(goal.zoom - before)
    const anchor = this.panPoint(x, y)
    if (anchor && ratio < 1 && this.state.view !== '3d' && this.campus.hasPlan) {
      // s'approcher d'un vide tout près du bâtiment y mène ; plus loin, on visite les rues
      const inside = this.nearestInside(this.model(this.state.floor), [anchor.x, anchor.z])
      if (Math.hypot(inside[0] - anchor.x, inside[1] - anchor.z) < PULL) [anchor.x, anchor.z] = inside
    }
    if (anchor && ratio !== 1) {
      this.aim(anchor.x + (goal.x - anchor.x) * ratio, anchor.z + (goal.z - anchor.z) * ratio)
    }
  }

  /** En 3D, s'approcher assez fait entrer dans l'étage visé. */
  private maybeDive(x = this.width / 2, y = this.height / 2): void {
    if (this.state.view !== '3d' || this.goal.zoom > Math.log(this.fitDistance * 0.52) || performance.now() - this.surfaced < 700) return
    const floor = this.floorAt(x, y) ?? this.state.floor
    const p = this.groundAt(x, y, this.model(floor).floor.level)
    const landing = p && this.nearestInside(this.model(floor), [p.x, p.z])
    // loin du pavillon, on s'approche des rues, pas d'un étage
    if (p && landing && Math.hypot(landing[0] - p.x, landing[1] - p.z) > PULL) return
    this.surfaced = performance.now()
    this.landing = landing
    this.events.onDive(floor)
  }

  /** Cadre les environs du point visé, après une plongée. */
  private land([x, z]: Point): void {
    const radius = 34
    this.home()
    const overview = this.fitDistance
    this.fit([x - radius, z - radius, x + radius, z + radius], false)
    this.fitDistance = overview
  }

  /** Le point lui-même s'il est sur l'étage, sinon le point du contour le plus proche. */
  private nearestInside({ floor }: FloorModel, p: Point): Point {
    if (floor.outline.some((rings) => insideRings(p, rings))) return p
    let best: Point = p
    let shortest = Infinity
    for (const [ring] of floor.outline)
      for (let i = 0; i < ring.length; i += 2) {
        const gap = Math.hypot(ring[i] - p[0], ring[i + 1] - p[1])
        if (gap < shortest) [best, shortest] = [[ring[i], ring[i + 1]], gap]
      }
    return best
  }

  /** En 2.5D, s'éloigner au-delà de l'étage ramène au bâtiment entier. */
  private maybeSurface(): void {
    if (this.state.view !== '25d' || this.models.length < 2 || this.goal.zoom < Math.log(this.fitDistance * 1.3) || performance.now() - this.surfaced < 700) return
    this.surfaced = performance.now()
    this.events.onSurface()
  }

  /** Étage visible sous une position de l'écran, du plus haut au plus bas. */
  private floorAt(x: number, y: number): FloorId | null {
    const tag = this.tagBoxes.find((item) => Math.abs(item.x - x) < 64 * this.options.textScale && Math.abs(item.y - y) < 18 * this.options.textScale)
    if (tag) return tag.floor
    for (const model of [...this.models].reverse()) {
      if (model.opacity < 0.5) continue
      const p = this.groundAt(x, y, model.floor.level)
      if (p && model.floor.outline.some((rings) => insideRings([p.x, p.z], rings))) return model.floor.id
    }
    return null
  }

  /** Autre pavillon sous une position de l'écran : son nom ou son volume. */
  private pavilionAt(x: number, y: number): string | null {
    const open = this.campus.pavilion.id
    const box = this.pavilionBoxes.find((item) => Math.abs(item.x - x) < item.half && Math.abs(item.y - y) < 16 * this.options.textScale)
    if (box) return box.id === open ? null : box.id
    if (!this.surroundings) return null
    this.raycaster.setFromCamera(new Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera)
    for (const height of [BLOCK_HEIGHT, 0]) {
      const p = this.raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -this.current.ground - height), new Vector3())
      const found = p && Object.entries(this.surroundings.data.pavilions).find(([id, areas]) => id !== open && areas.some((rings) => insideRings([p.x, p.z], rings)))
      if (found) return found[0]
    }
    return null
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.container.setPointerCapture(event.pointerId)
    const p = this.local(event)
    this.pointers.set(event.pointerId, p)
    this.tap = this.pointers.size === 1 ? { ...p, time: performance.now(), moved: false } : null
    this.velocity = { x: 0, z: 0 }
    // le geste reprend la main sur une transition en cours
    if (this.pointers.size === 1) for (const key of ['x', 'z', 'zoom', 'yaw'] as const) this.goal[key] = this.current[key]
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    const p = this.local(event)
    const before = this.pointers.get(event.pointerId)
    if (!before) {
      if (event.pointerType !== 'mouse') return
      if (this.state.view !== '3d') this.setHovered(this.spaceAt(this.groundAt(p.x, p.y)))
      this.container.style.cursor = this.hovered || this.pavilionAt(p.x, p.y) ? 'pointer' : ''
      return
    }
    if (this.pointers.size === 1) {
      if (this.tap && !this.tap.moved && Math.hypot(p.x - this.tap.x, p.y - this.tap.y) < TAP_DISTANCE) return
      if (this.tap) this.tap.moved = true
      this.gesture = true
      const rotate = (event.buttons & 2) !== 0 || event.shiftKey || event.ctrlKey || (this.state.view === '3d' && event.pointerType === 'touch')
      if (rotate) this.rotateBy(p.x - before.x, p.y - before.y)
      else this.panBy(before, p)
      this.pointers.set(event.pointerId, p)
    } else {
      this.gesture = true
      const other = [...this.pointers].find(([id]) => id !== event.pointerId)![1]
      const [oldSpan, newSpan] = [Math.hypot(before.x - other.x, before.y - other.y), Math.hypot(p.x - other.x, p.y - other.y)]
      const middle = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 }
      const oldMiddle = { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 }
      if (oldSpan > 8 && newSpan > 8) {
        this.zoomAt(newSpan / oldSpan, middle.x, middle.y)
        const twist = Math.atan2(p.y - other.y, p.x - other.x) - Math.atan2(before.y - other.y, before.x - other.x)
        this.goal.yaw += Math.atan2(Math.sin(twist), Math.cos(twist))
      }
      this.panBy(oldMiddle, middle)
      this.pointers.set(event.pointerId, p)
      if (newSpan > oldSpan) this.maybeDive(middle.x, middle.y)
      else this.maybeSurface()
    }
    this.invalidate()
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (!this.pointers.delete(event.pointerId)) return
    if (this.pointers.size) return
    this.gesture = false
    const { tap } = this
    this.tap = null
    if (event.type === 'pointercancel') return
    if (tap && !tap.moved && performance.now() - tap.time < 600) this.onTap(tap.x, tap.y)
    else if (tap?.moved) {
      // légère inertie au lâcher
      this.aim(this.goal.x + this.velocity.x * 5, this.goal.z + this.velocity.z * 5)
    }
    this.invalidate()
  }

  private readonly onPointerLeave = (): void => {
    if (!this.pointers.size) this.setHovered(null)
  }

  private onTap(x: number, y: number): void {
    const now = performance.now()
    const isDouble = now - this.lastTap.time < 320 && Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < 30
    this.lastTap = { x, y, time: now }
    const pavilion = this.pavilionAt(x, y)
    if (pavilion) return this.events.onBuilding(pavilion)
    if (this.state.view === '3d') {
      const floor = this.floorAt(x, y)
      if (floor) this.events.onDive(floor)
      return
    }
    if (isDouble) {
      this.zoomAt(2, x, y)
      this.invalidate()
      return
    }
    const p = this.groundAt(x, y)
    if (p) this.events.onPick(this.spaceAt(p), this.state.floor, [p.x, p.z])
  }

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    const { x, y } = this.local(event)
    const delta = event.deltaMode === 1 ? event.deltaY * 18 : event.deltaY
    // un pavé tactile envoie le pincement comme une molette avec Ctrl
    this.zoomAt(Math.exp(-Math.max(-160, Math.min(160, delta)) * (event.ctrlKey ? 0.009 : 0.0022)), x, y)
    if (delta < 0) this.maybeDive(x, y)
    else this.maybeSurface()
    this.invalidate()
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const step = 60
    const center = { x: this.width / 2, y: this.height / 2 }
    const moves: Record<string, () => void> = {
      ArrowLeft: () => (event.shiftKey ? this.rotateBy(-40, 0) : this.panBy(center, { ...center, x: center.x + step })),
      ArrowRight: () => (event.shiftKey ? this.rotateBy(40, 0) : this.panBy(center, { ...center, x: center.x - step })),
      ArrowUp: () => this.panBy(center, { ...center, y: center.y + step }),
      ArrowDown: () => this.panBy(center, { ...center, y: center.y - step }),
      '+': () => this.zoomBy(1.4),
      '=': () => this.zoomBy(1.4),
      '-': () => this.zoomBy(1 / 1.4),
      Home: () => this.home(),
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    move()
    this.invalidate()
  }
}
