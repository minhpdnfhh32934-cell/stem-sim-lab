import * as THREE from 'three';
import { setNodeLook } from '../nodeLooks';
import {
  GLTFLoader,
  type GLTFLoaderPlugin,
  type GLTFParser,
} from 'three/examples/jsm/loaders/GLTFLoader.js';
import { daylight, sunDirection, twilight } from '../../../world/clock';
import {
  BUILDINGS,
  cityPlan,
  farPlan,
  groundFloors,
  hash,
  type Kind,
  lampPlan,
  type Lane,
  lanePlan,
  PERIOD,
  type Placed,
} from './layout';
import { withSharedFetches } from './sharedFetches';
import {
  carBody,
  carLights,
  farTown,
  fronts,
  gardens,
  glowTexture,
  lampHead,
  lampPool,
  lampPost,
} from './street';

// The city seen through the hub's glass floor (Phase V-2), drawn in a pass of its own before the
// world: its own sun, sky and haze follow the time of day, and none of it lights the rooms (the
// sun in those is sunlight.ts). By night (V-3) its windows light up, building by building, its street lights
// glow and pool on the roads, and its traffic drives with its lights on. Its models are the CC0 Downtown City MegaKit by Quaternius
// (public/hub-city/README.md), loaded with the hub under High only, and freed with it.

/** How far below the hub's floor the street is (m): a tower's top. */
export const CITY_DEPTH = 120;
/**
 * Parts a building leaves out outside High's inner rings (and under Medium): it keeps its walls,
 * windows and roof. The window trims are most of a building's triangles (the medium building's
 * `MI_Trim` 17 k of its 26 k, the large one's metal trim 39 k of 45 k) and too fine to see from
 * 120 m up.
 */
const SIMPLE_DROPS = new Set([
  'MI_Trim',
  'MI_Trim_MetalConcrete',
  'MI_Glass',
  'MI_InteriorWall',
  'MI_InteriorFloor',
]);
/** The game's simple city leaves out the sills and cornices too: over a quarter of what is left. */
const GAME_DROPS = new Set([...SIMPLE_DROPS, 'MI_Trim_Dark', 'MI_Trim_Green']);
/** The city per preset: rings of blocks, and how many inner ones in full detail. */
export const CITY_RINGS = { simple: { rings: 3, full: 0 }, full: { rings: 5, full: 1 } } as const;
/** Street lights to a block's side, each sidewalk: a few (Medium) or every 14 m (High). */
const LAMPS = { simple: 1, full: 3 } as const;
/** High's traffic: cars per lane, and their speed (m/s, about 40 km/h). */
const CARS_PER_LANE = 4;
const CAR_SPEED = 11;
const WINDOW_GLOW = new THREE.Color('#ffd9a3');
const LAMP_GLOW = new THREE.Color('#ffc477');
/** The game's ground between the blocks: lawns and gardens (`gardens`), or plain grass. */
const GRASS = '#6f9a52';
/** The game's roofs, lighter and cooler: over 1, since the kit's asphalt picture is dark. */
const ROOF = new THREE.Color(3.1, 3.5, 3.9);
const PAINTS = ['#c8ccd0', '#1d2228', '#8a1f1f', '#2a4a7a', '#e8e6df', '#5b5f63'].map(
  (c) => new THREE.Color(c),
);
export type CityDetail = keyof typeof CITY_RINGS;

/**
 * Makes our own abort a quiet outcome (N11, 2026-12-14). GLTFLoader logs `console.error` for every
 * texture whose download fails, whatever the reason, so when the live menu closed (Continue) and its
 * downloads were aborted, the console filled with 71 "Couldn't load texture" errors, which the
 * production e2e counts as failures. While `signal` is aborted, a picture's failure is answered with
 * an empty texture instead of an error: the load ends normally, `CityView.load` sees the abort and
 * throws away what it got. A failure with the signal still live goes on as before (logged, thrown).
 */
export function quietAbort(parser: GLTFParser, signal: AbortSignal): GLTFLoaderPlugin {
  // The loader is a TextureLoader or an ImageBitmapLoader (whose callbacks are typed apart): both
  // hand `onLoad` the texture here, so one shape covers them.
  const textures = parser.textureLoader as unknown as {
    load(
      url: string,
      onLoad: (t: THREE.Texture) => void,
      onProgress?: unknown,
      onError?: (e: unknown) => void,
    ): void;
  };
  const load = textures.load.bind(textures);
  textures.load = (url, onLoad, onProgress, onError) =>
    load(url, onLoad, onProgress, (e) =>
      signal.aborted ? onLoad(new THREE.Texture()) : onError?.(e),
    );
  return { name: 'SIMLAB_quiet_abort' };
}

/** Frees a loaded model's parts (a load that was aborted: nothing was drawn, but it was made). */
function freeNode(node: THREE.Object3D): void {
  if (!(node instanceof THREE.Mesh)) return;
  const mesh = node as unknown as THREE.Mesh;
  mesh.geometry.dispose();
  for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    for (const v of Object.values(m as unknown as Record<string, unknown>))
      if (v instanceof THREE.Texture) v.dispose();
    m.dispose();
  }
}

const KINDS: readonly Kind[] = [
  'Building_Small_1',
  'Building_Medium_2_001',
  'Building_Large_2',
  'Street_4Lane',
  'Street_4WayIntersection',
  'Sidewalk_Straight_3m',
];

// The sky by the time of day: its haze at the horizon (the background and the fog).
const HAZE_DAY = new THREE.Color('#a9c6df');
const HAZE_NIGHT = new THREE.Color('#0b1426');
const HAZE_TWILIGHT = new THREE.Color('#e3a27c');
const SUN_DAY = new THREE.Color('#fff4e2');
const SUN_LOW = new THREE.Color('#ffb070');
const scratch: [number, number, number] = [0, 0, 0];

export class CityView {
  readonly scene = new THREE.Scene();
  /** How far below the glass its street is (m). */
  readonly depth = CITY_DEPTH;
  /** The world camera's pose and lens, seeing far enough for the city. */
  readonly camera = new THREE.PerspectiveCamera(50, 1, 1, 2500);
  private readonly sun = new THREE.DirectionalLight('#ffffff', 3);
  private readonly sky = new THREE.HemisphereLight('#bcd4ea', '#5a5148', 1.2);
  private readonly fog = new THREE.FogExp2('#a9c6df', 0.0022);
  private readonly background = new THREE.Color();
  private readonly owned: { dispose(): void }[] = [];
  /** Each kind's model as loaded (its own frame; its parts' geometry is the copies'). */
  readonly models = new Map<Kind, THREE.Object3D>();
  /** Where each piece stands (the city's frame). */
  plan: readonly Placed[] = [];
  private paintedAt = -Infinity;
  /** The sun's direction its shadows were last drawn for: drawn again once it has moved. */
  private readonly shadowSun = new THREE.Vector3();
  /** The buildings' window interiors (they glow by night), the lamps' heads and pools, the cars' lights. */
  private readonly windows: THREE.MeshStandardMaterial[] = [];
  private readonly lampHeads = new THREE.MeshStandardMaterial({
    color: '#2b2b2b',
    emissive: LAMP_GLOW,
  });
  private readonly pools = new THREE.MeshBasicMaterial({
    color: LAMP_GLOW,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  private readonly carLamps = new THREE.MeshBasicMaterial({ vertexColors: true });
  /** High's traffic: each car's lane and distance along it; the body and the lights it moves. */
  private readonly traffic: { lane: Lane; s: number }[] = [];
  private cars: THREE.InstancedMesh | null = null;
  private carGlow: THREE.InstancedMesh | null = null;
  private span = 0;
  private drops: ReadonlySet<string> = GAME_DROPS;

  private constructor(private readonly detail: CityDetail) {
    this.scene.background = this.background;
    this.scene.fog = this.fog;
    this.scene.add(this.sky, this.sun, this.sun.target);
    if (detail === 'full') {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(4096, 4096);
      const c = this.sun.shadow.camera;
      [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-220, 220, 220, -220, 10, 900];
      this.sun.shadow.bias = -0.0004;
      // The sun moves a little each game minute: its shadows are drawn again then, not every frame.
      this.sun.shadow.autoUpdate = false;
    }
  }

  /**
   * Loads the city's models from `base` (the site's root) and lays out the city. `manager`: how
   * their files are found (the live wallpaper's are packed into its script: no fetch from disk).
   * `fullAt`: buildings in full detail besides the inner rings', by where they stand (the city's
   * frame; the wallpaper's, seen close from its roof).
   */
  static async load(
    base: string,
    detail: CityDetail,
    manager?: THREE.LoadingManager,
    fullAt?: (x: number, z: number) => boolean,
    signal?: AbortSignal,
  ): Promise<CityView> {
    const view = new CityView(detail);
    // The wallpaper looks at its city from close by, and High's inner ring keeps every part.
    if (fullAt || detail === 'full') view.drops = SIMPLE_DROPS;
    const loader = new GLTFLoader(manager);
    if (signal) loader.register((parser) => quietAbort(parser, signal));
    // A picture several models name fetched once (2026-12-13, N11), not once per model.
    const models = await withSharedFetches(() =>
      Promise.all(KINDS.map((kind) => loader.loadAsync(`${base}hub-city/${kind}.gltf`))),
    );
    if (signal?.aborted) {
      // Stopped while loading (the live menu closed): nothing of it is kept, drawn or uploaded.
      for (const model of models) model.scene.traverse(freeNode);
      view.dispose();
      throw new DOMException('The city load was aborted', 'AbortError');
    }
    shareTextures(models);
    KINDS.forEach((kind, i) => {
      const scene = models[i]?.scene;
      if (scene) view.models.set(kind, scene);
    });
    const { rings, full } = CITY_RINGS[detail];
    const plan = cityPlan(rings, full).map((p) =>
      fullAt && !p.full && fullAt(p.x, p.z) ? { ...p, full: true } : p,
    );
    view.plan = plan;
    KINDS.forEach((kind, i) =>
      view.lay(
        models[i]?.scene,
        plan.filter((p) => p.kind === kind),
      ),
    );
    // The ground between the blocks, under the streets (their tops are at y 0, 0.2 m thick).
    const map = fullAt ? null : gardens(6000);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2).translate(0, -0.21, 0),
      new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : GRASS, map, roughness: 0.95 }),
    );
    ground.receiveShadow = detail === 'full';
    view.owned.push(ground.geometry, ground.material);
    if (map) view.owned.push(map);
    // The live wallpaper hides this ground and dresses the roofs itself (it alone has `fullAt`).
    if (!fullAt) {
      for (const kind of BUILDINGS) {
        view.models.get(kind)?.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const material = o.material as THREE.MeshStandardMaterial;
          if (material.name === 'MI_Asphalt') material.color.copy(ROOF);
        });
      }
      view.beyond(rings);
    }
    view.scene.add(ground);
    view.street(rings, detail);
    return view;
  }

  /** The city's origin (the intersection under the glass) in world coordinates. */
  place(x: number, y: number, z: number): void {
    for (const child of this.scene.children) {
      if (child !== this.sun && child !== this.sky && child !== this.sun.target)
        child.position.set(x, y, z);
    }
    this.sun.target.position.set(x, y, z);
    this.paintedAt = -Infinity;
  }

  /** Follows the world camera, and the sky and the sun the time of day (repainted once a game minute). */
  update(view: THREE.PerspectiveCamera, clockS: number, dt: number): void {
    this.drive(dt);
    this.camera.position.copy(view.position);
    this.camera.quaternion.copy(view.quaternion);
    if (this.camera.fov !== view.fov || this.camera.aspect !== view.aspect) {
      this.camera.fov = view.fov;
      this.camera.aspect = view.aspect;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
    if (Math.abs(clockS - this.paintedAt) < 0.6) return;
    this.paintedAt = clockS;
    const day = daylight(clockS);
    const dusk = twilight(clockS);
    this.background.lerpColors(HAZE_NIGHT, HAZE_DAY, day).lerp(HAZE_TWILIGHT, 0.55 * dusk);
    this.fog.color.copy(this.background);
    sunDirection(clockS, scratch);
    const up = Math.max(0, scratch[1]);
    this.sun.position
      .set(scratch[0], scratch[1], scratch[2])
      .multiplyScalar(400)
      .add(this.sun.target.position);
    this.sun.color.lerpColors(SUN_LOW, SUN_DAY, Math.min(1, up * 2.5));
    // Down to nothing by night, never hidden: a light less, and every lit material needs another
    // program, the city's made in the one frame at sunset and at sunrise (up to 1.4 s, 2026-12-29).
    this.sun.intensity = 3.2 * Math.min(1, up * 4);
    // The city's shadows (High: every building into a 4096² map) are drawn again only once the
    // sun has moved SHADOW_TURN (every ~2 s of play): drawn every repaint, they cost a long frame
    // twice a second. Not by night, but for a city first seen then: its map must be there.
    const sunNow = SUN_NOW.set(scratch[0], scratch[1], scratch[2]).normalize();
    const moved = up > 0 && sunNow.dot(this.shadowSun) < Math.cos(SHADOW_TURN);
    if (this.shadowSun.lengthSq() === 0 || moved) {
      this.shadowSun.copy(sunNow);
      this.sun.shadow.needsUpdate = true;
    }
    this.sky.intensity = 0.25 + 1.1 * day;
    // The night's lights: full from dusk to dawn, fading in and out through the twilight.
    const night = 1 - day;
    for (const m of this.windows) m.emissiveIntensity = 1.6 * night;
    this.lampHeads.emissiveIntensity = 3 * night;
    this.pools.opacity = 0.55 * night;
    this.pools.visible = night > 0.01;
    this.carLamps.color.setScalar(0.35 + 1.8 * night);
  }

  /** Its textures, uploaded before it is first drawn (WorldRenderer.loadCity: one a frame). */
  get textures(): THREE.Texture[] {
    return this.owned.filter((thing) => thing instanceof THREE.Texture);
  }

  dispose(): void {
    for (const thing of this.owned) thing.dispose();
    this.owned.length = 0;
    this.sun.dispose(); // with its shadow map
    this.scene.clear();
  }

  /**
   * The town goes on to the haze beyond its downloaded buildings: plain houses, one draw, the
   * ground floors of the downloaded ones among them.
   */
  private beyond(rings: number): void {
    const [map, glow] = [fronts(false), fronts(true)];
    const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.9 });
    material.emissive.copy(WINDOW_GLOW);
    material.emissiveMap = glow;
    material.emissiveIntensity = 0;
    if (glow) this.windows.push(material); // without its picture whole walls would glow
    const houses = [...groundFloors(this.plan), ...farPlan(rings)];
    const mesh = new THREE.Mesh(farTown(houses), material);
    this.owned.push(mesh.geometry, material);
    for (const texture of [map, glow]) if (texture) this.owned.push(texture);
    this.scene.add(mesh);
  }

  /** An interior material lit by night: its picture glows, each copy as much as its colour says. */
  private lit(material: THREE.MeshStandardMaterial): void {
    material.emissive.copy(WINDOW_GLOW);
    material.emissiveMap = material.map;
    material.emissiveIntensity = 0;
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\n  totalEmissiveRadiance *= vColor;\n#endif',
      );
    };
    setNodeLook(material, { kind: 'city-window' });
    this.windows.push(material);
  }

  /** The street lights (Medium: a few; High: every 14 m) and, under High, the traffic. */
  private street(rings: number, detail: CityDetail): void {
    const matrix = new THREE.Matrix4();
    const lamps = lampPlan(rings, LAMPS[detail]);
    const post = new THREE.MeshStandardMaterial({
      color: '#3b3f44',
      roughness: 0.6,
      metalness: 0.4,
    });
    const glow = glowTexture();
    this.pools.map = glow;
    const parts: [THREE.BufferGeometry, THREE.Material][] = [
      [lampPost(), post],
      [lampHead(), this.lampHeads],
      [lampPool(), this.pools],
    ];
    for (const [geometry, material] of parts) {
      const mesh = new THREE.InstancedMesh(geometry, material, lamps.length);
      lamps.forEach((lamp, i) => {
        mesh.setMatrixAt(i, matrix.makeRotationY(lamp.turn).setPosition(lamp.x, 0, lamp.z));
      });
      mesh.computeBoundingSphere();
      this.owned.push(geometry, mesh);
      this.scene.add(mesh);
    }
    this.owned.push(post, this.lampHeads, this.pools, this.carLamps);
    if (glow) this.owned.push(glow);
    if (detail !== 'full') return;
    // Traffic: cars spread along every lane, each its own paint.
    this.span = 2 * rings * PERIOD;
    for (const lane of lanePlan(rings)) {
      for (let k = 0; k < CARS_PER_LANE; k++) {
        this.traffic.push({ lane, s: ((k + hash(lane.offset, k)) / CARS_PER_LANE) * this.span });
      }
    }
    const paint = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.5 });
    const cars = new THREE.InstancedMesh(carBody(), paint, this.traffic.length);
    const glowing = new THREE.InstancedMesh(carLights(), this.carLamps, this.traffic.length);
    this.traffic.forEach((car, i) => {
      const color = PAINTS[Math.floor(hash(car.lane.offset, car.s) * PAINTS.length)];
      if (color) cars.setColorAt(i, color);
    });
    for (const mesh of [cars, glowing]) {
      mesh.frustumCulled = false; // they move: their bounds would go stale
      this.owned.push(mesh.geometry, mesh);
      this.scene.add(mesh);
    }
    this.owned.push(paint);
    [this.cars, this.carGlow] = [cars, glowing];
    this.drive(0);
  }

  /** The traffic moved on by `dt` (no allocation: per frame). */
  private drive(dt: number): void {
    const { cars, carGlow } = this;
    if (!cars || !carGlow) return;
    const half = this.span / 2;
    for (let i = 0; i < this.traffic.length; i++) {
      const car = this.traffic[i];
      if (!car) continue;
      const { lane } = car;
      car.s = (car.s + CAR_SPEED * dt) % this.span;
      const along = (car.s - half) * lane.direction;
      const forward = lane.direction > 0;
      CAR.makeRotationY(
        lane.alongX ? (forward ? 0 : Math.PI) : forward ? -Math.PI / 2 : Math.PI / 2,
      );
      if (lane.alongX) CAR.setPosition(along, 0, lane.offset);
      else CAR.setPosition(lane.offset, 0, along);
      cars.setMatrixAt(i, CAR);
      carGlow.setMatrixAt(i, CAR);
    }
    cars.instanceMatrix.needsUpdate = true;
    carGlow.instanceMatrix.needsUpdate = true;
  }

  /**
   * One model's copies: an InstancedMesh per part (per material), a matrix per copy — a draw per
   * part, not per copy. A copy outside the full rings leaves out the parts `drops` names.
   */
  private lay(model: THREE.Object3D | undefined, copies: readonly Placed[]): void {
    if (!model || copies.length === 0) return;
    model.updateMatrixWorld(true);
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const at = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const material = object.material as THREE.MeshStandardMaterial;
      // The kit's vertex colours are its source shader's wear masks, not colours: a red cast here.
      material.vertexColors = false;
      const used = this.drops.has(material.name) ? copies.filter((c) => c.full) : copies;
      if (used.length === 0) return;
      const mesh = new THREE.InstancedMesh(object.geometry, material, used.length);
      const interior = material.name.startsWith('MI_FakeInterior');
      if (interior) this.lit(material);
      const shade = new THREE.Color();
      used.forEach((copy, i) => {
        turn.setFromAxisAngle(up, copy.turn);
        matrix.compose(at.set(copy.x, 0, copy.z), turn, one).multiply(object.matrixWorld);
        mesh.setMatrixAt(i, matrix);
        // How many of a building's rooms are lit at night (fixed, from where it stands): 25–100 %.
        if (interior) mesh.setColorAt(i, shade.setScalar(0.25 + 0.75 * hash(copy.x, copy.z)));
      });
      mesh.computeBoundingSphere();
      // The trim and glass cast none: the walls' shadow is the building's, at a sixth of the triangles.
      mesh.castShadow = this.detail === 'full' && !this.drops.has(material.name);
      mesh.receiveShadow = this.detail === 'full';
      this.owned.push(object.geometry as THREE.BufferGeometry, material, mesh);
      for (const map of MAPS) {
        const texture = material[map];
        if (texture && !this.owned.includes(texture)) this.owned.push(texture);
      }
      this.scene.add(mesh);
    });
  }
}

/** The maps a city material may have (and keeps: `lay`). */
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const;

/** What `shareTextures` reads of a loaded glTF (GLTFLoader's result). */
interface LoadedModel {
  scene: THREE.Object3D;
  parser: {
    json: { textures?: { source?: number }[]; images?: { uri?: string }[] };
    associations: Map<unknown, { textures?: number }>;
  };
}

/**
 * One texture per picture for the whole city: each model's loader made its own of the pictures the
 * models share (a picture in up to five models: ~70 textures of 20 pictures, each uploaded,
 * 2026-11-14). Only a texture the same in every setting is shared.
 */
export function shareTextures(models: readonly LoadedModel[]): void {
  const kept = new Map<string, THREE.Texture>();
  for (const { scene, parser } of models) {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const material = object.material as THREE.MeshStandardMaterial;
      for (const slot of MAPS) {
        const texture = material[slot];
        const index = texture ? parser.associations.get(texture)?.textures : undefined;
        const source = index === undefined ? undefined : parser.json.textures?.[index]?.source;
        const uri = source === undefined ? undefined : parser.json.images?.[source]?.uri;
        if (!texture || !uri) continue;
        const t = texture;
        const key = [
          uri,
          t.colorSpace,
          t.channel,
          t.flipY,
          t.wrapS,
          t.wrapT,
          t.magFilter,
          t.minFilter,
          t.offset.toArray(),
          t.repeat.toArray(),
          t.rotation,
        ].join('|');
        const one = kept.get(key);
        if (one) material[slot] = one;
        else kept.set(key, texture);
      }
    });
  }
}

/** How far the sun turns (rad) before the city's shadows are drawn again. */
const SHADOW_TURN = THREE.MathUtils.degToRad(0.8);
const SUN_NOW = new THREE.Vector3();

/** A car's place this frame (scratch: the traffic moves every frame). */
const CAR = new THREE.Matrix4();
