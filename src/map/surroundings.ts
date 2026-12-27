/**
 * Alentours d'un campus : rues, bâtiments voisins, eau et autres pavillons, avec
 * ou sans photo aérienne. Les fichiers viennent de pipeline/surroundings.py et
 * sont servis par l'application ; une photo n'est téléchargée qu'à la première
 * demande, et la photo détaillée d'un pavillon seulement s'il est ouvert.
 */
import { Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader, type Material, type Texture } from 'three'
import type { SiteMap, Zone } from '../../shared/sites.ts'
import type { Ring } from '../../shared/types.ts'
import { flatAreas, prismSides } from './floorModel.ts'
import { COLORS } from './palette.ts'

/** Largeur du fondu au bord de la zone connue, en mètres. */
const FADE = 230
/** Largeur du fondu entre la photo détaillée et la photo d'ensemble, aux teintes différentes. */
const BLEND = 70
/** Hauteurs relatives des couches, assez écartées pour ne pas scintiller de loin. */
const LAYERS = { overview: -0.9, water: -0.8, detail: -0.75, paths: -0.6, buildings: -0.5, roads: -0.45 }
/** Hauteur des pavillons montrés en volume simple, en mètres. */
export const BLOCK_HEIGHT = 5

type Shader = Parameters<MeshBasicMaterial['onBeforeCompile']>[0]

/** Matériau uni qui s'efface près du bord d'une zone, pour que la carte n'ait pas de bord net. */
function fading(material: MeshBasicMaterial, [x0, z0, x1, z1]: Zone, width = FADE): MeshBasicMaterial {
  material.transparent = true
  material.depthWrite = false
  material.onBeforeCompile = (shader: Shader) => {
    shader.uniforms.zone = { value: [x0, z0, x1, z1] }
    shader.uniforms.fade = { value: width }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nuniform vec4 zone;\nuniform float fade;')
      .replace('#include <opaque_fragment>', 'vec2 inner = smoothstep(vec2(0.0), vec2(fade), min(vGround - zone.xy, zone.zw - vGround));\ndiffuseColor.a *= inner.x * inner.y;\n#include <opaque_fragment>')
  }
  return material
}

interface Photo {
  mesh: Mesh
  material: MeshBasicMaterial
  ready: boolean
}

export class Surroundings {
  readonly group = new Group()
  readonly data: SiteMap
  private readonly drawn: { mesh: Mesh; material: MeshBasicMaterial; plain: number; photo: number }[] = []
  private readonly blocks = new Map<string, Group>()
  private readonly photos = new Map<string, Photo>()
  private readonly anisotropy: number
  private readonly onChange: () => void
  private satellite = false
  /** Pavillon ouvert. */
  private active = ''
  /** Avancement du fondu entre le dessin (0) et la photo (1). */
  private mix = 0
  private disposed = false

  constructor(data: SiteMap, anisotropy: number, onChange: () => void) {
    this.data = data
    this.anisotropy = anisotropy
    this.onChange = onChange
    const add = (areas: Ring[][], y: number, color: string, plain: number, photo: number) => {
      const material = fading(new MeshBasicMaterial({ color, opacity: plain }), data.zone)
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
    for (const [id, areas] of Object.entries(data.pavilions)) this.blocks.set(id, this.block(areas))
  }

  /** Vrai si la photo est affichée ou en train d'apparaître. */
  get isPhoto(): boolean {
    return this.satellite && Boolean(this.photos.get(this.overview)?.ready)
  }

  private get overview(): string {
    return this.data.photos.find((photo) => !photo.building)!.name
  }

  setSatellite(on: boolean): void {
    if (on === this.satellite) return
    this.satellite = on
    this.loadPhotos()
    this.onChange()
  }

  /**
   * Indique le pavillon ouvert.
   *
   * @param id Identifiant du pavillon.
   * @param hasPlan Vrai si son plan est dessiné : il n'a alors pas besoin de volume simple.
   */
  setActive(id: string, hasPlan: boolean): void {
    this.active = id
    this.blocks.forEach((block, name) => (block.visible = name !== id || !hasPlan))
    this.loadPhotos()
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
    for (const { mesh, material, ready } of this.photos.values()) {
      material.opacity = this.mix
      mesh.visible = ready && this.mix > 0.01
    }
    return moving
  }

  dispose(): void {
    this.disposed = true
    this.group.traverse((item) => {
      if (!(item instanceof Mesh)) return
      item.geometry.dispose()
      const material = item.material as Material & { map?: Texture | null }
      material.map?.dispose()
      material.dispose()
    })
  }

  /** Pavillon en volume simple ; sur la photo, il laisse deviner le vrai toit. */
  private block(areas: Ring[][]): Group {
    const block = new Group()
    const add = (mesh: Mesh<ReturnType<typeof flatAreas>, MeshBasicMaterial>, photo: number, order: number) => {
      mesh.renderOrder = order
      block.add(mesh)
      this.drawn.push({ mesh, material: mesh.material, plain: 1, photo })
    }
    add(new Mesh(prismSides(areas, BLOCK_HEIGHT), new MeshBasicMaterial({ color: COLORS.pavilionSide, transparent: true })), 0.35, -2)
    add(new Mesh(flatAreas(areas, BLOCK_HEIGHT), new MeshBasicMaterial({ color: COLORS.pavilion, transparent: true })), 0.45, -1)
    this.group.add(block)
    return block
  }

  private loadPhotos(): void {
    if (!this.satellite) return
    for (const { name, area, building } of this.data.photos) if (!this.photos.has(name) && (!building || building === this.active)) this.loadPhoto(name, area, Boolean(building))
  }

  private loadPhoto(name: string, area: Zone, detail: boolean): void {
    const [x0, z0, x1, z1] = area
    const texture = new TextureLoader().load(
      `${import.meta.env.BASE_URL}surroundings/${name}.webp`,
      () => {
        photo.ready = true
        if (!this.disposed) this.onChange()
      },
      undefined,
      () => {
        // photo inaccessible : on garde le dessin des rues, et un nouvel essai reste possible
        this.photos.delete(name)
        this.group.remove(photo.mesh)
        if (!this.disposed) this.onChange()
      },
    )
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = this.anisotropy
    texture.minFilter = LinearMipmapLinearFilter
    texture.magFilter = LinearFilter
    const material = fading(new MeshBasicMaterial({ map: texture, opacity: 0 }), detail ? area : this.data.zone, detail ? BLEND : FADE)
    const mesh = new Mesh(new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), material)
    const y = detail ? LAYERS.detail : LAYERS.overview
    mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2)
    mesh.renderOrder = -10 + y
    mesh.visible = false
    const photo: Photo = { mesh, material, ready: false }
    this.group.add(mesh)
    this.photos.set(name, photo)
  }
}
