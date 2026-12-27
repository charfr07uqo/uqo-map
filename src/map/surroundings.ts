/**
 * Alentours du pavillon : rues, bâtiments voisins et eau, avec ou sans photo
 * aérienne. Les fichiers viennent de pipeline/surroundings.py et sont servis par
 * l'application ; la photo n'est téléchargée qu'à la première demande.
 */
import { Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader, type Material, type Texture } from 'three'
import type { Ring } from '../../shared/types.ts'
import { flatAreas } from './floorModel.ts'
import { COLORS } from './palette.ts'

/** Endroit où écrire un nom de rue : nom, point, direction et longueur disponible. */
export type StreetLabel = [name: string, x: number, y: number, dx: number, dy: number, length: number]

export interface SurroundingsData {
  photos: { near: number[]; far: number[] }
  roads: Ring[][]
  paths: Ring[][]
  buildings: Ring[][]
  water: Ring[][]
  streets: StreetLabel[]
}

/** Direction du nord sur le plan, en degrés dans le sens horaire (0 = haut du plan). */
export const NORTH = 188.7

const FADE = { from: 560, to: 800 }
/** Hauteurs relatives des couches, assez écartées pour ne pas scintiller de loin. */
const LAYERS = { far: -0.9, water: -0.8, near: -0.75, paths: -0.6, buildings: -0.5, roads: -0.45 }

/** Matériau uni qui s'efface avec la distance, pour que la carte n'ait pas de bord net. */
function fading(material: MeshBasicMaterial): MeshBasicMaterial {
  material.transparent = true
  material.depthWrite = false
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <opaque_fragment>', `diffuseColor.a *= 1.0 - smoothstep(${FADE.from}.0, ${FADE.to}.0, length(vGround));\n#include <opaque_fragment>`)
  }
  return material
}

export class Surroundings {
  readonly group = new Group()
  readonly streets: StreetLabel[]
  private readonly data: SurroundingsData
  private readonly drawn: { mesh: Mesh; material: MeshBasicMaterial; plain: number; photo: number }[] = []
  private readonly photos: { mesh: Mesh; material: MeshBasicMaterial }[] = []
  private readonly anisotropy: number
  private readonly onChange: () => void
  private satellite = false
  /** Avancement du fondu entre le dessin (0) et la photo (1). */
  private mix = 0
  private pending = 0

  constructor(data: SurroundingsData, anisotropy: number, onChange: () => void) {
    this.data = data
    this.streets = data.streets
    this.anisotropy = anisotropy
    this.onChange = onChange
    const add = (areas: Ring[][], y: number, color: string, plain: number, photo: number) => {
      const material = fading(new MeshBasicMaterial({ color, opacity: plain }))
      const mesh = new Mesh(flatAreas(areas, 0), material)
      mesh.position.y = y
      mesh.renderOrder = -8 + y
      this.group.add(mesh)
      this.drawn.push({ mesh, material, plain, photo })
    }
    add(data.water, LAYERS.water, COLORS.river, 1, 0)
    add(data.paths, LAYERS.paths, COLORS.road, 0.75, 0)
    add(data.buildings, LAYERS.buildings, COLORS.neighbour, 1, 0)
    add(data.roads, LAYERS.roads, COLORS.road, 1, 0.16)
  }

  /** Vrai si la photo est affichée ou en train d'apparaître. */
  get isPhoto(): boolean {
    return this.satellite && this.photos.length > 0 && !this.pending
  }

  setSatellite(on: boolean): void {
    if (on === this.satellite) return
    this.satellite = on
    if (on && !this.photos.length) this.loadPhotos()
    this.onChange()
  }

  /**
   * Fait avancer le fondu vers le fond voulu.
   *
   * @param ease Part du chemin à parcourir pendant cette image (0 à 1).
   * @returns Vrai tant que le fondu continue.
   */
  step(ease: number): boolean {
    const target = this.isPhoto ? 1 : 0
    const moving = Math.abs(target - this.mix) > 0.004
    this.mix = moving ? this.mix + (target - this.mix) * ease : target
    for (const { mesh, material, plain, photo } of this.drawn) {
      material.opacity = plain + (photo - plain) * this.mix
      mesh.visible = material.opacity > 0.01
    }
    for (const { mesh, material } of this.photos) {
      material.opacity = this.mix
      mesh.visible = this.mix > 0.01
    }
    return moving
  }

  dispose(): void {
    for (const mesh of this.group.children as Mesh[]) {
      mesh.geometry.dispose()
      const material = mesh.material as Material & { map?: Texture | null }
      material.map?.dispose()
      material.dispose()
    }
  }

  private loadPhotos(): void {
    const loader = new TextureLoader()
    for (const name of ['far', 'near'] as const) {
      const [halfX, halfY] = this.data.photos[name]
      this.pending++
      const done = () => {
        this.pending--
        this.onChange()
      }
      const texture = loader.load(`/surroundings/${name}.webp`, done, undefined, () => {
        // photo inaccessible : on garde le dessin des rues, et un nouvel essai reste possible
        this.photos.splice(0).forEach(({ mesh }) => this.group.remove(mesh))
        done()
      })
      texture.colorSpace = SRGBColorSpace
      texture.anisotropy = this.anisotropy
      texture.minFilter = LinearMipmapLinearFilter
      texture.magFilter = LinearFilter
      const material = fading(new MeshBasicMaterial({ map: texture, opacity: 0 }))
      const geometry = new PlaneGeometry(halfX * 2, halfY * 2).rotateX(-Math.PI / 2)
      const mesh = new Mesh(geometry, material)
      mesh.position.y = LAYERS[name]
      mesh.renderOrder = -10 + LAYERS[name]
      mesh.visible = false
      this.group.add(mesh)
      this.photos.push({ mesh, material })
    }
  }
}
