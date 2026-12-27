/**
 * Construit le modèle 3D d'un étage : dalle, planchers colorés, murs extrudés,
 * marches, portes et bassin. Une seule géométrie par matière, pour rester
 * fluide sur un téléphone.
 */
import {
  BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments,
  Mesh, MeshLambertMaterial, ShapeUtils, Vector2, type Material,
} from 'three'
import { doorKey, type Door, type Floor, type Ring, type SectorId, type Space } from '../../shared/types.ts'
import { COLORS, floorColor } from './palette.ts'

/** Murs coupés à mi-hauteur, comme une maquette, pour voir l'intérieur des locaux. */
export const WALL_HEIGHT = 1.35
const SLAB_THICKNESS = 0.45

const toVectors = (ring: Ring): Vector2[] => {
  const out: Vector2[] = []
  for (let i = 0; i < ring.length; i += 2) out.push(new Vector2(ring[i], ring[i + 1]))
  return out
}

/** Accumule des triangles, avec normales et couleurs facultatives. */
class MeshBuilder {
  readonly positions: number[] = []
  readonly normals: number[] = []

  /** Polygone horizontal tourné vers le haut. */
  addCap(rings: Ring[], y: number): number {
    const [contour, ...holes] = rings.map(toVectors)
    // l'ordre des sommets importe peu : triangulateShape accepte les deux sens
    const all = [contour, ...holes].flat()
    let count = 0
    for (const [a, b, c] of ShapeUtils.triangulateShape(contour, holes)) {
      const [p, q, r] = [all[a], all[b], all[c]]
      const up = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) < 0
      for (const v of up ? [p, q, r] : [p, r, q]) {
        this.positions.push(v.x, y, v.y)
        this.normals.push(0, 1, 0)
      }
      count += 3
    }
    return count
  }

  /** Faces verticales d'un polygone, entre deux hauteurs. */
  addSides(rings: Ring[], y0: number, y1: number): void {
    for (const ring of rings)
      for (let i = 0; i < ring.length; i += 2) {
        const j = (i + 2) % ring.length
        const [ax, az, bx, bz] = [ring[i], ring[i + 1], ring[j], ring[j + 1]]
        const length = Math.hypot(bx - ax, bz - az) || 1
        const [nx, nz] = [(bz - az) / length, -(bx - ax) / length]
        this.positions.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az)
        for (let k = 0; k < 6; k++) this.normals.push(nx, 0, nz)
      }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    return geometry
  }
}

/** Polygone plat isolé (survol, sélection). */
export function flatGeometry(rings: Ring[], y: number): BufferGeometry {
  return flatAreas([rings], y)
}

/** Plusieurs zones plates réunies en une seule géométrie. */
export function flatAreas(areas: Ring[][], y: number): BufferGeometry {
  const builder = new MeshBuilder()
  areas.forEach((rings) => builder.addCap(rings, y))
  return builder.build()
}

/** Côtés de plusieurs volumes, du sol à une hauteur commune. */
export function prismSides(areas: Ring[][], height: number): BufferGeometry {
  const builder = new MeshBuilder()
  areas.forEach((rings) => builder.addSides(rings, 0, height))
  return builder.build()
}

/** Prisme d'un espace, pour la sélection en relief. */
export function prismGeometry(rings: Ring[], height: number): BufferGeometry {
  const builder = new MeshBuilder()
  builder.addCap(rings, height)
  builder.addSides(rings, 0, height)
  return builder.build()
}

function lines(points: number[], color: string): LineSegments {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
  return new LineSegments(geometry, new LineBasicMaterial({ color, transparent: true }))
}

export class FloorModel {
  readonly floor: Floor
  readonly spaces: Space[]
  readonly group = new Group()
  readonly walls = new Group()
  private readonly basins: { sector: string; material: MeshLambertMaterial }[] = []
  readonly bounds: [number, number, number, number]
  opacity = 1
  private readonly ranges: { space: Space; start: number; count: number }[] = []
  private readonly colors: BufferAttribute
  private readonly materials: Material[] = []

  constructor(floor: Floor, spaces: Space[]) {
    this.floor = floor
    this.spaces = spaces
    const lambert = (color: string, vertexColors = false) => {
      const material = new MeshLambertMaterial({ color, vertexColors, transparent: true })
      this.materials.push(material)
      return material
    }

    const slabTop = new MeshBuilder()
    const slabSide = new MeshBuilder()
    floor.outline.forEach((rings) => {
      slabTop.addCap(rings, 0)
      slabSide.addSides(rings, -SLAB_THICKNESS, 0)
    })
    const top = new Mesh(slabTop.build(), lambert(COLORS.slab))
    const side = new Mesh(slabSide.build(), lambert(COLORS.slabSide))

    const plan = new MeshBuilder()
    for (const space of spaces) {
      const start = plan.positions.length / 3
      this.ranges.push({ space, start, count: plan.addCap(space.rings, 0.04) })
    }
    const planGeometry = plan.build()
    this.colors = new BufferAttribute(new Float32Array(plan.positions.length), 3)
    planGeometry.setAttribute('color', this.colors)
    const planMesh = new Mesh(planGeometry, lambert('#ffffff', true))
    planMesh.receiveShadow = true
    top.receiveShadow = true

    const caps = new MeshBuilder()
    const sides = new MeshBuilder()
    floor.walls.forEach((rings) => {
      caps.addCap(rings, WALL_HEIGHT)
      sides.addSides(rings, 0, WALL_HEIGHT)
    })
    const wallCaps = new Mesh(caps.build(), lambert(COLORS.wallTop))
    const wallSides = new Mesh(sides.build(), lambert(COLORS.wallSide))
    wallSides.castShadow = true
    this.walls.add(wallCaps, wallSides)

    const locked = new Set(floor.restrictedDoors)
    const doorLines = (keep: (door: Door) => boolean, y: number, color: string) => lines(floor.doors.filter(keep).flatMap(([a, b, c, d]) => [a, y, b, c, y, d]), color)
    const details = [
      lines(floor.treads.flatMap(([a, b, c, d]) => [a, 0.08, b, c, 0.08, d]), COLORS.tread),
      doorLines((door) => !door[4] && !locked.has(doorKey(door)), 0.08, COLORS.door),
      doorLines((door) => Boolean(door[4]) && !locked.has(doorKey(door)), 0.1, COLORS.exit),
      doorLines((door) => locked.has(doorKey(door)), 0.1, COLORS.locked),
    ]
    details.forEach((item) => this.materials.push(item.material as Material))
    this.group.add(side, top, planMesh, ...details, this.walls)

    for (const space of spaces)
      if (space.water) {
        const material = lambert(COLORS.water)
        this.group.add(new Mesh(flatGeometry([space.water], 0.07), material))
        this.basins.push({ sector: space.sector, material })
      }

    const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [ring] of floor.outline)
      for (let i = 0; i < ring.length; i += 2) {
        box[0] = Math.min(box[0], ring[i])
        box[1] = Math.min(box[1], ring[i + 1])
        box[2] = Math.max(box[2], ring[i])
        box[3] = Math.max(box[3], ring[i + 1])
      }
    this.bounds = box
    // pas sur les groupes : leur rang l'emporterait sur celui de l'itinéraire
    this.group.traverse((item) => {
      if (!(item instanceof Group)) item.renderOrder = floor.level + 2
    })
    this.paint(null)
  }

  /** Recolore les planchers selon le secteur mis en valeur. */
  paint(highlighted: SectorId | null): void {
    const color = new Color()
    for (const { space, start, count } of this.ranges) {
      color.set(floorColor(space, highlighted))
      for (let i = start; i < start + count; i++) this.colors.setXYZ(i, color.r, color.g, color.b)
    }
    this.colors.needsUpdate = true
    for (const { sector, material } of this.basins) material.color.set(highlighted && sector !== highlighted ? COLORS.slabSide : COLORS.water)
  }

  setOpacity(value: number): void {
    if (Math.abs(value - this.opacity) < 0.002 && value !== 0 && value !== 1) return
    this.opacity = value
    this.group.visible = value > 0.01
    for (const material of this.materials) {
      material.opacity = value
      material.depthWrite = value > 0.6
    }
  }

  dispose(): void {
    this.group.traverse((item) => {
      if (item instanceof Mesh || item instanceof LineSegments) item.geometry.dispose()
    })
    this.materials.forEach((material) => material.dispose())
  }
}
