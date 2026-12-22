import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Actor } from '../render/body/actor';
import type { BoneName } from '../render/body/BodyModel';
import { cast, type CastDebug, type CastFrame } from './cast';
import { type Hour, hourAt, LOOP } from './cycle';
import type { Prop } from './props';
import { LEDGE } from './rooftop';

/*
 * The two on the roof, measured on their real skeletons over a whole day (Phase W, Phú: nothing
 * through anything, every touch a touch). Each limb is sampled along its bones; a sample inside
 * the ledge or the roof (by more than its own thickness, less a little softness) is a fault, as is
 * one of a person's limbs inside the other's body. Minh's cube must end solved; his dart must fly
 * out over the drop, clear of the roof.
 */

/** Plain props (no canvas in the tests). */
const plain = (): Prop => {
  const group = new THREE.Group();
  const turn = new THREE.Group();
  group.add(turn);
  return { group, turn, setNight: () => undefined, dispose: () => undefined };
};

const LIMBS: readonly [BoneName, BoneName, number][] = [
  ['upperArmL', 'foreArmL', 0.045],
  ['foreArmL', 'handL', 0.038],
  ['upperArmR', 'foreArmR', 0.045],
  ['foreArmR', 'handR', 0.038],
  ['thighL', 'shinL', 0.065],
  ['shinL', 'footL', 0.05],
  ['thighR', 'shinR', 0.065],
  ['shinR', 'footR', 0.05],
];
/** How far a surface may sink into another before it shows (m). */
const SOFT = 0.02;

const at = (a: Actor, bone: BoneName) => a.model.bones[bone].getWorldPosition(new THREE.Vector3());

/** How deep a ball (centre, radius) is in the ledge or the roof's floor (0: clear). */
function inSolids(p: THREE.Vector3, r: number): number {
  const e = r - SOFT;
  const box = (x0: number, x1: number, y0: number, y1: number) =>
    p.z > x0 - e && p.z < x1 + e && p.y > y0 - e && p.y < y1 + e
      ? Math.min(p.z - (x0 - e), x1 + e - p.z, p.y - (y0 - e), y1 + e - p.y)
      : 0;
  // (z, y boxes, as rooftop.ts builds them: the ledge, the roof's floor, the cornice's drip, the
  // tower's face below.)
  return Math.max(
    box(LEDGE.outer, LEDGE.inner, 0, LEDGE.top),
    box(LEDGE.inner, 30, -0.6, 0),
    box(LEDGE.outer, -0.26, -0.78, -0.6),
    box(-0.3, 30, -60, -0.6),
  );
}

/**
 * How deep a ball is in a body's trunk: round its axis from hips to neck, an ellipse `trunk` wide
 * (side to side) and two thirds of that deep (front to back), in the body's own turn.
 */
function inTrunk(
  p: THREE.Vector3,
  r: number,
  body: Actor,
  trunk: number,
  depth: number,
  from: BoneName = 'hips',
  shoulders = false,
): number {
  // Hips to chest, or on up through the shoulder blades most of the way to the neck (an arm round
  // the other's back went through his shoulder: Phú). A head may rest by the shoulders: only
  // limbs are checked against them.
  const top = at(body, 'chest');
  if (shoulders) top.lerp(at(body, 'neck'), 0.6);
  const line = new THREE.Line3(at(body, from), top);
  const c = line.closestPointToPoint(p, true, new THREE.Vector3());
  const local = p
    .clone()
    .sub(c)
    .applyQuaternion(body.model.bones.chest.getWorldQuaternion(new THREE.Quaternion()).invert());
  const rx = trunk + r - SOFT;
  const rz = depth + r - SOFT;
  // Past either end of the trunk (along its axis): clear of it.
  if (Math.abs(local.y) > r) return 0;
  const k = Math.hypot(local.x / rx, local.z / rz);
  return k >= 1 ? 0 : (1 - k) * Math.min(rx, rz);
}

interface Fault {
  readonly t: number;
  readonly what: string;
  readonly depth: number;
}

function check(
  t: number,
  minh: Actor,
  khoa: Actor,
  faults: Fault[],
  scene: { acts: string },
): void {
  // Each trunk's half-width and half-depth, in their clothes: Khoa's jacket 0.15 m behind his chest's
  // axis (taken thinner, an arm went 5 cm into his back unseen by the test), Minh in his polo a
  // little less. The width is kept short of hips and shoulders.
  const MINH = { w: 0.15, d: 0.13 };
  const KHOA = { w: 0.16, d: 0.15 };
  for (const [name, body, other, own, theirs] of [
    ['Minh', minh, khoa, MINH, KHOA],
    ['Khoa', khoa, minh, KHOA, MINH],
  ] as const) {
    for (const [a, b, r] of LIMBS) {
      const p = at(body, a);
      const q = at(body, b);
      for (let k = 0; k <= 4; k++) {
        const s = p.clone().lerp(q, k / 4);
        const d = inSolids(s, r);
        if (d > 0)
          faults.push({ t, what: `${name} ${a}→${b} in the ledge/roof (${scene.acts})`, depth: d });
        const o = inTrunk(s, r, other, theirs.w, theirs.d, 'spine', true);
        if (o > 0)
          faults.push({
            t,
            what: `${name} ${a}→${b} in the other's body (${scene.acts})`,
            depth: o,
          });
      }
    }
    // A body through itself: a forearm in its own legs or trunk, a thigh (past the hip) or a shin
    // in its own trunk (waist to chest: below the waist a thigh joins it).
    for (const [a, b, r] of LIMBS) {
      const arm = a.startsWith('foreArm');
      if (!arm && !a.startsWith('thigh') && !a.startsWith('shin')) continue;
      // (A hand in its pocket is in the trousers: shrunk into the wrist at the pocket's mouth.)
      if (arm && body.model.bones[b].scale.x < 0.5) continue;
      const p = at(body, a);
      const q = at(body, b);
      for (let k = a.startsWith('thigh') ? 2 : 0; k <= 4; k++) {
        const s = p.clone().lerp(q, k / 4);
        const o = inTrunk(s, r, body, own.w * 0.85, own.d * 0.85, 'spine');
        if (o > 0)
          faults.push({ t, what: `${name} ${a}→${b} in its own body (${scene.acts})`, depth: o });
        if (!arm) continue;
        for (const [c, d, r2] of LIMBS) {
          if (!c.startsWith('thigh') && !c.startsWith('shin')) continue;
          const leg = new THREE.Line3(at(body, c), at(body, d));
          const gap = s.distanceTo(leg.closestPointToPoint(s, true, new THREE.Vector3()));
          const depth = r + r2 - SOFT - gap;
          if (depth > 0)
            faults.push({ t, what: `${name} ${a}→${b} in its own ${c} (${scene.acts})`, depth });
        }
      }
    }
    // Sat or lying, the hips and the head rest on the ledge, never in it.
    for (const [bone, r] of [
      ['hips', 0.08],
      ['head', 0.09],
    ] as const) {
      const d = inSolids(at(body, bone), r);
      if (d > 0) faults.push({ t, what: `${name} ${bone} in the ledge/roof`, depth: d });
    }
  }
  // Never a head in the other's body.
  const head = at(khoa, 'head');
  const inMinh = inTrunk(head, 0.09, minh, 0.13, 0.087);
  if (inMinh > 0) faults.push({ t, what: 'Khoa head in Minh', depth: inMinh });
}

function frameAt(t: number, hour: Hour, camera: THREE.Camera): CastFrame {
  hourAt(t, hour);
  return {
    lab: new THREE.Vector3(-100, 28, -348),
    stunt: null,
    attention: null,
    night: hour.night,
    outfit: hour.outfit,
    sun: new THREE.Vector3(-0.5, 0.6, 0.6).normalize(),
    wind: new THREE.Vector3(0.8, 0, 0.35),
    camera,
    inkPx: 0.0005,
  };
}

function run(from: number, to: number, debug: CastDebug) {
  const c = cast(debug, { card: plain, mark: () => null });
  const camera = new THREE.PerspectiveCamera();
  const hour: Hour = { night: 0, elevation: 0, azimuth: 0, golden: 0, outfit: 0, clockS: 0 };
  const faults: Fault[] = [];
  /** Where the thrown dart was, while it flew. */
  const flight: THREE.Vector3[] = [];
  const dt = 1 / 30;
  for (let t = from, n = 0; t < to; t += dt, n++) {
    c.update(dt, t, frameAt(t, hour, camera));
    const flier = c.probe.flier();
    if (flier.visible) flight.push(flier.position.clone());
    if (n % 8 !== 0) continue;
    check(t, c.probe.minh(), c.probe.khoa(), faults, c.probe.scene());
  }
  const cube = c.probe.cube();
  const home = (i: number) => {
    const { at } = cube.place(i);
    return at;
  };
  const places = Array.from({ length: 26 }, (_, i) => home(i).join());
  c.dispose();
  return { faults, flight, places };
}

/** The deepest fault of each kind (the part and what it is in), deepest first. */
const worst = (faults: readonly Fault[]) => {
  const kinds = new Map<string, Fault>();
  for (const f of faults) {
    const kind = f.what.replace(/ \(.*\)$/, '');
    if ((kinds.get(kind)?.depth ?? 0) < f.depth) kinds.set(kind, f);
  }
  return [...kinds.values()]
    .sort((a, b) => b.depth - a.depth)
    .slice(0, 16)
    .map((f) => `${f.t.toFixed(1)} s ${f.what} ${(f.depth * 100).toFixed(1)} cm`);
};

describe('Minh and Khoa (Phase W)', () => {
  it('go a whole day without a limb through the ledge, the roof or each other', () => {
    const { faults } = run(0, LOOP, {});
    expect(worst(faults)).toEqual([]);
  }, 120_000);

  it('solve the cube, throw a dart out over the drop, and talk, without a limb through anything', () => {
    const rubik = run(10, 30, { act: { name: 'rubik', at: 12 } });
    expect(worst(rubik.faults)).toEqual([]);
    // Every cubie back at home: solved.
    const homes: string[] = [];
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) if (x || y || z) homes.push([x, y, z].join());
    expect(rubik.places).toEqual(homes);

    const plane = run(10, 40, { act: { name: 'plane', at: 12 } });
    expect(worst(plane.faults)).toEqual([]);
    // It flies: from before him, out beyond the ledge and on over the drop, never into the roof,
    // the ledge or the tower; gliding down slowly, not dropping.
    const path = plane.flight;
    expect(path.length).toBeGreaterThan(200);
    const first = path[0] ?? new THREE.Vector3();
    const last = path[path.length - 1] ?? new THREE.Vector3();
    expect(first.z).toBeGreaterThan(LEDGE.outer - 0.5);
    expect(last.z).toBeLessThan(LEDGE.outer - 30);
    expect(first.y - last.y).toBeGreaterThan(1);
    expect(first.y - last.y).toBeLessThan(10);
    for (const p of path) expect(inSolids(p, 0.03), `dart at ${p.toArray().join()}`).toBe(0);

    const chat = run(10, 50, { act: { name: 'chat', at: 12 } });
    expect(worst(chat.faults)).toEqual([]);
  }, 120_000);
});
