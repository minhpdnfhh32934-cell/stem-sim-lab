/**
 * The two timed falls in a real workshop (#454; three.js on the 3D scene kit; 1 unit = 1 m):
 * 'gravityTiming' on a bench, 'reactionRuler' between two hands. Every position is the engine's
 * state or a number of `model.ts`; the apparatus around them is drawn in true size.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { PS } from '../projectile/engine';
import { vectorScale } from '../render/draw';
import { addLine, addMovingArrow, tagBeyond } from '../view3d/arrow';
import { addLightGate } from '../view3d/lightGate';
import { enterPlace, type Place } from '../view3d/place';
import { addPlaceShadows } from '../view3d/placeShadows';
import { Parts, addBench, addCable, addHand, addRuler, addTimer } from '../view3d/props';
import {
  changeGrip,
  disposeGroup,
  loadRulerPeople,
  placeRulerPerson,
  type RulerPeopleAssets,
} from './people';
import { RULER, STAND, beamBroken, elapsed, gateHeight, rulerFallen } from './model';

/** Height of the bench top, and of the catching fingers, above the floor (m). */
const BENCH = 0.76;
const CATCH = 1.2;
const TIME_LABEL_X = -0.065;

interface Common {
  place: Place | null;
  g: number;
  read: () => Float64Array | null;
}

/** A distance with a bar at each end, and its value on the `side` away from the ruler. */
function dimension(
  kit: SceneKit,
  x: number,
  side: -1 | 1,
  [y0, y1]: readonly [number, number],
  text: string | null,
): THREE.Object3D[] {
  const color = kit.color('--accent');
  const at = (dx: number, y: number): Vec3 => [x + dx, y, 0.004];
  const lines = [
    addLine(kit, [at(0, y0), at(0, y1)], color, 'timing-dimension'),
    ...[y0, y1].map((y) => addLine(kit, [at(-0.012, y), at(0.012, y)], color)),
  ];
  if (text)
    kit.label(text, at(0.018 * side, (y0 + y1) / 2), 'value').center.set(side > 0 ? 0 : 1, 0.5);
  return lines;
}

export interface GateScene extends Bio3DScene {
  state(): { y: number; gate: number; broken: boolean; reading: string };
}

export function buildGateScene(
  kit: SceneKit,
  o: Common & {
    s: number;
    /** The timer's display `t` seconds after the release. */
    reading: (t: number) => string;
    texts: { magnet: string; gate: string; timer: string };
  },
): GateScene {
  const { release, bodyLength, bodyRadius, magnet, magnetHeight, boxHeight } = STAND;
  if (o.place)
    enterPlace(kit, o.place, { ground: 12, shadow: { center: [0, BENCH + 0.4, 0], radius: 1.2 } });
  addBench(kit, o.place?.things.wood ?? null, { width: 1.5, depth: 0.65, height: BENCH });

  const rig = new THREE.Group();
  rig.position.y = BENCH;
  kit.scene.add(rig);
  const alu = kit.solid(kit.color('--place-steel'), { roughness: 0.38, metalness: 0.72 });
  const dark = kit.solid(kit.color('--place-ink'), { roughness: 0.42, metalness: 0.35 });
  const steel = kit.solid(kit.color('--place-steel'), { roughness: 0.24, metalness: 0.9 });
  const copper = kit.solid(kit.color('--place-coil'), { roughness: 0.38, metalness: 0.72 });
  const parts = new Parts(kit, rig);

  // The stand: a foot with three levelling screws, the post with its ruler, the magnet's arm.
  const post = -0.11;
  const arm = magnet + magnetHeight / 2;
  for (const turn of [0, 1, 2]) {
    // Two feet pass beside the catch box.
    const angle = Math.PI / 3 + (turn * 2 * Math.PI) / 3;
    const reach = 0.13;
    const x = post + reach * Math.cos(angle);
    const z = reach * Math.sin(angle);
    parts.box(dark, [reach, 0.018, 0.03], [(post + x) / 2, 0.02, z / 2], [0, -angle, 0]);
    parts.rod(steel, 0.008, 0.034, [x, 0.017, z]);
  }
  parts.box(alu, [0.045, arm + 0.03, 0.022], [post, (arm + 0.03) / 2, -0.014]);
  addRuler(kit, rig, { cm: 100, width: 0.04, zeroAtTop: true }).position.set(
    post,
    release - 0.5,
    0,
  );
  parts.box(alu, [0.02 - post, 0.016, 0.016], [post / 2, arm + 0.028, -0.004]);
  parts.rod(copper, 0.021, 0.8 * magnetHeight, [0, arm, 0]);
  for (const y of [magnet + 0.0025, magnet + magnetHeight - 0.0025])
    parts.rod(steel, 0.024, 0.005, [0, y, 0]);

  // The catch box.
  const side = 0.05;
  parts.box(dark, [2 * side, 0.002, 2 * side], [0, 0.001, 0]);
  for (const k of [-side, side]) {
    parts.box(dark, [0.004, boxHeight, 2 * side], [k, boxHeight / 2, 0]);
    parts.box(dark, [2 * side, boxHeight, 0.004], [0, boxHeight / 2, k]);
  }

  const body = kit.mesh(kit.cylinder(32), steel, rig);
  body.scale.set(bodyRadius, bodyLength, bodyRadius);
  body.castShadow = body.receiveShadow = true;
  body.name = 'gate-body';

  // The light gate on its clamp, and its beam.
  const yGate = gateHeight(o.s);
  parts.box(dark, [0.05, 0.04, 0.034], [post, yGate, -0.016]);
  const beam = addLightGate(kit, parts, rig, dark, [0, yGate, 0]);
  parts.done();

  const timer = addTimer(kit, rig, [0.36, 0, 0.04]);
  addCable(kit, rig, [0.02, arm, -0.01], [0.3, 0.06, -0.03], -0.25);
  addCable(kit, rig, [0.046, yGate, -0.03], [0.34, 0.05, -0.03], 0);

  const name = (text: string, x: number, y: number) => {
    // The anchor is the label's left edge: the name stands beside the part, never on it.
    kit.label(text, [x, BENCH + y, 0.02], 'value').center.set(0, 0.5);
  };
  name(o.texts.magnet, 0.045, arm);
  name(o.texts.gate, 0.06, yGate);
  // Under the timer: beside it a narrow picture would cut the name off, above it is the gate's.
  kit.label(o.texts.timer, [0.36, BENCH, 0.1], 'value').center.set(0.5, 0);
  dimension(kit, post - 0.05, -1, [BENCH + yGate, BENCH + release], null);

  const v = addMovingArrow(
    kit,
    { radius: 0.003, color: kit.color('--chart-1'), name: 'gate-v', overlay: true },
    rig,
  );
  const vTag = kit.label('v', [0, 0, 0], 'strong');
  const kv = vectorScale(Math.sqrt(2 * o.g * release), release, 0.25);

  const now: ReturnType<GateScene['state']> = {
    y: release,
    gate: yGate,
    broken: false,
    reading: '',
  };
  const place = () => {
    const st = o.read();
    now.y = st?.[PS.y] ?? release;
    now.broken = beamBroken(now.y, o.s);
    now.reading = o.reading(st ? elapsed(st, o.g) : 0);
    body.position.y = now.y + bodyLength / 2;
    beam.visible = !now.broken;
    timer.show(now.reading);
    // At rest in the box the body has no velocity.
    const tip = (st?.[PS.landed] ?? 0) > 0.5 ? 0 : (st?.[PS.vy] ?? 0) * kv;
    v.set(0, now.y, bodyRadius, 0, tip, 0);
    tagBeyond(vTag, 0, BENCH + now.y, bodyRadius, 0, tip);
    vTag.visible = v.group.visible;
  };
  place();

  const points: Vec3[] = [];
  for (const x of [-0.4, 0.52])
    for (const y of [BENCH - 0.04, BENCH + arm + 0.05])
      for (const z of [-0.1, 0.12]) points.push([x, y, z]);
  return {
    kit,
    bounds: { center: [0.12, BENCH + 0.55, 0], radius: 0.75, points },
    setTime: place,
    tick: place,
    state: () => ({ ...now }),
  };
}

export interface RulerScene extends Bio3DScene {
  /** Whether the two full figures replaced the hand fallback after loading. */
  peopleReady: Promise<boolean>;
  state(): { fallen: number; caught: boolean; people: boolean };
}

export function buildRulerScene(
  kit: SceneKit,
  o: Common & {
    d: number;
    /** The time the ruler takes to fall to a mark, beside that mark. */
    times: { cm: number; text: string }[];
    /** Optional injection for tests; `null` deliberately keeps the existing hands. */
    peopleLoader?: (() => RulerPeopleAssets | Promise<RulerPeopleAssets>) | null;
    /** The load is over: the people are drawn, or (false) the hands are. */
    onPeopleDrawn?: (drawn: boolean) => void;
  },
): RulerScene {
  const { length } = RULER;
  if (o.place)
    enterPlace(kit, o.place, { ground: 12, shadow: { center: [0, CATCH + 0.2, 0], radius: 0.9 } });
  const ruler = addRuler(kit, kit.scene, { cm: length * 100, width: 0.045, zeroAtTop: false });
  // The mark that will be caught: a band around the ruler (a child: in shares of its size).
  const mark = kit.mesh(
    ruler.geometry,
    kit.own(new THREE.MeshBasicMaterial({ color: kit.color('--accent'), toneMapped: false })),
    ruler,
  );
  mark.scale.set(1.12, 0.003 / length, 1.4);
  mark.position.y = o.d / length - 0.5;
  const { arm, 'arm-normal': normalMap } = o.place?.things ?? {};
  const skin = arm && normalMap ? { map: arm, normalMap } : null;
  const upper = addHand(kit, kit.scene, -1, skin);
  upper.mesh.position.y = CATCH + length - 0.012;
  const lower = addHand(kit, kit.scene, 1, skin);
  // The mark is read at the upper edge of the thumb.
  lower.mesh.position.y = CATCH - 0.008;
  const shadows = o.place
    ? addPlaceShadows(kit, [
        {
          object: ruler,
          groundY: 0,
          bottomOffset: length / 2,
          radiusX: 0.045,
          radiusZ: 0.045,
          fadeHeight: CATCH,
        },
      ])
    : null;

  const v = addMovingArrow(kit, {
    radius: 0.003,
    color: kit.color('--chart-1'),
    name: 'ruler-v',
    overlay: true,
  });
  const vTag = kit.label('v', [0, 0, 0], 'strong');
  const kv = vectorScale(Math.sqrt(2 * o.g * length), length, 0.25);
  // Read on the ruler, so it falls with it: from the zero to the mark caught.
  const distance = dimension(kit, 0.08, 1, [CATCH, CATCH + o.d], null);

  const times = o.times.map(({ cm, text }) => {
    // On the ruler's numbered side: the catching hand comes from the other one.
    const tag = kit.label(text, [TIME_LABEL_X, 0, 0.004], 'scale');
    tag.name = `ruler-time-label-${String(cm)}`;
    tag.center.set(1, 0.5);
    const leader = addLine(
      kit,
      [
        [-0.024, 0, 0.004],
        [TIME_LABEL_X + 0.012, 0, 0.004],
      ],
      kit.color('--accent'),
      `ruler-time-leader-${String(cm)}`,
    );
    return { at: cm / 100, tag, leader };
  });

  const now = { fallen: 0, caught: false, people: false };
  let grips = -1;
  let people: { dropper: THREE.Group; catcher: THREE.Group } | null = null;
  const place = () => {
    const st = o.read();
    now.fallen = st ? rulerFallen(st, o.d) : 0;
    now.caught = (st?.[PS.landed] ?? 0) > 0.5;
    ruler.position.y = CATCH + length / 2 - now.fallen;
    for (const part of distance) part.position.y = -now.fallen;
    shadows?.update();
    for (const { at, tag, leader } of times) {
      tag.position.y = CATCH + at - now.fallen;
      leader.position.y = tag.position.y;
    }
    const released = now.fallen > 0;
    const next = Number(released) + 2 * Number(now.caught);
    if (next !== grips) {
      grips = next;
      upper.grip(!released);
      lower.grip(now.caught);
      if (people) {
        changeGrip(people.dropper, released);
        changeGrip(people.catcher, now.caught);
      }
    }
    const tip = now.caught ? 0 : (st?.[PS.vy] ?? 0) * kv;
    const y = CATCH + o.d - now.fallen;
    v.set(0.045, y, 0.01, 0, tip, 0);
    tagBeyond(vTag, 0.045, y, 0.01, 0, tip);
    vTag.visible = v.group.visible;
  };
  place();

  const points: Vec3[] = [];
  for (const x of [-0.25, 0.3])
    // The ruler ends `d` lower than it hung.
    for (const y of [CATCH - Math.max(0.12, o.d + 0.02), CATCH + length + 0.06])
      for (const z of [-0.05, 0.05]) points.push([x, y, z]);
  const peopleBounds = {
    center: [0, CATCH + length / 2, 0] as Vec3,
    radius: 0.45,
    points,
  };

  let peopleReady: Promise<boolean> = Promise.resolve(false);
  const loadPeople = o.peopleLoader === null ? null : (o.peopleLoader ?? loadRulerPeople);
  if (kit.tier !== 'low' && loadPeople) {
    // Two loose arms are only for the case that the people do not come.
    upper.mesh.visible = false;
    lower.mesh.visible = false;
    let alive = true;
    let attached: THREE.Group[] = [];
    let giveBack: (() => void) | undefined;
    const release = () => {
      if (giveBack) giveBack();
      else for (const person of attached) disposeGroup(person);
      giveBack = undefined;
      attached = [];
    };
    kit.keep({
      dispose: () => {
        alive = false;
        release();
      },
    });
    const show = (assets: RulerPeopleAssets): boolean => {
      attached = [assets.dropper.model, assets.catcher.model];
      giveBack = assets.giveBack;
      if (!alive) {
        release();
        return false;
      }
      people = {
        dropper: placeRulerPerson(assets.dropper, 'dropper', [0, CATCH + length, 0], kit.scene),
        catcher: placeRulerPerson(assets.catcher, 'catcher', [0, CATCH, 0], kit.scene),
      };
      // They may arrive while the ruler falls, or after it was caught.
      grips = -1;
      place();
      const upperBodies: Vec3[] = [];
      for (const person of attached) {
        const body = new THREE.Box3().setFromObject(person);
        const hipY = body.min.y + body.getSize(new THREE.Vector3()).y / 2;
        for (const x of [body.min.x, body.max.x])
          for (const y of [hipY, body.max.y])
            for (const z of [body.min.z, body.max.z]) upperBodies.push([x, y, z]);
      }
      // Keep the hand fallback's bounds unchanged; the close people frame uses a waist-up
      // outline plus the complete ruler travel and its two fixed hand-contact points.
      const contacts: Vec3[] = [
        [0, CATCH, 0],
        [0, CATCH + length, 0],
      ];
      const fullOutline = [...points, ...upperBodies, ...contacts];
      const framing = new THREE.Box3().setFromPoints(
        fullOutline.map((point) => new THREE.Vector3(...point)),
      );
      const center = framing.getCenter(new THREE.Vector3());
      peopleBounds.center = center.toArray();
      peopleBounds.radius = framing.getSize(new THREE.Vector3()).length() / 2;
      peopleBounds.points = fullOutline;
      now.people = true;
      o.onPeopleDrawn?.(true);
      return true;
    };
    peopleReady = new Promise<boolean>((done) => {
      const people3d = loadPeople();
      // Loaded for the slider's last step: they are in the first picture of this one.
      done(people3d instanceof Promise ? people3d.then(show) : show(people3d));
    }).catch(() => {
      people = null;
      release();
      if (alive) {
        upper.mesh.visible = true;
        lower.mesh.visible = true;
        o.onPeopleDrawn?.(false);
      }
      return false;
    });
  }

  return {
    kit,
    bounds: { center: [0, CATCH + length / 2, 0], radius: 0.45, points },
    frames: { people: { bounds: peopleBounds } },
    setTime: place,
    tick: place,
    peopleReady,
    state: () => ({ ...now }),
  };
}
