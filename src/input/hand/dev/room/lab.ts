import RAPIER from '@dimforge/rapier3d-compat';
import { constant } from '@/core/constants';
import { ROOM } from './space';

/** A thing on the bench. Sizes in metres. */
export type Thing = { id: string; at: readonly [number, number, number] } & (
  | { shape: 'cube'; side: number }
  | { shape: 'ball'; radius: number }
  /** A round open vessel. */
  | { shape: 'beaker'; radius: number; height: number }
);

const CUBE = 0.075;
const WALL = 0.004;

export const THINGS: readonly Thing[] = [
  { id: 'cube1', shape: 'cube', side: CUBE, at: [-0.3, CUBE / 2, 0.02] },
  { id: 'cube2', shape: 'cube', side: CUBE, at: [-0.14, CUBE / 2, -0.12] },
  { id: 'cube3', shape: 'cube', side: CUBE, at: [-0.4, CUBE / 2, -0.2] },
  { id: 'ball', shape: 'ball', radius: 0.036, at: [0.1, 0.036, 0.04] },
  { id: 'beaker', shape: 'beaker', radius: 0.05, height: 0.12, at: [0.14, 0.06, -0.24] },
];

/** The open box the ball goes into; it does not move. */
export const BOX = { x: 0.42, z: -0.1, side: 0.24, height: 0.08, wall: 0.012 } as const;
export const WALLS = [-1, 1].flatMap((s) => [
  { x: BOX.x + (s * BOX.side) / 2, z: BOX.z, w: BOX.wall, d: BOX.side + BOX.wall },
  { x: BOX.x, z: BOX.z + (s * BOX.side) / 2, w: BOX.side - BOX.wall, d: BOX.wall },
]);

export const GOALS = ['lift', 'stack', 'box', 'both'] as const;
export type Goal = (typeof GOALS)[number];

export interface RoomHand {
  x: number;
  y: number;
  z: number;
  grip: boolean;
  /** Perhaps the other hand: it takes nothing, but keeps what it holds. */
  unsure?: boolean;
}

/** One step of the physics (s), as in SimLab 3D. */
export const STEP = 1 / 60;
/** How near the grip must come to a thing's surface (m). */
const GRAB = 0.06;
/** A distance in depth, the hardest to judge on a flat screen, counts for this much of itself. */
const DEPTH_WEIGHT = 0.5;
/** A hand that closes just before it arrives still takes hold (s). */
const LATE = 0.2;
/** A held thing closes its gap to the hand at this rate (1/s), at most this fast (m/s). */
const CHASE = 30;
const CHASE_MAX = 6;
const THROW_MAX = 2.5;
const UPRIGHT = 10;

const radiusOf = (t: Thing) => (t.shape === 'cube' ? t.side / 2 : t.radius);

interface Held {
  body: RAPIER.RigidBody;
  thing: Thing;
  offset: [number, number, number];
}

let engine: Promise<void> | null = null;

/** The bench with its things under gravity, and up to two hands and a mouse that can carry them. */
export async function createLab() {
  // Once: a second load under way would swap the engine under the first lab.
  await (engine ??= RAPIER.init());
  const world = new RAPIER.World({ x: 0, y: -constant('gn').value, z: 0 });
  world.timestep = STEP;

  const fixed = (hx: number, hy: number, hz: number, x: number, y: number, z: number) =>
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z));
  fixed(ROOM.bench.width / 2, 0.05, ROOM.bench.depth / 2, 0, -0.05, ROOM.bench.z);
  for (const w of WALLS) fixed(w.w / 2, BOX.height / 2, w.d / 2, w.x, BOX.height / 2, w.z);

  const items = THINGS.map((thing) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true));
    const add = (c: RAPIER.ColliderDesc) =>
      world.createCollider(c.setDensity(400).setFriction(0.8), body);
    if (thing.shape === 'cube') {
      add(RAPIER.ColliderDesc.cuboid(thing.side / 2, thing.side / 2, thing.side / 2));
    } else if (thing.shape === 'ball') {
      add(RAPIER.ColliderDesc.ball(thing.radius));
      body.setAngularDamping(2);
    } else {
      const { radius, height } = thing;
      add(RAPIER.ColliderDesc.cylinder(WALL / 2, radius).setTranslation(0, (WALL - height) / 2, 0));
      const sides = 12;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * 2 * Math.PI;
        add(
          RAPIER.ColliderDesc.cuboid(radius * Math.tan(Math.PI / sides), height / 2, WALL / 2)
            .setTranslation(radius * Math.sin(a), 0, radius * Math.cos(a))
            .setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }),
        );
      }
    }
    return { thing, body };
  });

  const held: (Held | null)[] = [null, null, null];
  const closing = [Infinity, Infinity, Infinity];
  const wasGripping = [false, false, false];
  const done = new Set<Goal>();

  const letGo = (i: number): void => {
    const h = held[i];
    if (!h) return;
    held[i] = null;
    h.body.setGravityScale(1, true);
    const v = h.body.linvel();
    const k = Math.min(1, THROW_MAX / (Math.hypot(v.x, v.y, v.z) || 1));
    h.body.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
  };

  const putBack = ({ body, thing }: (typeof items)[number]): void => {
    const [x, y, z] = thing.at;
    body.setTranslation({ x, y, z }, true);
    body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  };
  items.forEach(putBack);

  /** What the hand would take now: the nearest free thing in reach. */
  const inReach = (hand: RoomHand) => {
    let best: (typeof items)[number] | null = null;
    let least = GRAB;
    for (const item of items) {
      if (held.some((h) => h?.body === item.body)) continue;
      const p = item.body.translation();
      const gap =
        Math.hypot(p.x - hand.x, p.y - hand.y, (p.z - hand.z) * DEPTH_WEIGHT) -
        radiusOf(item.thing);
      if (gap < least) {
        least = gap;
        best = item;
      }
    }
    return best;
  };

  const carry = ({ body, offset }: Held, hand: RoomHand): void => {
    const p = body.translation();
    const gap = [
      hand.x + offset[0] - p.x,
      hand.y + offset[1] - p.y,
      hand.z + offset[2] - p.z,
    ] as const;
    const k = Math.min(CHASE, CHASE_MAX / (Math.hypot(...gap) || 1));
    body.setLinvel({ x: gap[0] * k, y: gap[1] * k, z: gap[2] * k }, true);
    // Upright again: turn its own "up" towards the room's.
    const q = body.rotation();
    const ux = 2 * (q.x * q.y - q.w * q.z);
    const uz = 2 * (q.y * q.z + q.w * q.x);
    body.setAngvel({ x: -uz * UPRIGHT, y: 0, z: ux * UPRIGHT }, true);
  };

  const check = (): void => {
    const free = items.filter((i) => !held.some((h) => h?.body === i.body));
    const still = (b: RAPIER.RigidBody) => {
      const v = b.linvel();
      return Math.hypot(v.x, v.y, v.z) < 0.05;
    };
    if (held.some((h) => h && h.body.translation().y > 0.2)) done.add('lift');
    if (held.filter(Boolean).length >= 2) done.add('both');
    const cubes = free.filter((i) => i.thing.shape === 'cube' && still(i.body));
    const on = (a: RAPIER.RigidBody, b: RAPIER.RigidBody) => {
      const [p, q] = [a.translation(), b.translation()];
      return Math.abs(p.y - q.y - CUBE) < 0.01 && Math.hypot(p.x - q.x, p.z - q.z) < CUBE / 2;
    };
    if (cubes.some((a) => cubes.some((b) => on(a.body, b.body)))) done.add('stack');
    for (const { thing, body } of free) {
      const p = body.translation();
      const inside = Math.max(Math.abs(p.x - BOX.x), Math.abs(p.z - BOX.z)) < BOX.side / 2;
      if (thing.shape === 'ball' && inside && p.y < BOX.height) done.add('box');
    }
  };

  return {
    items,
    done: done as ReadonlySet<Goal>,
    /** What each hand holds. */
    held: (i: number): string | null => held[i]?.thing.id ?? null,
    inReach: (hand: RoomHand): string | null => inReach(hand)?.thing.id ?? null,
    /** One `STEP` with the hands where they are now (null: out of view, it lets go). */
    step(hands: readonly (RoomHand | null)[]): void {
      for (let i = 0; i < held.length; i++) {
        const hand = hands[i];
        if (!hand?.grip) {
          letGo(i);
          closing[i] = Infinity;
          wasGripping[i] = false;
          continue;
        }
        closing[i] = wasGripping[i] ? (closing[i] ?? Infinity) + STEP : 0;
        wasGripping[i] = true;
        if (!held[i] && !hand.unsure && (closing[i] ?? Infinity) <= LATE) {
          const item = inReach(hand);
          if (item) {
            const p = item.body.translation();
            held[i] = { ...item, offset: [p.x - hand.x, p.y - hand.y, p.z - hand.z] };
            item.body.setGravityScale(0, true);
          }
        }
        const h = held[i];
        if (h) carry(h, hand);
      }
      world.step();
      for (const item of items) if (item.body.translation().y < -0.7) putBack(item);
      check();
    },
    reset(): void {
      held.forEach((_, i) => {
        letGo(i);
      });
      // A hand still closed takes nothing until it opens.
      closing.fill(Infinity);
      items.forEach(putBack);
      done.clear();
    },
    dispose(): void {
      world.free();
    },
  };
}

export type Lab = Awaited<ReturnType<typeof createLab>>;
