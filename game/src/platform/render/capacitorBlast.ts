import * as THREE from 'three';
import type { GraphicsQuality } from '../../persistence/settings';
import { blastFlinch, blastJolt } from '../../gameplay/player/hurt';
import { prefersReducedMotion } from './assemblyHandTimeline';
import { type LidLaunch, type LidPath, lidPath, type LidPose, lidPose } from './lidFlight';
import { Particles } from './particles';

// An electrolytic capacitor bursting on the circuit bench (owner's request 2026-12-11), drawn:
// the instant's white-yellow flash, the mist of electrolyte droplets and its vapour, the shreds of
// paper separator, aluminium foil and PVC sleeve thrown up out of the torn vent — falling back
// under gravity and air drag, bouncing once on the bench and lying there a while — and a puff of
// dark smoke into the shared smoke pool; and the scored top of its can, torn off at its crimp and
// thrown up whole, tumbling, coming down by the can, bouncing once and lying there a while
// (`lidFlight`). What stays (the opened can, the soot) is the circuit view's: drawn from the
// part's saved state. Everything here is made once and reused: nothing is allocated per frame or
// per burst; `dispose` frees it all.

/** The thrown top: its radius and thickness (m), its domed middle's height, as the can's. */
const LID_R = 0.0152 * 0.98;
const LID_T = 0.0016;
const LID_DOME = LID_R * 0.22;

/** A thrown top's throw, its legs, its pose now, and when (the view's clock) it was thrown. */
interface Lid {
  readonly mesh: THREE.Group;
  readonly launch: { -readonly [K in keyof LidLaunch]: LidLaunch[K] } & {
    board: [number, number, number, number];
  };
  readonly path: LidPath;
  readonly pose: LidPose;
  /** Where the vent was (world) and when it burst; whether it is still seen. */
  readonly at: THREE.Vector3;
  /** The level axis it tumbles about (world, unit). */
  readonly axis: THREE.Vector3;
  t: number;
  live: boolean;
}

/** How many shreds at most are in the air or lying at once (two bursts' worth). */
const SHREDS = 192;
/** Shreds per burst at full strength, by preset (Low few, High the most). */
const PER_BURST: Readonly<Record<GraphicsQuality, number>> = {
  low: 44,
  medium: 70,
  high: 88,
};
/** Vapour puffs and sparks per burst at full strength, by preset (even Low reads as a burst). */
const VAPOUR: Readonly<Record<GraphicsQuality, number>> = {
  low: 26,
  medium: 44,
  high: 60,
};
const SPARKS: Readonly<Record<GraphicsQuality, number>> = {
  low: 24,
  medium: 40,
  high: 56,
};
/**
 * The flash (owner's review 2026-12-11): its light at full for FLASH_HOLD_S — three frames at 30
 * fps — then gone with a time constant FLASH_TAU_S; its white-hot core a little longer.
 */
const FLASH_HOLD_S = 0.1;
const FLASH_TAU_S = 0.045;
const FLASH_CANDELA = 60;
const CORE_S = 0.22;
/** The share of the flash's light under High (its lighting and bloom are physical). */
const FLASH_HIGH = 0.1;
/** Mist droplets per burst at full strength, by preset. */
const MIST: Readonly<Record<GraphicsQuality, number>> = {
  low: 40,
  medium: 90,
  high: 130,
};
const GRAVITY = 9.81;
/** A shred lies this long (s) on the bench before it shrinks away, over FADE_S. */
const LIE_S = 9;
const FADE_S = 1.5;
/** How long (s) after a burst the player still flinches, and how far (m) it reaches. */
const FLINCH_S = 0.6;

/** Element `i` of a typed array (0 past its end: never, as used here). */
const read = (a: Float32Array | Int8Array, i: number): number => a[i] ?? 0;

/** What a shred is: wet paper separator, aluminium foil, or a strip of the PVC sleeve. */
const PAPER = new THREE.Color('#d9ccaa');
const WET_PAPER = new THREE.Color('#a88d5e');
const FOIL = new THREE.Color('#eef1f3');

interface Burst {
  /** Where (world) and when (the view's clock, s) it burst, how hard (0.5…1). */
  readonly at: THREE.Vector3;
  t: number;
  strength: number;
  live: boolean;
}

/**
 * The bursts of electrolytic capacitors drawn, at most two at once (a third takes the oldest's
 * place). Owned by the circuit view: `start` at a burst, `update` each frame, `flinch` on the
 * player's camera, `dispose` once.
 */
export class CapacitorBlasts {
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.PlaneGeometry(1, 1);
  private readonly material = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    roughness: 0.4,
    metalness: 0.35,
  });
  private readonly shreds = new THREE.InstancedMesh(this.geometry, this.material, SHREDS);
  /** Per shred: position, velocity, spin axis (unit), angle, spin rate, age, size, state. */
  private readonly pos = new Float32Array(SHREDS * 3);
  private readonly vel = new Float32Array(SHREDS * 3);
  private readonly axis = new Float32Array(SHREDS * 3);
  private readonly angle = new Float32Array(SHREDS);
  private readonly spin = new Float32Array(SHREDS);
  private readonly age = new Float32Array(SHREDS);
  private readonly size = new Float32Array(SHREDS * 2);
  /** −1 unused; 0 flying; 1 lying on the bench; its drag (1/s) by what it is. */
  private readonly state = new Int8Array(SHREDS).fill(-1);
  private readonly drag = new Float32Array(SHREDS);
  /** The bench's height under each shred (m): the board's top where it burst. */
  private readonly floor = new Float32Array(SHREDS);
  private next = 0;
  private flying = 0;
  /** The bench under the last burst (world x0, z0, x1, z1) and its top's height. */
  private readonly bench: [number, number, number, number] = [0, 0, 0, 0];
  private benchY = 0;
  /** The electrolyte's droplets, its vapour, the flash. */
  private readonly mist = new Particles(400, '#b9a37a', false, {
    opacity: 0.55,
    grow: 0.8,
    lift: -5,
    drag: 3.2,
  });
  private readonly vapour = new Particles(260, '#a39d92', false, {
    opacity: 0.62,
    grow: 4.5,
    lift: 0.7,
    drag: 1.1,
    air: 0.8,
  });
  /** The thin grey column that rises from the hot remains (`smolder`). */
  private readonly column = new Particles(260, '#6f6a63', false, {
    opacity: 0.42,
    grow: 3.5,
    lift: 0.55,
    drag: 0.7,
    air: 0.5,
  });
  /** Burning droplets and specks of foil thrown out in the first instant. */
  private readonly sparks = new Particles(160, '#ffb347', true, {
    opacity: 1,
    grow: -0.7,
    lift: -6,
    drag: 1.6,
    ramp: ['#fff6d8', '#ffb347', '#c2410c'],
  });
  /** The flash's light: one, pooled, in the scene from the first burst on (off: intensity 0). */
  private readonly light = new THREE.PointLight('#ffe2b0', 0, 4, 2);
  /** Its white-hot core, a soft additive glow. */
  /** Made at the first burst (nothing of it in the scene before). */
  private coreTexture: THREE.Texture | null = null;
  private readonly coreMaterial = new THREE.SpriteMaterial({
    color: '#fff3d6',
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0,
  });
  private readonly core = new THREE.Sprite(this.coreMaterial);
  private flashAt = -1e9;
  private flashPower = 0;
  /** Its core's brightness (High's bloom spreads it already: less there). */
  private coreGain = 1;
  private coreSize = 1;
  private readonly flash = new Particles(24, '#fff4d6', true, {
    opacity: 1,
    grow: 2.5,
    lift: 0,
    drag: 0,
    ramp: ['#ffffff', '#fff0b8', '#ffb35a'],
  });
  private readonly bursts: [Burst, Burst] = [
    { at: new THREE.Vector3(), t: -1e9, strength: 0, live: false },
    { at: new THREE.Vector3(), t: -1e9, strength: 0, live: false },
  ];
  private clock = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly flat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    -Math.PI / 2,
  );
  private readonly vec = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly away = new THREE.Vector3();
  /** The thrown tops (one per burst slot): a domed aluminium disc with its scored cross. */
  private readonly lidDisc = new THREE.CylinderGeometry(LID_R, LID_R * 0.97, LID_T, 28);
  private readonly lidDome = new THREE.SphereGeometry(1, 20, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  private readonly lidScore = new THREE.BoxGeometry(LID_R * 1.5, 0.0005, 0.0009);
  private readonly lidMaterial = new THREE.MeshStandardMaterial({
    color: '#c8ccd1',
    metalness: 0.85,
    roughness: 0.32,
  });
  private readonly scoreMaterial = new THREE.MeshStandardMaterial({
    color: '#4b4f55',
    metalness: 0.6,
    roughness: 0.6,
  });
  private readonly lids: [Lid, Lid] = [this.makeLid(), this.makeLid()];
  private readonly yawQuat = new THREE.Quaternion();

  constructor(
    parent: THREE.Object3D,
    /** The shared smoke pool (the fire view's), or none. */
    private readonly smoke: Particles | null = null,
    /** Whether the player asks for reduced motion (then the top is not thrown: it lies by the can). */
    private readonly reducedMotion: () => boolean = prefersReducedMotion,
  ) {
    this.group.name = 'capacitor-bursts';
    this.shreds.count = 0;
    this.shreds.frustumCulled = false;
    this.shreds.castShadow = false;
    this.shreds.receiveShadow = true;
    this.shreds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < SHREDS; i++) this.shreds.setColorAt(i, PAPER);
    this.core.visible = false;
    this.light.castShadow = false;
    this.group.add(
      this.shreds,
      this.mist.points,
      this.vapour.points,
      this.column.points,
      this.sparks.points,
      this.flash.points,
      this.core,
      ...this.lids.map((lid) => lid.mesh),
    );
    parent.add(this.group);
  }

  /** Whether anything of a burst is still moving or lying (for tests and the view). */
  get active(): boolean {
    return this.flying > 0 || this.lids.some((lid) => lid.live);
  }

  /** The thrown tops as drawn (for tests): each one's group, shown while it flies or lies. */
  get thrownTops(): readonly THREE.Object3D[] {
    return this.lids.map((lid) => lid.mesh);
  }

  private makeLid(): Lid {
    const mesh = new THREE.Group();
    mesh.name = 'capacitor-top';
    mesh.visible = false;
    const disc = new THREE.Mesh(this.lidDisc, this.lidMaterial);
    const dome = new THREE.Mesh(this.lidDome, this.lidMaterial);
    dome.scale.set(LID_R * 0.9, LID_DOME, LID_R * 0.9);
    dome.position.y = LID_T / 2;
    const a = new THREE.Mesh(this.lidScore, this.scoreMaterial);
    const b = new THREE.Mesh(this.lidScore, this.scoreMaterial);
    a.position.y = b.position.y = LID_T / 2 + LID_DOME * 0.92;
    b.rotation.y = Math.PI / 2;
    for (const m of [disc, dome, a, b]) m.castShadow = true;
    mesh.add(disc, dome, a, b);
    return {
      mesh,
      launch: {
        vx: 0,
        vy: 0,
        vz: 0,
        spin: 0,
        yawRate: 0,
        boardDy: 0,
        benchDy: 0,
        board: [0, 0, 0, 0],
        reduced: false,
      },
      path: {
        t1: 0,
        x1: 0,
        y1: 0,
        z1: 0,
        bvx: 0,
        bvy: 0,
        bvz: 0,
        t2: 0,
        x2: 0,
        y2: 0,
        z2: 0,
        rest: 0,
      },
      pose: { x: 0, y: 0, z: 0, tumble: 0, yaw: 0, fade: 1, phase: 'gone' },
      at: new THREE.Vector3(),
      axis: new THREE.Vector3(1, 0, 0),
      t: -1e9,
      live: false,
    };
  }

  /**
   * The can's scored top thrown off from the vent at `at` (world), as hard as `k`: up a few m/s,
   * a little to one side, tumbling; down on the board (top `floorY`, over `bench`) or the bench
   * under it (`under`). With reduced motion it is not thrown: it lies by the can at once.
   */
  private throwTop(
    at: THREE.Vector3,
    floorY: number,
    under: number,
    bench: readonly [number, number, number, number],
    k: number,
  ): void {
    const [a, b] = this.lids;
    const lid = a.t <= b.t ? a : b;
    const l = lid.launch;
    const dir = Math.random() * Math.PI * 2;
    const side = (0.25 + 0.45 * Math.random()) * k;
    l.vx = Math.cos(dir) * side;
    l.vz = Math.sin(dir) * side;
    l.vy = (2.4 + 1.3 * Math.random()) * k;
    l.spin = (14 + 12 * Math.random()) * (Math.random() < 0.5 ? -1 : 1);
    l.yawRate = (2 + 4 * Math.random()) * (Math.random() < 0.5 ? -1 : 1);
    // Its middle comes to rest half its thickness over what it lands on.
    l.boardDy = floorY - at.y + LID_T / 2 + 0.0002;
    l.benchDy = Math.min(floorY, under) - at.y + LID_T / 2 + 0.0002;
    l.board[0] = bench[0] - at.x;
    l.board[1] = bench[1] - at.z;
    l.board[2] = bench[2] - at.x;
    l.board[3] = bench[3] - at.z;
    l.reduced = this.reducedMotion();
    lidPath(l, lid.path);
    lid.at.copy(at);
    lid.t = this.clock;
    lid.live = true;
    // Its tumble is about a level axis square to its flight.
    lid.axis.set(-l.vz, 0, l.vx);
    if (lid.axis.lengthSq() < 1e-12) lid.axis.set(1, 0, 0);
    lid.axis.normalize();
    this.placeTop(lid);
  }

  /** A thrown top drawn where its flight has it now; gone, hidden. */
  private placeTop(lid: Lid): void {
    if (!lid.live) return;
    const p = lidPose(lid.launch, lid.path, this.clock - lid.t, lid.pose);
    if (p.phase === 'gone') {
      lid.live = false;
      lid.mesh.visible = false;
      return;
    }
    this.quat.setFromAxisAngle(lid.axis, p.tumble);
    this.yawQuat.setFromAxisAngle(this.vec.set(0, 1, 0), p.yaw);
    lid.mesh.quaternion.copy(this.quat).multiply(this.yawQuat);
    // Lying dome down, it rests on its dome's top.
    const flip = Math.max(0, -Math.cos(p.tumble)) * LID_DOME;
    lid.mesh.position.set(lid.at.x + p.x, lid.at.y + p.y + flip, lid.at.z + p.z);
    lid.mesh.scale.setScalar(Math.max(1e-3, p.fade));
    lid.mesh.visible = true;
  }

  /**
   * A capacitor bursts with its vent at `at` (world), on a bench whose top is at `floorY` over
   * `bench` (world x0, z0, x1, z1: what falls past it falls on to the room's floor, y 0);
   * `strength` (0.5…1: a 2200 µF can the most) scales what it throws; `sleeve` is its sleeve's
   * colour; `quality` the preset (how many shreds and droplets); `under` the height of the bench
   * under the board, where the can's thrown top comes down past the board's edge (the board's top
   * if not given).
   */
  start(
    at: THREE.Vector3,
    floorY: number,
    bench: readonly [number, number, number, number],
    strength: number,
    sleeve: THREE.ColorRepresentation,
    quality: GraphicsQuality,
    under: number = floorY,
  ): void {
    const k = Math.min(1, Math.max(0.5, strength));
    const [a, b] = this.bursts;
    const burst = a.t <= b.t ? a : b;
    burst.at.copy(at);
    burst.t = this.clock;
    burst.strength = k;
    burst.live = true;
    // The flash: a light that pops and a white-hot core (held three frames at 30 fps).
    this.flashAt = this.clock;
    // High lights and blooms it physically: a tenth of the light, a third of the core, reads the same.
    this.flashPower = k * (quality === 'high' ? FLASH_HIGH : 1);
    this.coreGain = quality === 'high' ? 0.35 : 1;
    this.coreSize = k;
    // The light joins the scene at the first burst and stays (no shader rebuilt at later ones);
    // Low has none (its cheap path has no point lights): its core and sparks are its flash.
    if (quality !== 'low' && !this.light.parent) this.group.add(this.light);
    if (!this.coreTexture) {
      this.coreTexture = glowTexture();
      this.coreMaterial.map = this.coreTexture;
      this.coreMaterial.needsUpdate = true;
    }
    this.light.position.copy(at).y += 0.03;
    this.core.position.copy(at).y += 0.012;
    // Burning droplets and foil specks, out in all directions, falling.
    for (let i = 0, n = Math.round(SPARKS[quality] * k); i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const tilt = Math.random() * 1.3;
      const speed = 1.5 + Math.random() * 3.5;
      this.sparks.emit(
        at.x,
        at.y,
        at.z,
        Math.cos(a) * Math.sin(tilt) * speed,
        Math.cos(tilt) * speed,
        Math.sin(a) * Math.sin(tilt) * speed,
        0.008 + Math.random() * 0.01,
        0.15 + Math.random() * 0.25,
      );
    }
    // The flash's halo as particles too.
    this.flash.emit(at.x, at.y + 0.01, at.z, 0, 0, 0, 0.09 * k, 0.07);
    this.flash.emit(at.x, at.y + 0.015, at.z, 0, 0.3, 0, 0.2 * k, 0.12);
    this.flash.emit(at.x, at.y + 0.02, at.z, 0, 0.6, 0, 0.14 * k, 0.16);
    // The electrolyte sprayed out of the torn vent: droplets in a cone up, falling back.
    const drops = Math.round(MIST[quality] * k);
    for (let i = 0; i < drops; i++) {
      const a = Math.random() * Math.PI * 2;
      const tilt = Math.pow(Math.random(), 0.7) * 0.9;
      const speed = (0.7 + Math.random() * 1.6) * k;
      this.mist.emit(
        at.x,
        at.y,
        at.z,
        Math.cos(a) * Math.sin(tilt) * speed,
        Math.cos(tilt) * speed,
        Math.sin(a) * Math.sin(tilt) * speed,
        0.003 + Math.random() * 0.005,
        0.35 + Math.random() * 0.6,
      );
    }
    // Its vapour: a dense white-grey cloud bursting out of the vent, rising and drifting for a
    // few seconds; then dark smoke of the hot paper.
    for (let i = 0, n = Math.round(VAPOUR[quality] * k); i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.15 + Math.random() * 0.9;
      this.vapour.emit(
        at.x + Math.cos(a) * 0.01,
        at.y + 0.01,
        at.z + Math.sin(a) * 0.01,
        Math.cos(a) * s,
        0.6 + Math.random() * 1.6,
        Math.sin(a) * s,
        0.05 + Math.random() * 0.09,
        3 + Math.random() * 3,
      );
    }
    if (this.smoke) {
      // A billowing column: puffs of all sizes, rising at different speeds, spreading a little.
      for (let i = 0; i < Math.round(18 * k); i++) {
        const j = (Math.random() - 0.5) * 0.04;
        const a = Math.random() * Math.PI * 2;
        const out = Math.random() * 0.25;
        this.smoke.emit(
          at.x + j,
          at.y + 0.02,
          at.z - j,
          Math.cos(a) * out,
          0.3 + Math.random() * 1.1,
          Math.sin(a) * out,
          0.05 + Math.random() * 0.09,
          4 + 3 * Math.random(),
        );
      }
    }
    // The shreds.
    const count = Math.round(PER_BURST[quality] * k);
    const sleeveColor = this.color.set(sleeve).clone();
    this.bench[0] = bench[0];
    this.bench[1] = bench[1];
    this.bench[2] = bench[2];
    this.bench[3] = bench[3];
    this.benchY = floorY;
    for (let n = 0; n < count; n++) this.throwShred(at, k, sleeveColor);
    this.throwTop(at, floorY, under, bench, k);
    if (this.shreds.instanceColor) this.shreds.instanceColor.needsUpdate = true;
  }

  /** The flash a frame on: its light held, then dying away; its core swelling and fading. */
  private flashStep(): void {
    const s = this.clock - this.flashAt;
    const lit = s < 0 ? 0 : s < FLASH_HOLD_S ? 1 : Math.exp(-(s - FLASH_HOLD_S) / FLASH_TAU_S);
    this.light.intensity = lit > 0.01 ? FLASH_CANDELA * this.flashPower * lit : 0;
    const coreOn = s >= 0 && s < CORE_S;
    this.core.visible = coreOn;
    if (coreOn) {
      const u = s / CORE_S;
      this.coreMaterial.opacity = this.coreGain * (u < 0.45 ? 1 : 1 - (u - 0.45) / 0.55);
      this.core.scale.setScalar((0.07 + 0.16 * Math.sqrt(u)) * this.coreSize);
    }
  }

  /**
   * The hot remains of a burst smouldering at `at` (world) for `dt` s: a thin grey column, as
   * thick as `k` (0…1, fading as they cool).
   */
  smolder(at: THREE.Vector3, dt: number, k: number): void {
    const rate = 26 * k;
    let n = Math.floor(rate * dt);
    if (Math.random() < rate * dt - n) n++;
    for (let i = 0; i < n; i++) {
      const j = (Math.random() - 0.5) * 0.012;
      this.column.emit(
        at.x + j,
        at.y,
        at.z - j,
        (Math.random() - 0.5) * 0.08,
        0.2 + Math.random() * 0.2,
        (Math.random() - 0.5) * 0.08,
        0.04 + Math.random() * 0.04,
        5 + Math.random() * 3,
      );
    }
  }

  /**
   * A vent hissing open at `at` (world) for `dt` s: electrolyte vapour jetting up out of the slit,
   * more as the pressure (`bulge`, 0…1) builds.
   */
  hiss(at: THREE.Vector3, dt: number, bulge: number): void {
    const rate = 14 + 26 * bulge;
    let n = Math.floor(rate * dt);
    if (Math.random() < rate * dt - n) n++;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.05 + Math.random() * 0.2;
      this.vapour.emit(
        at.x,
        at.y,
        at.z,
        Math.cos(a) * s,
        0.7 + Math.random() * 0.8,
        Math.sin(a) * s,
        0.012 + Math.random() * 0.012,
        0.9 + Math.random() * 0.9,
      );
    }
  }

  private throwShred(at: THREE.Vector3, k: number, sleeve: THREE.Color): void {
    const i = this.next;
    this.next = (this.next + 1) % SHREDS;
    if (read(this.state, i) < 0) this.flying++;
    const r = Math.random();
    // A third foil, half paper (some soaked dark), the rest strips of the sleeve.
    const kind = r < 0.33 ? 'foil' : r < 0.85 ? 'paper' : 'sleeve';
    this.shreds.setColorAt(
      i,
      kind === 'foil' ? FOIL : kind === 'sleeve' ? sleeve : Math.random() < 0.4 ? WET_PAPER : PAPER,
    );
    const a = Math.random() * Math.PI * 2;
    const tilt = Math.pow(Math.random(), 0.8) * 1.0;
    const speed = (2 + Math.random() * 3.5) * k * (kind === 'sleeve' ? 0.6 : 1);
    this.pos.set([at.x, at.y, at.z], i * 3);
    this.vel.set(
      [
        Math.cos(a) * Math.sin(tilt) * speed,
        Math.cos(tilt) * speed,
        Math.sin(a) * Math.sin(tilt) * speed,
      ],
      i * 3,
    );
    this.vec.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    this.axis.set([this.vec.x, this.vec.y, this.vec.z], i * 3);
    this.angle[i] = Math.random() * Math.PI * 2;
    this.spin[i] = (6 + Math.random() * 18) * (Math.random() < 0.5 ? -1 : 1);
    this.age[i] = 0;
    // Paper flutters (much drag), foil less, the thicker sleeve the least.
    this.drag[i] = kind === 'paper' ? 2.6 : kind === 'foil' ? 1.6 : 0.9;
    const w = kind === 'sleeve' ? 0.006 + Math.random() * 0.005 : 0.006 + Math.random() * 0.009;
    const h = kind === 'sleeve' ? 0.018 + Math.random() * 0.018 : 0.012 + Math.random() * 0.026;
    this.size[i * 2] = w;
    this.size[i * 2 + 1] = h;
    this.floor[i] = 0.0004 + Math.random() * 0.0006; // over whatever it lands on
    this.state[i] = 0;
  }

  /** The bursts a step `dt` s on; the particle pools sized for a view `heightPx` tall at `fovDeg`. */
  update(dt: number, heightPx: number, fovDeg: number): void {
    this.clock += dt;
    for (const pool of [this.mist, this.vapour, this.column, this.sparks, this.flash]) {
      pool.setView(heightPx, fovDeg);
      pool.update(dt);
    }
    this.flashStep();
    for (const lid of this.lids) this.placeTop(lid);
    if (this.flying === 0) {
      this.shreds.count = 0;
      return;
    }
    let top = 0;
    const { pos, vel } = this;
    for (let i = 0; i < SHREDS; i++) {
      const s = read(this.state, i);
      if (s < 0) continue;
      top = i + 1;
      const age = read(this.age, i) + dt;
      this.age[i] = age;
      const o = i * 3;
      if (s === 0) {
        // Flying: gravity, air drag, a flutter across; bounced once off the bench, then lying.
        const d = Math.exp(-read(this.drag, i) * dt);
        let vx = read(vel, o) * d + Math.sin(age * 23 + i) * 0.6 * dt;
        let vy = read(vel, o + 1) * d - GRAVITY * dt;
        let vz = read(vel, o + 2) * d + Math.cos(age * 19 + i) * 0.6 * dt;
        const x = read(pos, o) + vx * dt;
        let y = read(pos, o + 1) + vy * dt;
        const z = read(pos, o + 2) + vz * dt;
        this.angle[i] = read(this.angle, i) + read(this.spin, i) * dt;
        // On the bench while over it, else on the room's floor.
        const [bx0, bz0, bx1, bz1] = this.bench;
        const over = x >= bx0 && x <= bx1 && z >= bz0 && z <= bz1;
        const floor = read(this.floor, i) + (over ? this.benchY : 0);
        if (y <= floor && vy < 0) {
          y = floor;
          if (vy < -1.2) {
            vy = -vy * 0.22;
            vx *= 0.45;
            vz *= 0.45;
            this.spin[i] = read(this.spin, i) * 0.4;
          } else {
            this.state[i] = 1;
            this.age[i] = 0;
          }
        }
        vel[o] = vx;
        vel[o + 1] = vy;
        vel[o + 2] = vz;
        pos[o] = x;
        pos[o + 1] = y;
        pos[o + 2] = z;
      } else if (age > LIE_S + FADE_S) {
        this.state[i] = -1;
        this.flying--;
      }
    }
    for (let i = 0; i < top; i++) this.place(i);
    this.shreds.count = top;
    this.shreds.instanceMatrix.needsUpdate = true;
    for (const b of this.bursts) if (b.live && this.clock - b.t > FLINCH_S) b.live = false;
  }

  /** Shred `i`'s matrix: tumbling in the air, flat on the bench, shrunk away at its end. */
  private place(i: number): void {
    const s = read(this.state, i);
    const o = i * 3;
    if (s < 0) {
      this.matrix.makeScale(0, 0, 0);
      this.shreds.setMatrixAt(i, this.matrix);
      return;
    }
    const fade =
      s === 1 ? Math.min(1, Math.max(0, (LIE_S + FADE_S - read(this.age, i)) / FADE_S)) : 1;
    if (s === 1) {
      // Lying: flat, turned about the vertical by where its spin left it.
      this.quat.setFromAxisAngle(this.vec.set(0, 1, 0), read(this.angle, i)).multiply(this.flat);
    } else {
      this.vec.set(read(this.axis, o), read(this.axis, o + 1), read(this.axis, o + 2));
      this.quat.setFromAxisAngle(this.vec, read(this.angle, i));
    }
    this.scale.set(read(this.size, i * 2) * fade, read(this.size, i * 2 + 1) * fade, 1);
    this.vec.set(read(this.pos, o), read(this.pos, o + 1), read(this.pos, o + 2));
    this.matrix.compose(this.vec, this.quat, this.scale);
    this.shreds.setMatrixAt(i, this.matrix);
  }

  /**
   * The player's flinch at the latest burst (`hurt.ts`: stronger the nearer, nothing past a few
   * metres): the eye thrown back from it and the head jerked up, quick and settling, × `motion`
   * (the view bob's level). Applied after the camera is placed.
   */
  flinch(camera: THREE.Camera, motion: number): void {
    if (motion <= 0) return;
    for (const b of this.bursts) {
      if (!b.live) continue;
      const s = this.clock - b.t;
      this.away.copy(camera.position).sub(b.at);
      const d = this.away.length();
      const k = blastFlinch(d) * b.strength * motion;
      if (k <= 0) continue;
      const jolt = blastJolt(s) * k;
      this.away.y = 0;
      if (this.away.lengthSq() > 1e-8) this.away.normalize();
      camera.position.addScaledVector(this.away, jolt * 0.05);
      camera.rotation.x += jolt * 0.035;
      camera.rotation.z += jolt * 0.02 * Math.sin(s * 61);
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.shreds.dispose();
    this.mist.dispose();
    this.vapour.dispose();
    this.column.dispose();
    this.sparks.dispose();
    this.flash.dispose();
    this.light.dispose();
    this.coreMaterial.dispose();
    this.coreTexture?.dispose();
    this.lidDisc.dispose();
    this.lidDome.dispose();
    this.lidScore.dispose();
    this.lidMaterial.dispose();
    this.scoreMaterial.dispose();
  }
}

/** A soft round glow, white-hot at its middle (made once; none without a page: a test). */
function glowTexture(): THREE.Texture {
  if (typeof document === 'undefined') return new THREE.Texture();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d');
  if (c) {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(255,246,220,0.95)');
    g.addColorStop(0.5, 'rgba(255,190,110,0.4)');
    g.addColorStop(1, 'rgba(255,140,60,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

/** A soft dark stain, densest at its middle and ragged at its edge: soot round a burst part. */
export function sootTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  if (c) {
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(10,8,6,0.97)');
    g.addColorStop(0.3, 'rgba(18,14,10,0.85)');
    g.addColorStop(0.6, 'rgba(34,27,20,0.45)');
    g.addColorStop(0.85, 'rgba(40,32,24,0.12)');
    g.addColorStop(1, 'rgba(40,32,24,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    // Splashes thrown out along the bench: darker flecks, the same each time.
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 70; n++) {
      const a = rand() * Math.PI * 2;
      const r = 14 + rand() * 46;
      c.fillStyle = `rgba(20,16,12,${0.25 + rand() * 0.45})`;
      c.beginPath();
      c.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 0.6 + rand() * 2.4, 0, Math.PI * 2);
      c.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
