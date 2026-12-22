import * as THREE from 'three';
import characters from '../../content/characters.json';
import { type CharacterDefinition, CharacterDefinitionSchema } from '../../gameplay/character';
import { Actor } from '../render/body/actor';
import { type BoneName, setOutlineWidth } from '../render/body/BodyModel';
import { Director, type Playing } from './director';
import { footAt, smooth, type Steps } from './keys';
import { jointCaps } from './caps';
import { type Build, type Capsule, Solids } from './contact';
import { dressUp, type Neon } from './look';
import { type KhoaAction, KHOA_CLIPS, type MinhAction, MINH_CLIPS, type Pose } from './poses';
import { blackCard, type Cube, fptMark, paperDart, type Prop, rubikCube } from './props';
import { type Intent, LIMB_NAMES, type LimbName, makeIntent, Rig } from './rig';
import { STUNT } from './prologue/plan';
import { HANG, HANG_OUT, SKID_S, type StuntFrame } from './prologue/stunt';
import { LEDGE } from './rooftop';
import { wander } from './spring';

/*
 * Minh and Khoa on the roof (Phase W; Minh in Linh's place since Phú 2026-11-30): the game's two,
 * raised for the wallpaper — rim light, hair and clothes in the wind (`look.ts`), each body twice
 * (day clothes; glowing night ones, swapped by a scan of light), moved by `rig.ts`: springs on
 * every joint, limbs solved to what they touch.
 *
 * What they do is written here as intents, every frame:
 * - Minh sits on the ledge, legs over the drop swinging unevenly, palms flat on the ledge beside
 *   him; he leans back, leans on his knees, solves his Rubik's cube, folds a paper dart and throws
 *   it out over the city, stretches, hugs a knee (night), turns to talk to Khoa.
 * - Khoa stands, his feet planted, his weight shifting, hands in his pockets; he flips his black
 *   card (its hologram by night), kicks a pebble, glances at the lab, rolls his neck.
 * - The blast turns them both to the lab.
 * They never hold each other (Phú 2026-11-30: no lying on a lap, no hugs). Every contact is solved
 * on the real skeletons (`ik.ts`): feet on the roof or the ledge, palms on the ledge or a knee.
 */

export interface CastFrame {
  /** Where the lab is (world): what they look at. */
  readonly lab: THREE.Vector3;
  /** 0 day … 1 night: what they choose to do, the props' glow, the rim's colour. */
  readonly night: number;
  /** 0 day clothes … 1 night clothes; between, the scan has reached that far up. */
  readonly outfit: number;
  /** Towards the light (world). */
  readonly sun: THREE.Vector3;
  /** The wind (world). */
  readonly wind: THREE.Vector3;
  readonly camera: THREE.Camera;
  /** How big one pixel of the picture is a metre from the eye (m): the ink drawn to a width on it. */
  readonly inkPx: number;
  /** The opening's stunt (prologue/): Khoa's part of it, or none. */
  readonly stunt: StuntFrame | null;
  /** What Minh watches instead of his own choice (the opening's rocket, Khoa landing), or none. */
  readonly attention: THREE.Vector3 | null;
}

export interface Cast {
  readonly group: THREE.Group;
  update(dt: number, time: number, frame: CastFrame): void;
  /** The blast: both turn to it. */
  startle(time: number): void;
  /** Both put where the scene has them at once at the next update (a scene jumped to). */
  snap(): void;
  /** What the tests measure: the bodies showing, what plays, Minh's cube and thrown dart. */
  readonly probe: {
    readonly minh: () => Actor;
    readonly khoa: () => Actor;
    readonly scene: () => { chat: number; acts: string };
    /** The bodies as solids (0 Minh's, 1 Khoa's). */
    readonly solids: () => readonly (readonly Capsule[])[];
    readonly cube: () => Cube;
    /** The dart in flight (hidden when none flies). */
    readonly flier: () => THREE.Object3D;
  };
  dispose(): void;
}

/** Where Minh sits and Khoa stands (the roof's frame). */
const MINH_AT = { x: 0.35, z: -0.12 } as const;
const KHOA_STAND = { x: 1.05, z: 0.5, heading: 0.32 } as const;
/** The scan's travel (world y): from below Minh's hanging feet to over Khoa's head. */
const SCAN = { from: -0.65, to: 2.0 } as const;
/** The ledge's top, its middle (z) and how high a palm's wrist rides over a surface. */
const TOP = LEDGE.top;
const LEDGE_MID = (LEDGE.outer + LEDGE.inner) / 2;
const WRIST = 0.03;

const MINH_DAY: readonly MinhAction[] = ['lean', 'rubik', 'forward', 'chat', 'plane', 'stretch'];
const MINH_NIGHT: readonly MinhAction[] = ['knee', 'rubik', 'chat', 'plane', 'lean'];
/** His while Khoa is not there to talk to (the opening: Khoa is in the rocket). */
const MINH_ALONE: readonly MinhAction[] = MINH_DAY.filter((a) => a !== 'chat');
const KHOA_DAY: readonly KhoaAction[] = ['card', 'kick', 'glance', 'neck'];
const KHOA_NIGHT: readonly KhoaAction[] = ['holo', 'kick', 'glance', 'neck'];

function definition(id: string): CharacterDefinition {
  const raw = (characters as unknown[]).find((c) => (c as { id?: string }).id === id);
  if (!raw) throw new Error(`no character ${id}`);
  return CharacterDefinitionSchema.parse(raw);
}

/**
 * Minh as the wallpaper dresses him (Phú 2026-11-30): in an FPT school's uniform — an orange polo
 * with short sleeves, tucked into beige trousers, the school's small mark on his left chest
 * (`fptMark`), no gloves. The game's Minh is unchanged.
 */
function wallpaperMinh(c: CharacterDefinition): CharacterDefinition {
  return {
    ...c,
    appearance: {
      ...c.appearance,
      clothes: {
        ...c.appearance.clothes,
        top: '#f07f2a',
        accent: '#f07f2a',
        bottom: '#cdbb94',
        neck: 'collar',
        sleeves: 'short',
        legs: 'trousers',
        logo: false,
        gloves: 'none',
      },
    },
  };
}

/** Where the mark sits on the shirt (m, the body's own frame: x its right, y up from the soles). */
const MARK = { x: -0.075, rise: 0.745, w: 0.03, h: 0.0105 } as const;

/**
 * The school's mark (`props.fptMark`), very small, laid on the shirt over the left chest: the
 * shirt's front found on the body as made (unmoved), the mark carried by the chest's bone.
 */
function wearMark(actor: Actor, map: THREE.Texture): () => void {
  const material = new THREE.MeshLambertMaterial({ map, transparent: true });
  const geometry = new THREE.PlaneGeometry(MARK.w, MARK.h);
  const mesh = new THREE.Mesh(geometry, material);
  // The shirt's front there: its foremost point near the mark's place (the front is −z).
  const y = MARK.rise * actor.character.appearance.heightM;
  let front = Infinity;
  let on: THREE.Object3D = actor.group;
  for (const m of actor.model.meshes) {
    if (m.userData.surface !== 'top') continue;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i) - MARK.x) < 0.012 && Math.abs(p.getY(i) - y) < 0.012) {
        if (p.getZ(i) < front) on = m;
        front = Math.min(front, p.getZ(i));
      }
    }
  }
  if (!Number.isFinite(front)) front = -0.12;
  // Facing forward, a few millimetres proud of the cloth (it moves in the wind a little).
  actor.group.updateMatrixWorld(true);
  const place = new THREE.Vector3(MARK.x, y, front - 0.003).applyMatrix4(on.matrixWorld);
  const chest = actor.model.bones.chest;
  mesh.matrix
    .compose(
      place,
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
      new THREE.Vector3(1, 1, 1),
    )
    .premultiply(chest.matrixWorld.clone().invert())
    .decompose(mesh.position, mesh.quaternion, mesh.scale);
  chest.add(mesh);
  return () => {
    geometry.dispose();
    material.dispose();
  };
}

/** Their night clothes: black, trimmed in neon (the trims glow). */
function nightOf(
  c: CharacterDefinition,
  clothes: Partial<CharacterDefinition['appearance']['clothes']>,
): CharacterDefinition {
  return {
    ...c,
    appearance: { ...c.appearance, clothes: { ...c.appearance.clothes, ...clothes } },
  };
}

/** Their thicknesses as solids (m; `contact.ts`), from their bodies: Minh slighter, Khoa broader. */
const MINH_BUILD: Build = {
  // (Minh in his polo: a little narrower than Khoa in his jacket, 1.66 m to his 1.75.)
  trunk: 0.14,
  apart: 0.05,
  head: 0.1,
  upperArm: 0.045,
  foreArm: 0.038,
  thigh: 0.07,
  shin: 0.05,
};
const KHOA_BUILD: Build = {
  // (Measured in his jacket: 0.15 m behind the chest bone's axis, 0.17 before it, ~0.19 out.)
  trunk: 0.15,
  apart: 0.045,
  head: 0.105,
  upperArm: 0.048,
  foreArm: 0.04,
  thigh: 0.072,
  shin: 0.052,
};

/** The ink line's width on the picture (px; Phú's reference: bold, as drawn). */
const INK_PX = 2.6;

/** The surfaces that glow on the night clothes. */
const NEON = new Set(['outerTrim', 'accent']);

/** One of the two: both bodies, their rig, look, props and scan ring. */
class Person<A extends string> {
  readonly day: Actor;
  readonly night: Actor;
  readonly rig: Rig;
  readonly looks: ReturnType<typeof dressUp>[];
  /** What each body holds in its right hand (none: Minh's cube and paper are the cast's). */
  readonly props: Prop[];
  readonly ring: THREE.Mesh;
  readonly caps: THREE.SkinnedMesh[];
  readonly intent: Intent = makeIntent();
  /** Body measures from the bind pose (m). */
  readonly hipY: number;
  readonly hipX: number;
  readonly ankleY: number;

  constructor(
    /** The two bodies, in day and night clothes (each built in a step of its own: `castSteps`). */
    [day, night]: [Actor, Actor],
    makeProp: (() => Prop) | null,
    readonly director: Director<A>,
    ringMaterial: THREE.Material,
    neon: Neon,
  ) {
    this.day = day;
    this.night = night;
    // Elbows and knees kept whole when bent far (caps.ts), made while the bodies are unmoved.
    this.caps = [...jointCaps(this.day), ...jointCaps(this.night)];
    this.looks = [dressUp(this.day), dressUp(this.night, neon)];
    for (const actor of [this.day, this.night]) {
      actor.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
    }
    for (const mesh of this.night.model.meshes) {
      if (!NEON.has(mesh.userData.surface as string)) continue;
      const m = mesh.material as THREE.MeshToonMaterial;
      m.emissive.copy(m.color);
      // The trims burn; the small accents (earrings, laces) glow less, or an earring reads as an eye.
      m.emissiveIntensity = mesh.userData.surface === 'accent' ? 0.9 : 2.6;
    }
    this.props = makeProp ? [makeProp(), makeProp()] : [];
    for (const [i, p] of this.props.entries()) {
      (i === 0 ? this.day : this.night).model.bones.handR.add(p.group);
    }
    this.rig = new Rig(this.day, this.night);
    for (const p of this.props) this.rig.held.add(p.group);
    this.ring = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 0.03, 48, 1, true),
      ringMaterial,
    );
    this.ring.visible = false;
    const b = this.day.model.bones;
    const v = new THREE.Vector3();
    this.hipY = b.thighL.getWorldPosition(v).y;
    this.hipX = Math.abs(b.thighR.getWorldPosition(v).x);
    this.ankleY = b.footL.getWorldPosition(v).y;
  }

  /** Every material of both bodies clipped by its own plane (the scan). */
  clipBy(dayPlane: THREE.Plane, nightPlane: THREE.Plane): void {
    for (const [actor, plane] of [
      [this.day, dayPlane],
      [this.night, nightPlane],
    ] as const) {
      actor.group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          (m as THREE.Material).clippingPlanes = [plane];
        }
      });
    }
  }

  /** The body showing (its bones are this frame's). */
  get body(): Actor {
    return this.day.group.visible ? this.day : this.night;
  }

  /** Where a bone of the showing body is (world, into `out`). */
  bone(name: BoneName, out: THREE.Vector3): THREE.Vector3 {
    return this.body.model.bones[name].getWorldPosition(out);
  }

  dispose(): void {
    this.day.dispose();
    this.night.dispose();
    for (const p of this.props) p.dispose();
    this.ring.geometry.dispose();
    for (const g of new Set(this.caps.map((c) => c.geometry))) g.dispose();
  }
}

/** Sets a joint's angles in a pose (its array reused). */
function put(pose: Pose, bone: BoneName, x: number, y: number, z: number): void {
  const v = pose[bone];
  if (v) {
    v[0] = x;
    v[1] = y;
    v[2] = z;
    v[3] = 1;
  } else pose[bone] = [x, y, z, 1];
}

/** Lays an action's pose over the rest: each joint it sets weighed in by `w`. */
function lay(pose: Pose, bone: BoneName, x: number, y: number, z: number, w: number): void {
  const v = pose[bone];
  if (!v || v[3] !== 1) {
    put(pose, bone, x * w, y * w, z * w);
    return;
  }
  v[0] += (x - v[0]) * w;
  v[1] += (y - v[1]) * w;
  v[2] += (z - v[2]) * w;
}

/** Turns (x, z) by a heading (rad: 0 faces −z, + to the left), as a body's frame turns. */
function turn(x: number, z: number, heading: number, out: THREE.Vector3): THREE.Vector3 {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  return out.set(x * c + z * s, 0, -x * s + z * c);
}

/** A reach's hand flat, palm down on a surface, its fingers along `fingers` (world, level). */
function palmDown(intent: Intent, name: 'handL' | 'handR', fingers: THREE.Vector3): void {
  const r = intent.reaches[name];
  r.along?.copy(fingers);
  // The right palm faces the hand's −x, the left its +x (the body's bind pose): x up or down.
  r.xAxis?.set(0, name === 'handR' ? 1 : -1, 0);
  intent.turned[name] = true;
  // Flat on it: the fingers all but straight (curled, the index read as pointing), as much as
  // the hand is on it.
  const shape = intent.hands[name === 'handR' ? 'R' : 'L'];
  shape.curl += (0.1 - shape.curl) * r.weight;
  shape.thumb += (0.12 - shape.thumb) * r.weight;
}

/** A reach's foot flat on the ground, its toes along `toes` (world, level). */
function footFlat(intent: Intent, name: 'footL' | 'footR', toes: THREE.Vector3): void {
  const r = intent.reaches[name];
  r.along?.set(0, -1, 0);
  // The foot's +x is the body's right: square to the toes, level.
  r.xAxis?.set(-toes.z, 0, toes.x);
  intent.turned[name] = true;
}

/** `act`: one of Minh's actions started at a time anyway (s; stills of it), if it is one of his. */
export interface CastDebug {
  readonly act?: { readonly name: string; readonly at: number };
}

/** What is drawn on a canvas for the two (tests give plain ones, or none: no canvas there). */
export interface Props {
  readonly card: () => Prop;
  /** The school's mark on Minh's shirt, or none. */
  readonly mark: () => THREE.Texture | null;
}

export function cast(
  debug: CastDebug = {},
  props: Props = { card: blackCard, mark: fptMark },
): Cast {
  const steps = castSteps(debug, props);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/**
 * The same, built a step at a time, `step` awaited between (the game's menu: a frame given back each
 * time; each body is a tenth of a second or more of work, and all four at once froze the menu).
 */
export async function castAsync(
  debug: CastDebug,
  props: Props,
  step: () => Promise<void>,
): Promise<Cast> {
  const steps = castSteps(debug, props);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
    await step();
  }
}

/** The two and their scenes, made in steps (a `yield` between): `cast` and `castAsync` run it. */
function* castSteps(debug: CastDebug, props: Props): Generator<void, Cast> {
  const scene = { chat: 0, acts: '' };
  let forced = false;
  const group = new THREE.Group();
  group.name = 'wallpaper-cast';
  const shadows: THREE.Material[] = [];
  const shadow = () => {
    const m = new THREE.MeshBasicMaterial({ colorWrite: false });
    shadows.push(m);
    return m;
  };
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: '#7ff6ff',
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const minhDef = wallpaperMinh(definition('intern-minh'));
  const khoaDef = definition('researcher-male');
  const minhDay = new Actor(minhDef, shadow(), 5);
  yield;
  const minhNight = new Actor(
    nightOf(minhDef, {
      top: '#0d0e12',
      bottom: '#121318',
      shoes: '#111216',
      accent: '#19e6ff',
      // A zip jacket over it by night: the neon is drawn on jackets (look.ts).
      jacket: 'zip',
      jacketColour: '#15161d',
      jacketTrim: '#ff8a24',
    }),
    shadow(),
    5,
  );
  yield;
  // (His neon in his shirt's orange, a stripe down each sleeve.)
  const minh = new Person<MinhAction>(
    [minhDay, minhNight],
    null,
    new Director(MINH_CLIPS, 11, [7, 16], 4),
    ringMaterial,
    { color: '#ff8a24', sleeves: true },
  );
  const markMap = props.mark();
  const unwearMark = markMap ? wearMark(minhDay, markMap) : null;
  // His cube, the sheet he folds, and the dart once thrown (the world's, not a hand's: placed
  // by the hands' and the chest's bones each frame).
  const cube = rubikCube();
  const paper = paperDart();
  const flier = paperDart();
  flier.fold(1);
  cube.group.visible = paper.group.visible = flier.group.visible = false;
  group.add(cube.group, paper.group, flier.group);
  yield;
  const khoaDay = new Actor(khoaDef, shadow(), 6);
  yield;
  const khoaNight = new Actor(
    nightOf(khoaDef, {
      top: '#16181d',
      bottom: '#14161b',
      shoes: '#101114',
      accent: '#ff3b8b',
      jacketColour: '#0f1116',
      jacketTrim: '#19f0ff',
    }),
    shadow(),
    6,
  );
  yield;
  const khoa = new Person<KhoaAction>(
    [khoaDay, khoaNight],
    props.card,
    new Director(KHOA_CLIPS, 23, [6, 14], 7),
    ringMaterial,
    { color: '#19f0ff', sleeves: false },
  );
  // Their bodies as solids, each keeping its reaching limbs out of its own and the other's.
  const minhSolids = new Solids(MINH_BUILD);
  const khoaSolids = new Solids(KHOA_BUILD);
  minh.rig.solids = { own: minhSolids, other: khoaSolids };
  khoa.rig.solids = { own: khoaSolids, other: minhSolids };
  const pressing = [minhSolids.capsules, khoaSolids.capsules] as const;
  const dayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 100);
  const nightPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), -100);
  for (const p of [minh, khoa]) {
    p.clipBy(dayPlane, nightPlane);
    group.add(p.day.group, p.night.group, p.ring);
  }
  khoa.ring.scale.setScalar(0.85);
  const minhSeatY = TOP - minh.hipY + 0.085;

  // Khoa's pebble: where it rests by his right foot, and how it moves once kicked.
  const pebble = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.035, 1),
    new THREE.MeshStandardMaterial({ color: '#4f4a44', roughness: 0.95, flatShading: true }),
  );
  pebble.scale.set(1.2, 0.75, 1);
  pebble.castShadow = true;
  group.add(pebble);
  const home = new THREE.Vector3(KHOA_STAND.x + 0.1, 0.026, KHOA_STAND.z - 0.32);
  pebble.position.copy(home);
  const pebbleV = new THREE.Vector2();
  let restSince = 0;
  let kicked = false;

  // Scratch (nothing allocated per frame).
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const v3 = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const foot = { x: 0, y: 0, z: 0 };
  const sunView = new THREE.Vector3();
  const windLocal = new THREE.Vector3();
  const dayRim = new THREE.Color('#ffd7a3');
  const nightRim = new THREE.Color('#78d8ff');
  const UP = new THREE.Vector3(0, 1, 0);
  const lookAt = { minh: new THREE.Vector3(), khoa: new THREE.Vector3() };
  const sideOf = new THREE.Vector3();
  const frontOf = new THREE.Vector3();
  const over = new THREE.Vector3();

  // Where Khoa stands, each foot (the roof's frame); his ankles' height.
  const standFeet = (side: -1 | 1): [number, number, number] => {
    turn(side * khoa.hipX, 0, KHOA_STAND.heading, v1);
    return [KHOA_STAND.x + v1.x, khoa.ankleY, KHOA_STAND.z + v1.z];
  };
  const A = khoa.ankleY;

  // ── Poses (joint angles; arms and legs that touch something are solved after) ────────────
  /** Minh sat on the ledge: his thighs along it, his legs over the drop swinging by `swing`. */
  function minhSitPose(pose: Pose, t: number, swing: number): void {
    const breath = Math.sin(t * 1.6) * 0.012;
    // The legs swing out of step and unevenly, as idle legs do.
    const a = swing * (0.6 + 0.4 * wander(t * 0.5, 1));
    // Now and then his ankles cross, the left over the right, and the two swing together.
    const cross = smooth((wander(t * 0.07, 9) - 0.15) / 0.3);
    const r = Math.sin(t * 1.15 + 2.2 + wander(t * 0.3, 5) * 0.8);
    const l = Math.sin(t * 1.15 + wander(t * 0.3, 2) * 0.8) * (1 - cross) + r * cross;
    put(pose, 'hips', 0, 0, 0);
    // Thighs level along the ledge (sloping, their undersides sank into its edge).
    put(pose, 'thighL', 1.5, 0, -0.1 + 0.15 * cross);
    put(pose, 'thighR', 1.53, 0, 0.07 - 0.03 * cross);
    put(pose, 'shinL', Math.max(-1.42, -1.3 + 0.26 * a * l), 0, 0);
    put(pose, 'shinR', Math.max(-1.48, -1.26 + 0.26 * a * r), 0, 0);
    put(pose, 'footL', 0.35 + 0.12 * a * l, 0, 0.05 - 0.2 * cross);
    put(pose, 'footR', 0.38 + 0.12 * a * r, 0, -0.05);
    // Sat tall and easy: the small of his back arched a little, his chest up, his head tipped.
    put(pose, 'spine', -0.11 + breath + 0.02 * wander(t, 3), 0.03 * wander(t * 0.7, 4), 0);
    put(pose, 'chest', 0.09 + breath, 0, 0);
    put(pose, 'neck', 0.04, 0, 0);
    put(pose, 'head', 0.05, 0, -0.08 + 0.04 * wander(t * 0.35, 6));
    put(pose, 'upperArmL', -0.42, 0, -0.26);
    put(pose, 'upperArmR', -0.42, 0, 0.26);
    put(pose, 'foreArmL', 0.12, 0, 0);
    put(pose, 'foreArmR', 0.12, 0, 0);
    put(pose, 'handL', 0, 0, 0);
    put(pose, 'handR', 0, 0, 0);
  }

  /** Khoa standing: his weight on one leg then the other, breathing; legs follow their planted feet. */
  function khoaStandPose(pose: Pose, t: number): void {
    const breath = Math.sin(t * 1.4 + 1) * 0.01;
    put(pose, 'hips', 0, 0.02 * wander(t * 0.4, 7), 0.035 * wander(t * 0.25, 8));
    put(pose, 'spine', 0.02 + breath, 0.03 * wander(t * 0.5, 9), -0.02);
    put(pose, 'chest', breath, 0, 0);
    put(pose, 'neck', 0, 0, 0);
    put(pose, 'head', -0.03, 0, 0);
    put(pose, 'upperArmL', -0.15, 0, -0.15);
    put(pose, 'upperArmR', -0.15, 0, 0.15);
    put(pose, 'foreArmL', 0.4, 0, 0);
    put(pose, 'foreArmR', 0.4, 0, 0);
    put(pose, 'handL', 0, 0, 0);
    put(pose, 'handR', 0, 0, 0);
    for (const b of ['thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'] as const)
      put(pose, b, 0, 0, 0);
  }

  // ── Reaches (hands and feet on things) ───────────────────────────────────────────────────
  function reachTo(
    intent: Intent,
    name: LimbName,
    x: number,
    y: number,
    z: number,
    px: number,
    py: number,
    pz: number,
    w: number,
  ): void {
    const r = intent.reaches[name];
    r.target.set(x, y, z);
    r.pole.set(px, py, pz);
    r.weight = w;
    intent.turned[name] = false;
  }

  /**
   * `reachTo` laid over what the limb already reaches for (his palms on the ledge): carried by
   * `w` of the way from there and held all along. (Weighed in from nothing, a hand on its way
   * fell back towards its hanging pose and went through his thigh, his body or the ledge.)
   */
  function reachOver(
    intent: Intent,
    name: LimbName,
    x: number,
    y: number,
    z: number,
    px: number,
    py: number,
    pz: number,
    w: number,
  ): void {
    const r = intent.reaches[name];
    if (r.weight <= 0) {
      reachTo(intent, name, x, y, z, px, py, pz, w);
      return;
    }
    // On its way it arcs up, over what lies between.
    r.target.lerp(over.set(x, y, z), w).y += 0.1 * Math.sin(Math.PI * Math.min(1, w));
    r.pole.lerp(over.set(px, py, pz), w);
    r.weight = Math.max(r.weight, w);
    if (w >= 0.5) intent.turned[name] = false;
  }

  /** Both of Minh's palms flat on the ledge beside his hips, fingers forward and out. */
  function minhHandsOnLedge(intent: Intent, w: number, back: number): void {
    const x = MINH_AT.x;
    reachTo(intent, 'handL', x - 0.25, TOP + WRIST, -0.03 + back, x - 0.6, 1.0, 0.45, w);
    palmDown(intent, 'handL', fwd.set(-0.35, 0, -1).normalize());
    reachTo(intent, 'handR', x + 0.25, TOP + WRIST, -0.03 + back, x + 0.6, 1.0, 0.45, w);
    palmDown(intent, 'handR', fwd.set(0.35, 0, -1).normalize());
  }

  // ── Minh's cube and paper dart (Phú 2026-11-30) ──────────────────────────────────────────
  /** The rubik clip's moments (its progress): the cube out, solved from … to, put away. */
  const RUBIK = { shown: 0.07, from: 0.15, to: 0.84, away: 0.93 } as const;
  /**
   * The plane clip's moments: the sheet out, folded from … to, held up and aimed, drawn back
   * beside his head, thrown (let go at `release`).
   */
  const PLANE = { shown: 0.05, from: 0.1, to: 0.58, aim: 0.6, back: 0.67, throw: 0.74 } as const;
  const RELEASE = 0.765;
  /** How long a thrown dart flies before it is out of sight (s). */
  const FLIGHT_S = 12;
  /** Before his chest, in his own turn (x his right, z ahead), where the cube and the sheet are held. */
  const CUBE_AT = { x: 0, y: 0.04, z: -0.3 } as const;
  const SHEET_AT = { x: 0, y: -0.1, z: -0.36 } as const;
  /** The dart thrown: when, from where, which way (−1 none flying). */
  const thrown = { at: -1, from: new THREE.Vector3(), heading: 0 };
  /** Whether the sheet is in his hands this play (let go once, at `RELEASE`).*/
  let throwing = false;
  const flyA = new THREE.Vector3();
  const flyB = new THREE.Vector3();
  const NOSE = new THREE.Vector3(0, 0, -1);
  const roll = new THREE.Quaternion();

  /** A point before Minh's chest, in his own turn (world, into `out`). */
  function beforeChest(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    minh.bone('chest', out);
    turn(x, z, minh.intent.root.heading, v3);
    return out.set(out.x + v3.x, out.y + y, out.z + v3.z);
  }

  /** How far into the clip's move from `a` to `b` (progress) it is: 0 … 1, eased. */
  const between = (u: number, a: number, b: number) => smooth((u - a) / (b - a));

  /**
   * Where the dart is `s` seconds after leaving his hand (into `out`): a quick climb, then a long
   * glide down out over the city, curving a little and drifting with the wind, its nose rising and
   * falling (`thrown` holds its start).
   */
  function flight(s: number, wind: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const along = 5.2 * s - 0.1 * s * s;
    const across = 0.6 * (1 - Math.cos(0.5 * s));
    turn(across, -along, thrown.heading, out);
    out.x += thrown.from.x + 0.25 * wind.x * s;
    out.z += thrown.from.z + 0.25 * wind.z * s;
    out.y =
      thrown.from.y +
      0.9 * (1 - Math.exp(-1.5 * s)) -
      0.42 * s +
      0.35 * Math.sin(1.9 * s) * Math.exp(-0.25 * s);
    return out;
  }

  // ── The scenes' state ───────────────────────────────────────────────────────────────────
  const gaze = { minhNext: 0, minhAt: 0 };
  const playing = (p: Playing<string> | null, name: string) =>
    p && p.clip.name === name ? p : null;

  function minhIntent(t: number, frame: CastFrame, lp: Playing<MinhAction> | null): void {
    const I = minh.intent;
    const pose = I.pose;
    I.root.x = MINH_AT.x;
    I.root.y = minhSeatY;
    I.root.z = MINH_AT.z;
    I.root.heading = 0;
    I.root.pitch = 0;
    I.rootFreq = 4;
    I.exact = false;
    I.gesture = 'idle';
    I.pocket[0] = I.pocket[1] = 0;
    I.hands.L.curl = I.hands.R.curl = 0.32;
    I.hands.L.thumb = I.hands.R.thumb = 0.25;
    // His legs hang stiller while he draws up a knee or has something in his hands.
    const busy = Math.max(
      0.8 * (playing(lp, 'knee')?.w ?? 0),
      0.6 * (playing(lp, 'rubik')?.w ?? 0),
      0.6 * (playing(lp, 'plane')?.w ?? 0),
    );
    minhSitPose(pose, t, 1 - busy);
    minhHandsOnLedge(I, 1, 0);
    for (const n of ['footL', 'footR'] as const) I.reaches[n].weight = 0;
    // His gaze wanders: mostly the lab, sometimes the streets below, the sky, Khoa.
    if (t >= gaze.minhNext) {
      gaze.minhAt = (gaze.minhAt + 1 + Math.floor(Math.abs(Math.sin(t * 12.9898)) * 4)) % 5;
      gaze.minhNext = t + 4 + 5 * Math.abs(Math.sin(t * 78.233));
    }
    const target = lookAt.minh;
    if (gaze.minhAt === 1) target.set(MINH_AT.x - 20, -60, -120);
    else if (gaze.minhAt === 2) target.set(frame.lab.x * 0.6, frame.lab.y + 80, frame.lab.z);
    else if (gaze.minhAt === 3) khoa.bone('head', target);
    else target.copy(frame.lab);
    I.look = target;
    I.lookWeight = 0.75;

    const w = lp?.w ?? 0;
    if (lp?.clip.name === 'chat') {
      minhChat(I, t, lp.u * MINH_CLIPS.chat.length);
      return;
    }
    switch (lp?.clip.name) {
      case 'lean':
        lay(pose, 'spine', -0.34, 0, 0, w);
        lay(pose, 'chest', -0.08, 0, 0, w);
        lay(pose, 'head', 0.3, 0, 0, w);
        I.look = v3.set(frame.lab.x * 0.4, frame.lab.y + 300, frame.lab.z);
        break;
      case 'forward':
        lay(pose, 'spine', 0.4, 0, 0, w);
        lay(pose, 'chest', 0.14, 0, 0, w);
        // Forearms on his thighs: the palms on them by his knees.
        minh.bone('shinL', v1);
        minh.bone('shinR', v2);
        reachOver(
          I,
          'handL',
          v1.x + 0.01,
          v1.y + 0.07,
          v1.z + 0.12,
          v1.x - 0.5,
          v1.y + 0.3,
          v1.z + 0.2,
          w,
        );
        palmDown(I, 'handL', fwd.set(0.2, 0, -1).normalize());
        reachOver(
          I,
          'handR',
          v2.x - 0.01,
          v2.y + 0.07,
          v2.z + 0.12,
          v2.x + 0.5,
          v2.y + 0.3,
          v2.z + 0.2,
          w,
        );
        palmDown(I, 'handR', fwd.set(-0.2, 0, -1).normalize());
        I.look = v3.set(MINH_AT.x - 15, -100, -60);
        I.lookWeight = 0.9;
        break;
      case 'rubik': {
        // The cube before his chest in both hands, a hand at each side; bent over it, he turns
        // its layers until it is solved.
        beforeChest(CUBE_AT.x, CUBE_AT.y, CUBE_AT.z, v1);
        // The left hand gives each turn a small push.
        const k = between(lp.u, RUBIK.from, RUBIK.to) * 8;
        const push = 0.008 * Math.sin(Math.PI * Math.min(1, (k % 1) / 0.6));
        for (const [name, side] of [
          ['handL', -1],
          ['handR', 1],
        ] as const) {
          turn(side * 0.07, 0.045 + (side < 0 ? push : 0), I.root.heading, v2);
          turn(side * 0.45, 0.25, I.root.heading, v3);
          reachOver(
            I,
            name,
            v1.x + v2.x,
            v1.y - 0.006,
            v1.z + v2.z,
            v1.x + v3.x,
            v1.y - 0.35,
            v1.z + v3.z,
            w,
          );
          // The palm against the cube's side, the fingers pointing ahead and up round it.
          const r = I.reaches[name];
          r.along?.set(0, 0.35, -1).normalize();
          r.xAxis?.set(1, 0, 0);
          I.turned[name] = w > 0.5;
        }
        I.hands.L.curl = I.hands.R.curl = 0.32 - 0.12 * w;
        I.hands.L.thumb = I.hands.R.thumb = 0.25 + 0.15 * w;
        lay(pose, 'spine', 0.12, 0, 0, w);
        lay(pose, 'head', 0.28, 0, 0, w);
        I.look = v1;
        I.lookWeight = 0.9 * w;
        break;
      }
      case 'plane': {
        // A sheet before him, its near corners in his hands; the front corners folded in, then in
        // half, then the wings out; held up and aimed along; drawn back beside his head and thrown
        // ahead and up, his arm following through; his eyes after it.
        const u = lp.u;
        const k = between(u, PLANE.from, PLANE.to);
        const aim = between(u, PLANE.aim - 0.02, PLANE.aim + 0.03);
        const back = between(u, PLANE.back - 0.03, PLANE.back + 0.03);
        const out = between(u, PLANE.throw, RELEASE + 0.01);
        const done = between(u, RELEASE + 0.02, 0.9);
        // Folding: the hands at the corners being folded (the front ones while they fold in).
        const front = k < 0.32 ? Math.sin(Math.PI * Math.min(1, k / 0.3)) : 0;
        beforeChest(SHEET_AT.x, SHEET_AT.y, SHEET_AT.z, v1);
        for (const [name, side] of [
          ['handL', -1],
          ['handR', 1],
        ] as const) {
          paper.corner('rear', side, v2);
          paper.corner('front', side, sideOf);
          v2.lerp(sideOf, front);
          turn(side * 0.4, 0.3, I.root.heading, v3);
          reachOver(
            I,
            name,
            v1.x + v2.x,
            v1.y + v2.y + 0.01,
            v1.z + v2.z,
            v1.x + v3.x,
            v1.y - 0.3,
            v1.z + v3.z,
            name === 'handL' ? w * (1 - aim) : w,
          );
          I.turned[name] = false;
        }
        // Held up to aim (by the right hand under it), back beside his head, out ahead and up.
        if (aim > 0) {
          minh.bone('chest', v1);
          turn(0.1, -0.34 + 0.1 * aim, I.root.heading, v2);
          v2.y = -0.1 + 0.16 * aim;
          turn(0.2, 0.06, I.root.heading, v3);
          v2.lerp(v3.setY(0.24), back);
          turn(0.13, -0.56, I.root.heading, v3);
          v2.lerp(v3.setY(0.22 - 0.05 * done), out);
          turn(0.55, 0.15 - 0.3 * out, I.root.heading, sideOf);
          reachOver(
            I,
            'handR',
            v1.x + v2.x,
            v1.y + v2.y,
            v1.z + v2.z,
            v1.x + sideOf.x,
            v1.y - 0.1 + 0.25 * back,
            v1.z + sideOf.z,
            w,
          );
          // The throw itself too quick for the arm's springs: taken as it is.
          I.exact = out > 0 && out < 1;
          lay(pose, 'spine', 0.04 + 0.14 * out, -0.22 * back * (1 - out) + 0.1 * out, 0, w);
          lay(pose, 'chest', 0, -0.1 * back * (1 - out), 0, w);
        } else {
          lay(pose, 'spine', 0.12, 0, 0, w);
          lay(pose, 'head', 0.26, 0, 0, w);
        }
        I.hands.L.curl = I.hands.R.curl = 0.4;
        I.hands.R.curl = 0.4 + 0.25 * aim * (1 - done);
        I.hands.R.thumb = 0.25 + 0.4 * aim * (1 - done);
        // Eyes on the sheet, along the dart as he aims, after it once thrown.
        if (u > RELEASE && thrown.at >= 0) I.look = flier.group.position;
        else if (aim > 0.5) I.look = beforeChest(0, 0.6, -12, lookAt.minh);
        else I.look = beforeChest(SHEET_AT.x, SHEET_AT.y, SHEET_AT.z, lookAt.minh);
        I.lookWeight = 0.92 * w;
        break;
      }
      case 'stretch':
        lay(pose, 'spine', -0.16, 0, 0, w);
        lay(pose, 'upperArmL', 2.75, 0, -0.18, w);
        lay(pose, 'upperArmR', 2.75, 0, 0.18, w);
        lay(pose, 'foreArmL', 0.35, 0, 0, w);
        lay(pose, 'foreArmR', 0.35, 0, 0, w);
        lay(pose, 'head', 0.25, 0, 0, w);
        // The palms lifted off the ledge as the arms go up (let go where they were, they swept
        // through it).
        I.reaches.handL.target.y += 0.3 * w;
        I.reaches.handR.target.y += 0.3 * w;
        I.reaches.handL.weight = I.reaches.handR.weight = 1 - w;
        I.hands.L.curl = I.hands.R.curl = 0.32 - 0.2 * w;
        break;
      case 'knee': {
        // His right knee drawn up, its foot on the ledge, his hands folded on top of it (round
        // the shin, the forearms went through it); the knee up to his chest, not into it (drawn
        // closer, the thigh went through him).
        // Sat back towards the ledge's inner edge for room, the knee fallen a little out to his
        // right, beside his chest.
        I.root.z += 0.05 * w;
        lay(pose, 'thighR', 2.25, 0, 0.2, w);
        lay(pose, 'shinR', -2.3, 0, 0, w);
        lay(pose, 'spine', 0.04, 0, 0, w);
        reachTo(
          I,
          'footR',
          MINH_AT.x + 0.16,
          TOP + minh.ankleY * 0.85 + 0.22 * Math.sin(Math.PI * w),
          -0.37,
          MINH_AT.x + 0.6,
          1.4,
          -0.55,
          w,
        );
        footFlat(I, 'footR', fwd.set(0, 0, -1));
        minh.bone('shinR', v1);
        reachOver(
          I,
          'handL',
          v1.x - 0.03,
          v1.y + 0.1,
          v1.z - 0.01,
          v1.x - 0.5,
          v1.y - 0.15,
          v1.z + 0.1,
          w,
        );
        reachOver(
          I,
          'handR',
          v1.x + 0.05,
          v1.y + 0.09,
          v1.z + 0.01,
          v1.x + 0.5,
          v1.y - 0.15,
          v1.z + 0.1,
          w,
        );
        I.hands.L.curl = I.hands.R.curl = 0.32 + 0.2 * w;
        break;
      }
      case 'startle':
        lay(pose, 'spine', 0.05 - 0.12 * smooth(1 - lp.u * 6), 0, 0, w);
        I.look = frame.lab;
        I.lookWeight = 1;
        I.hands.L.curl = I.hands.R.curl = 0.55;
        break;
      default:
        break;
    }
  }

  /** How far round to sit along the ledge he is, `T` s into the chat (0 legs over the drop … 1). */
  function chatSide(T: number): number {
    const L = MINH_CLIPS.chat.length;
    return smooth((T - 1.3) / 1.5) * (1 - smooth((T - (L - 3.2)) / 1.5));
  }

  /**
   * Minh turned to talk to Khoa (Phú): legs drawn up over the ledge's edge, round to sit along it
   * facing him, propped back on his left hand, his right knee up and its foot on the ledge, his
   * left leg along it, loose; his right hand moving with what he says, sometimes resting on his
   * knee. And back again at the end. `T`: seconds into it.
   */
  function minhChat(I: Intent, t: number, T: number): void {
    const L = MINH_CLIPS.chat.length;
    const pose = I.pose;
    const side = chatSide(T);
    // Feet tucked up while he turns (above the ledge: they never pass through it).
    const tuck =
      smooth(T / 0.9) * (1 - smooth((T - 2.9) / 0.6)) +
      smooth((T - (L - 3.7)) / 0.5) * (1 - smooth((T - (L - 1.2)) / 0.9));
    I.root.x = MINH_AT.x - 0.03 * side;
    I.root.y = minhSeatY;
    I.root.z = MINH_AT.z + (LEDGE_MID + 0.01 - MINH_AT.z) * side;
    I.root.heading = (-Math.PI / 2) * side;
    I.root.pitch = 0;
    minhSitPose(pose, t, 1 - Math.max(side, tuck));
    // Leant back a little while his knees are drawn up (upright, they met his chest).
    lay(pose, 'spine', -0.28, 0, 0, tuck);
    lay(pose, 'thighL', 1.95, 0, -0.04, tuck);
    lay(pose, 'thighR', 1.95, 0, 0.04, tuck);
    lay(pose, 'shinL', -0.9, 0, 0, tuck);
    lay(pose, 'shinR', -0.95, 0, 0, tuck);
    const settled = side * (1 - tuck);
    // Along the ledge: his right leg long and loose towards him, toes pointed; his left knee up,
    // fallen out over the drop (on the side he leans on: with the right knee up, his chest and
    // his talking hand went through it, Phú).
    lay(pose, 'thighR', 1.5, 0, 0.04, settled);
    lay(pose, 'shinR', -0.14 - 0.05 * wander(t * 0.4, 31), 0, 0, settled);
    lay(pose, 'footR', 0.55, 0, 0, settled);
    lay(pose, 'thighL', 2.0, 0, -0.3, settled);
    lay(pose, 'shinL', -1.2, 0, 0, settled);
    // Leant back on his left hand, turned to him (his right), his chest lifted.
    const talk = 0.5 + 0.5 * Math.sin(t * 0.85 + 1.3 * wander(t * 0.2, 33));
    lay(pose, 'spine', -0.36, -0.32, 0.06, side);
    lay(pose, 'chest', 0.1, -0.16, 0, side);
    lay(pose, 'neck', 0.02, 0, 0, side);
    lay(
      pose,
      'head',
      0.04 + 0.04 * Math.sin(t * 2.4) * talk,
      0,
      -0.1 + 0.08 * wander(t * 0.7, 35),
      side,
    );
    I.look = khoa.bone('head', lookAt.minh);
    I.lookWeight = 0.95 * side + 0.75 * (1 - side);
    // (His palms stay on the ledge from where he sat; his hands are carried off it by `side`.)
    // His left palm behind him on the ledge (by its outer edge), fingers pointing away.
    turn(-0.2, 0.15, I.root.heading, v1);
    if (side > 0.01) {
      reachOver(
        I,
        'handL',
        I.root.x + v1.x,
        TOP + WRIST,
        I.root.z + v1.z,
        I.root.x - 0.5,
        1.0,
        I.root.z - 0.6,
        side,
      );
      palmDown(I, 'handL', fwd.set(-1, 0, -0.25).normalize());
    }
    // His feet held over the ledge the whole turn, never through it: ahead of him (in his own
    // frame), lifted while tucked; the right reaching out along the ledge as it settles, its heel
    // on it and the knee a little raised; the left drawn in, planted, its knee fallen out to his
    // left (`splay`: where its knee is sent, across).
    const hold = Math.max(tuck, side);
    for (const [name, out, across, splay] of [
      ['footR', 0.5 * (1 - side) + (0.36 + 0.34 * settled) * side, 0.07, 0],
      ['footL', 0.5 * (1 - side) + 0.44 * side, -0.1, -0.45 * side],
    ] as const) {
      turn(across, -out, I.root.heading, v1);
      turn(across + splay, -out - 0.1, I.root.heading, v2);
      const y = TOP + minh.ankleY * 0.75 + 0.08 * tuck;
      reachTo(
        I,
        name,
        I.root.x + v1.x,
        y,
        I.root.z + v1.z,
        I.root.x + v2.x,
        y + 0.6,
        I.root.z + v2.z,
        hold,
      );
    }
    footFlat(I, 'footL', fwd.set(1, 0, 0));
    // His right hand: with his words, out before his right shoulder towards him (in his own
    // frame), or resting on his long right thigh between them.
    minh.bone('chest', v1);
    minh.bone('thighR', v2);
    minh.bone('shinR', frontOf);
    // Up off his thigh square to it (as the knee draws up the thigh tilts; lifted straight up,
    // the hand sank into it): resting on it, or on top of the knee.
    sideOf.subVectors(frontOf, v2).normalize();
    sideOf.multiplyScalar(-sideOf.y).add(UP).normalize();
    v2.lerp(frontOf, 0.45).addScaledVector(sideOf, 0.085 + WRIST * 0.5);
    frontOf.addScaledVector(sideOf, 0.15);
    const gesture = side * talk;
    const beat = Math.abs(Math.sin(t * 3.1)) * 0.05;
    turn(0.17 + 0.04 * wander(t * 1.6, 37), -0.27 - 0.04 * Math.sin(t * 2.2), I.root.heading, v3);
    const hx = v1.x + v3.x;
    const hy = v1.y - 0.04 + beat + 0.04 * wander(t * 1.1, 38);
    const hz = v1.z + v3.z;
    let rx = hx + (v2.x - hx) * (1 - talk);
    let ry = hy + (v2.y - hy) * (1 - talk);
    let rz = hz + (v2.z - hz) * (1 - talk);
    // While his knees are drawn up to turn, his hand rests on top of the right one (reaching
    // for his words through them, it went into his thigh).
    rx += (frontOf.x - rx) * tuck;
    ry += (frontOf.y - ry) * tuck;
    rz += (frontOf.z - rz) * tuck;
    // (Onto the knee as the knees come up, not after: left on the ledge till then, Minh's longer
    // forearm passed through his rising thigh.)
    const reach = Math.max(side, tuck);
    if (reach > 0.01) {
      // The elbow out to his right and down (up, over his knee while it is drawn up).
      turn(0.5, 0.15, I.root.heading, v3);
      reachOver(I, 'handR', rx, ry, rz, v1.x + v3.x, v1.y - 0.4 + 0.55 * tuck, v1.z + v3.z, reach);
      I.turned.handR = false;
      put(pose, 'handR', -0.2 * gesture, 0.6 * gesture, -0.3 * gesture);
    }
    I.hands.R.curl = 0.32 - 0.18 * gesture;
    I.hands.R.thumb = 0.25 - 0.1 * gesture;
    I.hands.L.curl = 0.25;
  }

  function khoaIntent(
    t: number,
    frame: CastFrame,
    kp: Playing<KhoaAction> | null,
    listen: number,
  ): void {
    const I = khoa.intent;
    const pose = I.pose;
    I.gesture = 'idle';
    I.rootFreq = 5;
    I.exact = false;
    I.root.frame = null;
    I.hands.L.curl = I.hands.R.curl = 0.35;
    I.hands.L.thumb = I.hands.R.thumb = 0.3;
    for (const n of LIMB_NAMES) I.reaches[n].weight = 0;
    I.look = frame.lab;
    I.lookWeight = 0.4;

    // Standing: feet planted where he stands, the body over them swaying, hands in his pockets.
    I.root.x = KHOA_STAND.x + 0.02 * wander(t * 0.25, 21);
    I.root.y = -0.012 - 0.008 * Math.abs(wander(t * 0.25, 22));
    I.root.z = KHOA_STAND.z + 0.015 * wander(t * 0.2, 23);
    I.root.heading = KHOA_STAND.heading;
    I.root.pitch = 0;
    khoaStandPose(pose, t);
    for (const [name, side] of [
      ['footL', -1],
      ['footR', 1],
    ] as const) {
      const [fx, fy, fz] = standFeet(side);
      turn(0, -1, KHOA_STAND.heading, fwd);
      reachTo(I, name, fx, fy, fz, fx + fwd.x * 0.6, 0.55, fz + fwd.z * 0.6, 1);
      footFlat(I, name, fwd);
    }
    pocketHands(I, 1, 1);
    if (listen > 0) {
      // Turned to Minh while he talks: his chest round to him, eyes on him, a nod now and then,
      // his right hand out of his pocket to answer him.
      const answer = listen * (0.5 - 0.5 * Math.sin(t * 0.85 + 1.3 * wander(t * 0.2, 33)));
      lay(pose, 'spine', 0.02, 0.36, 0, listen);
      lay(pose, 'chest', 0, 0.16, 0, listen);
      lay(
        pose,
        'head',
        -0.05 + 0.07 * Math.max(0, Math.sin(t * 1.9)) * (listen - answer),
        0,
        0.05,
        listen,
      );
      I.look = minh.bone('head', v3);
      I.lookWeight = 0.9 * listen;
      khoa.bone('chest', v1);
      turn(0.05 + 0.04 * wander(t * 1.4, 41), -0.3, KHOA_STAND.heading + 0.5, v2);
      // The elbow out to his right and back, in his own turn (a pole fixed on the roof put it
      // into his side as he turned to Minh).
      turn(0.55, 0.25, KHOA_STAND.heading + 0.5, v3);
      reachTo(
        I,
        'handR',
        v1.x + v2.x,
        v1.y - 0.16 + 0.05 * Math.abs(Math.sin(t * 2.7)),
        v1.z + v2.z,
        v1.x + v3.x,
        v1.y - 0.4,
        v1.z + v3.z,
        answer,
      );
      I.pocket[1] = 1 - smooth(answer * 3);
      I.hands.R.curl = 0.25;
    }
    const w = kp?.w ?? 0;
    switch (kp?.clip.name) {
      case 'card':
      case 'holo': {
        // His right hand out to before his chest, the black card turning in it.
        khoa.bone('chest', v1);
        turn(0.12, -0.3, KHOA_STAND.heading, v2);
        reachTo(
          I,
          'handR',
          v1.x + v2.x,
          v1.y - 0.08,
          v1.z + v2.z,
          v1.x + 0.6,
          v1.y - 0.35,
          v1.z + 0.4,
          w,
        );
        put(pose, 'handR', 0.1 * w, 0.5 * w, -0.2 * w);
        I.pocket[1] = 1 - smooth(w * 3);
        I.hands.R.curl = 0.35 + 0.15 * w;
        I.hands.R.thumb = 0.3 + 0.3 * w;
        I.gesture = 'lance';
        I.look = khoa.bone('handR', v3);
        I.lookWeight = 0.8 * w;
        break;
      }
      case 'kick': {
        // The right foot drawn back, swung through the pebble, set back down.
        const u = kp.u;
        const [fx, , fz] = standFeet(1);
        turn(0, -1, KHOA_STAND.heading, fwd);
        const back = smooth(u / 0.35) * (1 - smooth((u - 0.35) / 0.12));
        const through = smooth((u - 0.35) / 0.12) * (1 - smooth((u - 0.65) / 0.3));
        const reachOut = -0.22 * back + 0.32 * through;
        reachTo(
          I,
          'footR',
          fx + fwd.x * reachOut,
          khoa.ankleY + 0.09 * back + 0.05 * through,
          fz + fwd.z * reachOut,
          fx + fwd.x * 0.6,
          0.55,
          fz + fwd.z * 0.6,
          1,
        );
        lay(pose, 'spine', 0.08 * through, 0, 0, w);
        I.root.x -= 0.03 * (back + through) * w;
        I.look = pebble.position;
        I.lookWeight = 0.8 * w;
        break;
      }
      case 'glance':
        I.look = minh.bone('head', v3);
        I.lookWeight = 0.4 + 0.5 * w;
        break;
      case 'neck':
        lay(pose, 'neck', 0.1, 0, 0.3 * Math.sin(kp.u * Math.PI * 2), w);
        lay(pose, 'head', 0.12, 0, 0.25 * Math.sin(kp.u * Math.PI * 2), w);
        break;
      case 'startle':
        lay(pose, 'spine', 0, 0.32, 0, w);
        lay(pose, 'chest', 0, 0.12, 0, w);
        I.look = frame.lab;
        I.lookWeight = 0.4 + 0.6 * w;
        break;
      default:
        break;
    }
    // A hand coming out of its pocket (or going back) travels from the pocket to where it goes,
    // not by way of its hanging pose (it showed before his crotch).
    for (const [k, name] of [
      [0, 'handL'],
      [1, 'handR'],
    ] as const) {
      const r = I.reaches[name];
      if (r.weight >= 1) continue;
      r.target.lerpVectors(pocketAt[k], r.target, r.weight);
      r.pole.lerpVectors(pocketPole[k], r.pole, r.weight);
      r.weight = 1;
    }
  }

  /** His hands slid into his front pockets: the wrists at the pockets' mouths, the hands hidden. */
  function pocketHands(I: Intent, left: number, right: number): void {
    for (const [name, side, w] of [
      ['handL', -1, left],
      ['handR', 1, right],
    ] as const) {
      khoa.bone(side < 0 ? 'thighL' : 'thighR', v1);
      turn(side * 0.07, -0.08, KHOA_STAND.heading, v2);
      turn(side * 0.45, 0.25, KHOA_STAND.heading, v3);
      reachTo(
        I,
        name,
        v1.x + v2.x,
        v1.y + 0.02,
        v1.z + v2.z,
        v1.x + v3.x,
        v1.y + 0.45,
        v1.z + v3.z,
        w,
      );
      I.pocket[side < 0 ? 0 : 1] = w;
      pocketAt[side < 0 ? 0 : 1].copy(I.reaches[name].target);
      pocketPole[side < 0 ? 0 : 1].copy(I.reaches[name].pole);
    }
  }
  const pocketAt = [new THREE.Vector3(), new THREE.Vector3()] as const;
  const pocketPole = [new THREE.Vector3(), new THREE.Vector3()] as const;

  // ── The opening's stunt (prologue/, Phú 2026-11-18) ─────────────────────────────────────────
  // In the rocket's cabin, pressed to the window, the door opened; out, hanging from the bar
  // over it; letting go over the roof, landing in a skid, rising, watching the rocket go, walking
  // to his place by Minh, where he stands from then on.
  const sA = new THREE.Vector3();
  const sB = new THREE.Vector3();
  const sC = new THREE.Vector3();
  const upright = new THREE.Quaternion();
  const swung = new THREE.Quaternion();
  /** His walk from where the skid stopped him to his place (made at its first frame). */
  let walk: { footL: Steps; footR: Steps; heading: number } | null = null;
  /** Gravity's pull while falling (m/s²) for his flight's spot. */
  const GRAVITY = 9.80665;

  /** His feet on spots of the cabin's floor (its up), knees towards the door (out). */
  function stuntFeet(I: Intent, l: THREE.Vector3, r: THREE.Vector3, s: StuntFrame, w: number) {
    const { up, out } = s;
    for (const [name, at] of [
      ['footL', l],
      ['footR', r],
    ] as const) {
      reachTo(
        I,
        name,
        at.x + up.x * A,
        at.y + up.y * A,
        at.z + up.z * A,
        at.x + up.x * 0.7 + out.x * 0.6,
        at.y + up.y * 0.7 + out.y * 0.6,
        at.z + up.z * 0.7 + out.z * 0.6,
        w,
      );
    }
  }

  /** His feet either side of a spot on the roof, for a heading (level, his ankles' height). */
  function feetAt(
    x: number,
    z: number,
    heading: number,
    spread: number,
    outL: THREE.Vector3,
    outR: THREE.Vector3,
  ) {
    turn(-khoa.hipX * spread, 0, heading, sA);
    outL.set(x + sA.x, 0, z + sA.z);
    turn(khoa.hipX * spread, 0, heading, sA);
    outR.set(x + sA.x, 0, z + sA.z);
  }

  function makeWalk(
    from: THREE.Vector3,
    h0: number,
  ): { footL: Steps; footR: Steps; heading: number } {
    const to = new THREE.Vector3(KHOA_STAND.x, 0, KHOA_STAND.z);
    const dir = to.clone().sub(from);
    const heading = Math.atan2(-dir.x, -dir.z);
    const along = (f: number, side: -1 | 1): [number, number, number] => {
      turn(side * khoa.hipX, 0, heading, sA);
      return [from.x + dir.x * f + sA.x, A, from.z + dir.z * f + sA.z];
    };
    const startL = new THREE.Vector3();
    const startR = new THREE.Vector3();
    feetAt(from.x, from.z, h0, 1, startL, startR);
    const t0 = STUNT.watched;
    const span = STUNT.standing - t0 - 0.15;
    const at = (i: number) => t0 + (span * i) / 6;
    return {
      heading,
      footL: {
        start: [startL.x, A, startL.z],
        lift: 0.13,
        steps: [
          { from: at(0), to: at(1.15), at: along(0.22, -1) },
          { from: at(2), to: at(3.15), at: along(0.58, -1) },
          { from: at(4), to: at(5.15), at: standFeet(-1) },
        ],
      },
      footR: {
        start: [startR.x, A, startR.z],
        lift: 0.13,
        steps: [
          { from: at(1), to: at(2.15), at: along(0.4, 1) },
          { from: at(3), to: at(4.15), at: along(0.76, 1) },
          { from: at(4.85), to: at(6), at: standFeet(1) },
        ],
      },
    };
  }

  function khoaStunt(t: number, s: StuntFrame): void {
    const I = khoa.intent;
    const pose = I.pose;
    const tau = s.tau;
    I.gesture = 'idle';
    I.exact = true;
    I.rootFreq = 5;
    I.hands.L.curl = I.hands.R.curl = 0.35;
    I.hands.L.thumb = I.hands.R.thumb = 0.3;
    for (const n of LIMB_NAMES) {
      I.reaches[n].weight = 0;
      I.turned[n] = false;
    }
    I.pocket[0] = I.pocket[1] = 0;
    I.root.pitch = 0;
    I.root.frame = null;
    I.look = null;
    I.lookWeight = 0;
    khoaStandPose(pose, t);

    if (tau < STUNT.toSill) {
      // In the cabin, facing the door, standing as it stands (its floor is his). Pressed to the
      // porthole; then his right hand on the handle, his left braced on the doorway's rear edge;
      // gathering himself, he wrenches the door open, drawn back and to his left with it, and lets
      // the handle go as the door runs on (Phú 2026-11-18).
      I.root.frame = s.cabin;
      I.root.heading = Math.PI;
      const grip = smooth((tau - STUNT.grip) / 0.08);
      const press = smooth((tau - STUNT.press) / 0.3) * (1 - grip);
      const brace = smooth((tau - (STUNT.doorFrom - 0.07)) / 0.07);
      const pull = smooth((tau - STUNT.doorFrom) / (STUNT.handleOff - STUNT.doorFrom));
      const free = smooth((tau - STUNT.handleOff) / 0.07);
      const back = 0.07 * brace * (1 - free) + 0.05 * pull * (1 - free);
      const along = 0.18 * pull;
      const bend = 0.06 * brace * (1 - free);
      sC.copy(s.stand)
        .addScaledVector(s.out, 0.1 * press - back)
        .addScaledVector(s.side, along)
        .addScaledVector(s.up, -bend);
      I.root.x = sC.x;
      I.root.y = sC.y;
      I.root.z = sC.z;
      // Leaning in to look out; leaning back into the pull; upright again as the door runs.
      // (Forward is a negative turn of the spine.)
      lay(pose, 'spine', -0.04 - 0.2 * press + 0.18 * brace * (1 - free), 0, 0, 1);
      lay(pose, 'chest', -0.05 * press + 0.06 * brace * (1 - free), 0, 0, 1);
      stuntFeet(I, s.footL, s.footR, s, 1);
      I.look = grip > 0.5 && free < 0.5 ? s.handle : s.view;
      I.lookWeight = 0.8;
      // Pressed: both palms by the porthole. Then the right hand on the handle (riding with the
      // door as he pulls), the left braced flat on the doorway's rear edge.
      const right = grip > 0 ? s.handle : s.palmR;
      sA.copy(right)
        .addScaledVector(s.up, -0.55)
        .addScaledVector(s.side, -0.35)
        .addScaledVector(s.out, -0.3);
      reachTo(
        I,
        'handR',
        right.x,
        right.y,
        right.z,
        sA.x,
        sA.y,
        sA.z,
        Math.max(press, grip * (1 - free)),
      );
      const left = grip > 0 ? s.frameRear : s.palmL;
      sB.copy(left)
        .addScaledVector(s.up, -0.55)
        .addScaledVector(s.side, 0.35)
        .addScaledVector(s.out, -0.3);
      reachTo(I, 'handL', left.x, left.y, left.z, sB.x, sB.y, sB.z, Math.max(press, grip));
      I.hands.R.curl = 0.2 + 0.75 * grip * (1 - free);
      I.hands.R.thumb = 0.3 + 0.6 * grip * (1 - free);
      I.hands.L.curl = 0.12;
      return;
    }

    if (tau < STUNT.out) {
      // To the doorway's edge, his left hand on its front edge; then his right hand up and out to
      // the bar over it, up on his toes, leaning out.
      I.root.frame = s.cabin;
      I.root.heading = Math.PI;
      const d = STUNT.reach - STUNT.toSill;
      const step = smooth((tau - STUNT.toSill) / d);
      const reach = smooth((tau - STUNT.reach) / (STUNT.out - STUNT.reach));
      sC.copy(s.stand)
        .lerp(s.sill, step)
        .addScaledVector(s.up, 0.05 * reach);
      I.root.x = sC.x;
      I.root.y = sC.y;
      I.root.z = sC.z;
      const kL = smooth((tau - STUNT.toSill) / (0.55 * d));
      const kR = smooth((tau - STUNT.toSill - 0.45 * d) / (0.55 * d));
      sA.copy(s.footL)
        .lerp(s.sillL, kL)
        .addScaledVector(s.up, 0.08 * Math.sin(Math.PI * kL));
      sB.copy(s.footR)
        .lerp(s.sillR, kR)
        .addScaledVector(s.up, 0.08 * Math.sin(Math.PI * kR));
      stuntFeet(I, sA, sB, s, 1);
      lay(pose, 'spine', -0.04 - 0.12 * reach, 0, 0, 1);
      sA.copy(s.frameFront)
        .addScaledVector(s.up, -0.5)
        .addScaledVector(s.side, 0.3)
        .addScaledVector(s.out, -0.35);
      reachTo(
        I,
        'handL',
        s.frameFront.x,
        s.frameFront.y,
        s.frameFront.z,
        sA.x,
        sA.y,
        sA.z,
        smooth(step / 0.6),
      );
      I.hands.L.curl = 0.75;
      sB.copy(s.grip)
        .addScaledVector(s.up, -0.6)
        .addScaledVector(s.side, -0.35)
        .addScaledVector(s.out, 0.2);
      reachTo(I, 'handR', s.grip.x, s.grip.y, s.grip.z, sB.x, sB.y, sB.z, reach);
      const closing = smooth((reach - 0.7) / 0.3);
      I.hands.R.curl = 0.3 + 0.7 * closing;
      I.hands.R.thumb = 0.3 + 0.6 * closing;
      I.look = reach > 0.05 ? s.grip : s.view;
      I.lookWeight = 0.75;
      return;
    }

    if (tau < STUNT.hang) {
      // Out: the bar in his right hand, he swings out of the doorway and down below it, his left
      // hand leaving the frame; turned upright as he leaves the cabin.
      const k = smooth((tau - STUNT.out) / (STUNT.hang - STUNT.out));
      swung.slerpQuaternions(s.cabin, upright, k);
      I.root.frame = swung;
      I.root.heading = Math.PI;
      sA.copy(s.grip).addScaledVector(s.out, HANG_OUT);
      sA.y -= HANG;
      I.root.x = s.sill.x + (sA.x - s.sill.x) * k + s.out.x * 0.25 * Math.sin(Math.PI * k);
      I.root.y = s.sill.y + (sA.y - s.sill.y) * k + 0.08 * Math.sin(Math.PI * k);
      I.root.z = s.sill.z + (sA.z - s.sill.z) * k + s.out.z * 0.25 * Math.sin(Math.PI * k);
      sB.copy(s.grip).addScaledVector(s.side, -0.3).addScaledVector(s.out, 0.5);
      reachTo(I, 'handR', s.grip.x, s.grip.y, s.grip.z, sB.x, sB.y - 0.3, sB.z, 1);
      I.hands.R.curl = 1;
      I.hands.R.thumb = 0.9;
      sC.copy(s.frameFront)
        .addScaledVector(s.up, -0.5)
        .addScaledVector(s.side, 0.3)
        .addScaledVector(s.out, -0.35);
      reachTo(
        I,
        'handL',
        s.frameFront.x,
        s.frameFront.y,
        s.frameFront.z,
        sC.x,
        sC.y,
        sC.z,
        1 - smooth(k / 0.45),
      );
      stuntFeet(I, s.sillL, s.sillR, s, 1 - smooth((k - 0.1) / 0.35));
      lay(pose, 'upperArmL', 0.25, 0, -1.2, k);
      lay(pose, 'foreArmL', 0.55, 0, 0, k);
      lay(pose, 'thighL', 0.3, 0, 0, k);
      lay(pose, 'shinL', -0.6, 0, 0, k);
      lay(pose, 'thighR', -0.05, 0, 0, k);
      lay(pose, 'shinR', -0.25, 0, 0, k);
      I.look = s.land;
      I.lookWeight = 0.6 * k;
      return;
    }

    if (tau < STUNT.release) {
      // Hanging from the bar by his right hand, swaying, his left arm out; looking down at the roof.
      sA.copy(s.grip).addScaledVector(s.out, HANG_OUT);
      sA.y -= HANG;
      const sway = Math.sin((tau - STUNT.hang) * 9);
      I.root.x = sA.x + s.ahead.x * 0.06 * sway;
      I.root.y = sA.y;
      I.root.z = sA.z + s.ahead.z * 0.06 * sway;
      I.root.heading = Math.PI + 0.12 * sway;
      sB.copy(s.grip).addScaledVector(s.side, -0.3).addScaledVector(s.out, 0.5);
      reachTo(I, 'handR', s.grip.x, s.grip.y, s.grip.z, sB.x, sB.y - 0.3, sB.z, 1);
      I.hands.R.curl = 1;
      I.hands.R.thumb = 0.9;
      put(pose, 'upperArmL', 0.25, 0, -1.25 + 0.1 * sway);
      put(pose, 'foreArmL', 0.55, 0, 0);
      put(pose, 'thighL', 0.32 + 0.08 * sway, 0, -0.04);
      put(pose, 'shinL', -0.65, 0, 0);
      put(pose, 'thighR', -0.06 - 0.06 * sway, 0, 0.04);
      put(pose, 'shinR', -0.28, 0, 0);
      lay(pose, 'spine', 0.03, 0, 0, 1);
      I.look = s.land;
      I.lookWeight = 0.85;
      return;
    }

    // From here on he is free of the rocket: on the roof's frame.
    const lvx = s.velocity.x;
    const lvz = s.velocity.z;
    const skidHeading = Math.atan2(-lvx, -lvz);

    if (tau < STUNT.land) {
      // Flying: ballistic from the bar to the roof, his arms out, knees drawn up, then reaching
      // down for the landing; turning to face the way he is going.
      const u = tau - STUNT.release;
      const k = u / (STUNT.land - STUNT.release);
      I.root.x = s.release.x + s.velocity.x * u;
      I.root.y = s.release.y + s.velocity.y * u - 0.5 * GRAVITY * u * u;
      I.root.z = s.release.z + s.velocity.z * u;
      const turnK = smooth(k / 0.8);
      I.root.heading = Math.PI + (skidHeading - Math.PI) * turnK;
      const tuck = Math.sin(Math.PI * Math.min(1, k * 1.25));
      put(pose, 'upperArmL', 0.5, 0, -1.5);
      put(pose, 'upperArmR', 0.5, 0, 1.5);
      put(pose, 'foreArmL', 0.5, 0, 0);
      put(pose, 'foreArmR', 0.5, 0, 0);
      put(pose, 'thighL', 0.35 + 0.65 * tuck, 0, -0.05);
      put(pose, 'thighR', 0.25 + 0.75 * tuck, 0, 0.05);
      put(pose, 'shinL', -0.4 - 1.0 * tuck, 0, 0);
      put(pose, 'shinR', -0.5 - 1.0 * tuck, 0, 0);
      lay(pose, 'spine', -0.18, 0, 0, 1);
      I.look = s.land;
      I.lookWeight = 0.7;
      return;
    }

    if (tau < STUNT.watched) {
      // The landing (Phú 2026-11-18, "something cooler"): the three-point landing, skidding to a
      // stop: his left foot planted ahead, his right knee driven down by the roof, his right fist
      // struck on it, his left arm swept back; head down at the impact, then lifted to look
      // straight at the camera; then rising and turning to watch the rocket climb away.
      const u = Math.min(1, (tau - STUNT.land) / SKID_S);
      const slid = 1 - (1 - u) * (1 - u);
      const x = s.land.x + (s.stop.x - s.land.x) * slid;
      const z = s.land.z + (s.stop.z - s.land.z) * slid;
      const impact = smooth((tau - STUNT.land) / 0.07);
      const rise = smooth((tau - STUNT.crouch) / (STUNT.risen - STUNT.crouch));
      const crouch = impact * (1 - rise);
      const watch = smooth((tau - STUNT.risen) / (STUNT.watched - STUNT.risen));
      sB.copy(s.rocket).sub(sC.set(x, 0, z));
      const toRocket = Math.atan2(-sB.x, -sB.z);
      let dh = toRocket - skidHeading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      const heading = skidHeading + dh * 0.45 * watch;
      I.root.x = x;
      I.root.z = z;
      // The impact: driven down past the crouch, then back up into it.
      const hit = tau - STUNT.land;
      const squash = hit > 0 ? 0.15 * Math.exp(-hit / 0.09) * Math.min(1, hit / 0.02) : 0;
      I.root.y = -(0.7 * crouch + squash);
      I.root.heading = heading;
      turn(0, -1, heading, fwd);
      // The left foot planted ahead, its knee up; side by side again as he stands.
      turn(-0.14, -0.42, heading, sA);
      turn(-khoa.hipX, 0, heading, sB);
      sC.set(x + sA.x * crouch + sB.x * (1 - crouch), A, z + sA.z * crouch + sB.z * (1 - crouch));
      reachTo(I, 'footL', sC.x, sC.y, sC.z, sC.x + fwd.x * 0.6, 0.75, sC.z + fwd.z * 0.6, 1);
      footFlat(I, 'footL', fwd);
      // The right foot well back on its toes, the knee pulled down to the roof.
      turn(0.17, 0.8, heading, sA);
      turn(khoa.hipX, 0, heading, sB);
      sC.set(
        x + sA.x * crouch + sB.x * (1 - crouch),
        A + 0.04 * crouch,
        z + sA.z * crouch + sB.z * (1 - crouch),
      );
      reachTo(
        I,
        'footR',
        sC.x,
        sC.y,
        sC.z,
        sC.x + fwd.x * 0.7,
        0.7 - 0.62 * crouch,
        sC.z + fwd.z * 0.7,
        1,
      );
      if (crouch < 0.5) footFlat(I, 'footR', fwd);
      // His right fist struck on the roof, by his left foot.
      turn(0.22, -0.32, heading, sA);
      turn(0.7, 0.3, heading, sB);
      reachTo(
        I,
        'handR',
        x + sA.x,
        0.07,
        z + sA.z,
        x + sB.x,
        0.7,
        z + sB.z,
        crouch * smooth((tau - STUNT.land) / 0.04),
      );
      I.hands.R.curl = 1;
      I.hands.R.thumb = 0.9;
      // His left arm swept back and out.
      lay(pose, 'upperArmL', -0.95, 0, -0.55, crouch);
      lay(pose, 'foreArmL', 0.15, 0, 0, crouch);
      lay(pose, 'handL', 0, 0, -0.2, crouch);
      lay(pose, 'spine', -0.62 - squash, 0, 0, crouch);
      lay(pose, 'chest', -0.22, 0, 0, crouch);
      // Head down at the impact, at the ground ahead; then up, straight at the camera; up at
      // the rocket once he rises.
      const glare = smooth((tau - (STUNT.land + 0.32)) / 0.3);
      sC.set(x + fwd.x * 1.6, 0.05, z + fwd.z * 1.6);
      I.look = tau > STUNT.crouch ? s.rocket : glare > 0.5 ? s.camera : sC;
      I.lookWeight = 0.85;
      walk = null;
      return;
    }

    // The walk to his place by Minh, his hands going into his pockets as he arrives.
    walk ??= makeWalk(sC.set(s.stop.x, 0, s.stop.z), skidHeading);
    const k = smooth((tau - STUNT.watched) / (STUNT.standing - STUNT.watched));
    I.root.x = s.stop.x + (KHOA_STAND.x - s.stop.x) * k;
    I.root.z = s.stop.z + (KHOA_STAND.z - s.stop.z) * k;
    I.root.y = 0;
    const toPath = smooth(k / 0.25);
    const toStand = smooth((k - 0.75) / 0.25);
    let a = walk.heading - skidHeading;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    let b = KHOA_STAND.heading - walk.heading;
    b = Math.atan2(Math.sin(b), Math.cos(b));
    I.root.heading = skidHeading + a * toPath + b * toStand;
    I.rootFreq = 7;
    turn(0, -1, I.root.heading, fwd);
    for (const [name, steps] of [
      ['footL', walk.footL],
      ['footR', walk.footR],
    ] as const) {
      footAt(steps, tau, foot);
      reachTo(
        I,
        name,
        foot.x,
        foot.y,
        foot.z,
        foot.x + fwd.x * 0.6,
        foot.y + 0.7,
        foot.z + fwd.z * 0.6,
        1,
      );
      footFlat(I, name, fwd);
    }
    I.pocket[0] = I.pocket[1] = smooth((k - 0.7) / 0.3);
    I.look = minh.bone('head', v3);
    I.lookWeight = 0.5 * smooth((k - 0.4) / 0.4);
  }

  return {
    group,
    update(dt, time, frame) {
      // The outfits and the scan between them.
      const h = SCAN.from + (SCAN.to - SCAN.from) * frame.outfit;
      const scanning = frame.outfit > 0 && frame.outfit < 1;
      dayPlane.constant = frame.outfit <= 0 ? 100 : frame.outfit >= 1 ? -100 : -h;
      nightPlane.constant = frame.outfit <= 0 ? -100 : frame.outfit >= 1 ? 100 : h;
      for (const p of [minh, khoa]) {
        p.day.group.visible = frame.outfit < 1;
        p.night.group.visible = frame.outfit > 0;
        p.ring.visible = scanning;
        p.ring.position.y = h;
      }
      ringMaterial.opacity = 0.9 * smooth(Math.min(frame.outfit, 1 - frame.outfit) * 12);

      const act = debug.act;
      if (act && !forced && time >= act.at && act.name in MINH_CLIPS) {
        forced = true;
        minh.director.play(act.name as MinhAction, act.at);
      }
      // The directors: Minh's own menu (not chat while Khoa is in the rocket); Khoa listens while
      // Minh talks to him, his own actions waiting.
      const stunt = frame.stunt;
      const night = frame.night > 0.5;
      const lp = minh.director.update(time, stunt ? MINH_ALONE : night ? MINH_NIGHT : MINH_DAY);
      const chatting = playing(lp, 'chat');
      const kp =
        !chatting && !stunt ? khoa.director.update(time, night ? KHOA_NIGHT : KHOA_DAY) : null;
      const listen = chatting ? chatSide(chatting.u * MINH_CLIPS.chat.length) : 0;
      scene.chat = listen;
      scene.acts = `${lp?.clip.name ?? '-'}@${((lp?.u ?? 0) * (lp?.clip.length ?? 0)).toFixed(1)}/${kp?.clip.name ?? '-'}`;

      minhIntent(time, frame, lp);
      if (frame.attention) {
        minh.intent.look = frame.attention;
        minh.intent.lookWeight = 0.85;
      }
      if (stunt) khoaStunt(time, stunt);
      else khoaIntent(time, frame, kp, listen);
      minh.rig.apply(minh.intent, dt, time);
      khoa.rig.apply(khoa.intent, dt, time);
      // The ink as wide on the picture however far each is from the eye.
      for (const p of [minh, khoa]) {
        const width = INK_PX * p.bone('chest', v1).distanceTo(frame.camera.position) * frame.inkPx;
        for (const a of [p.day, p.night]) {
          const outline = a.model.outlines?.body.material;
          if (outline) setOutlineWidth(outline as THREE.Material, width);
        }
      }
      for (const p of [minh, khoa]) {
        p.ring.position.x = p.body.group.position.x;
        p.ring.position.z = p.body.group.position.z;
      }

      // Minh's cube: between his hands (a little ahead of the wrists), solved as the clip goes.
      const heading = minh.intent.root.heading;
      const rubik = playing(lp, 'rubik');
      cube.group.visible = rubik !== null && rubik.u > RUBIK.shown && rubik.u < RUBIK.away;
      if (rubik && cube.group.visible) {
        minh.bone('handL', v1).add(minh.bone('handR', v2)).multiplyScalar(0.5);
        turn(0, -0.05, heading, v3);
        cube.group.position.set(v1.x + v3.x, v1.y + 0.01, v1.z + v3.z);
        cube.group.rotation.set(0.45, 0.5 + heading, 0, 'YXZ');
        cube.solve(between(rubik.u, RUBIK.from, RUBIK.to));
      }
      // The sheet: before him while he folds it; then in his right hand, its keel pinched, the
      // nose ahead; let go as his arm comes through, the dart flying on its own.
      const plane = playing(lp, 'plane');
      const holding = plane !== null && plane.u > PLANE.shown && plane.u < RELEASE;
      paper.group.visible = holding;
      if (plane && holding) {
        throwing = true;
        paper.fold(between(plane.u, PLANE.from, PLANE.to));
        const aim = between(plane.u, PLANE.aim - 0.02, PLANE.aim + 0.03);
        beforeChest(SHEET_AT.x, SHEET_AT.y, SHEET_AT.z, v1);
        minh.bone('handR', v2);
        turn(-0.03, -0.1, heading, v3);
        v2.set(v2.x + v3.x, v2.y + 0.015, v2.z + v3.z);
        paper.group.position.lerpVectors(v1, v2, aim);
        paper.group.rotation.set(0.15 * aim, heading, 0, 'YXZ');
      } else if (plane && throwing && plane.u >= RELEASE) {
        throwing = false;
        thrown.at = time;
        thrown.from.copy(paper.group.position);
        thrown.heading = heading;
      }
      if (thrown.at >= 0) {
        const s = time - thrown.at;
        if (s < 0 || s > FLIGHT_S) thrown.at = -1;
        else {
          flight(s, frame.wind, flyA);
          flight(s + 0.05, frame.wind, flyB);
          flier.group.position.copy(flyA);
          flyB.sub(flyA).normalize();
          // Nose along its path (its climb and glide), banked into its curve.
          flier.group.quaternion.setFromUnitVectors(NOSE, flyB);
          roll.setFromAxisAngle(flyB, 0.5 * Math.sin(0.5 * s));
          flier.group.quaternion.premultiply(roll);
        }
      }
      flier.group.visible = thrown.at >= 0;
      paper.setNight(frame.night);
      flier.setNight(frame.night);

      // Khoa's card flipped over in his fingers (its hologram by night).
      const card = playing(kp, 'card') ?? playing(kp, 'holo');
      for (const prop of khoa.props) {
        prop.group.position.set(-0.03, -0.06, 0);
        prop.group.rotation.set(0, 0, 0);
        prop.group.visible = card !== null && card.u > 0.12 && card.u < 0.88;
        if (card && card.clip.name === 'card') {
          const x = Math.max(0, (card.u - 0.14) / 0.72) * 7;
          prop.turn.rotation.y = Math.PI * (Math.floor(x) + smooth((x % 1) / 0.35));
          prop.turn.rotation.x =
            Math.floor(x) % 3 === 2 ? Math.PI * 2 * smooth(((x % 1) - 0.4) / 0.5) : 0;
        } else prop.turn.rotation.set(0, Math.sin(time * 1.3) * 0.15, 0);
        prop.setNight(card?.clip.name === 'holo' ? card.w * frame.night : 0, time);
      }

      // The pebble: kicked when his foot comes through it, then sliding and bouncing to rest.
      const kick = playing(kp, 'kick');
      if (kick && kick.u > 0.45 && !kicked) {
        kicked = true;
        khoa.bone('footR', v1);
        if (Math.hypot(v1.x - pebble.position.x, v1.z - pebble.position.z) < 0.4) {
          const a = KHOA_STAND.heading - 0.35;
          pebbleV.set(-Math.sin(a), -Math.cos(a)).multiplyScalar(2.2);
        }
      }
      if (!kick) kicked = false;
      const speed = pebbleV.length();
      if (speed > 0) {
        const next = Math.max(0, speed - 2.4 * dt);
        pebbleV.multiplyScalar(next / speed);
        pebble.position.x += pebbleV.x * dt;
        pebble.position.z += pebbleV.y * dt;
        // The ledge's inner face (z 0) throws it back.
        if (pebble.position.z < 0.04) {
          pebble.position.z = 0.04;
          pebbleV.y = Math.abs(pebbleV.y) * 0.45;
        }
        pebble.rotation.x -= (pebbleV.y * dt) / 0.035;
        pebble.rotation.z += (pebbleV.x * dt) / 0.035;
        restSince = time;
      } else if (pebble.position.distanceTo(home) > 0.6 && time - restSince > 25) {
        // Long at rest away from his feet: back by them (another pebble from the gravel).
        pebble.position.copy(home);
      }

      // Light and wind on them.
      sunView.copy(frame.sun).transformDirection(frame.camera.matrixWorldInverse);
      for (const p of [minh, khoa]) {
        windLocal.copy(frame.wind).applyAxisAngle(UP, -p.body.group.rotation.y);
        for (const lookOf of p.looks) {
          lookOf.update(dt, time);
          lookOf.uniforms.uSunView.value.copy(sunView);
          lookOf.uniforms.uWind.value.copy(windLocal);
          lookOf.uniforms.uRimColor.value.lerpColors(dayRim, nightRim, frame.night);
          lookOf.uniforms.uRim.value = 0.22 + 0.13 * frame.night;
        }
      }
    },
    probe: {
      minh: () => minh.body,
      khoa: () => khoa.body,
      scene: () => scene,
      solids: () => pressing,
      cube: () => cube,
      flier: () => flier.group,
    },
    startle(time) {
      minh.director.play('startle', time + 0.12);
      khoa.director.play('startle', time);
    },
    snap() {
      minh.rig.reset();
      khoa.rig.reset();
    },
    dispose: () => {
      minh.dispose();
      khoa.dispose();
      cube.dispose();
      paper.dispose();
      flier.dispose();
      unwearMark?.();
      markMap?.dispose();
      for (const m of shadows) m.dispose();
      ringMaterial.dispose();
      pebble.geometry.dispose();
      (pebble.material as THREE.Material).dispose();
    },
  };
}
