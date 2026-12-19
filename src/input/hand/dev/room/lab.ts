import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { constant } from '@/core/constants';
import { atDepth, overBench, REACH, ROOM } from './space';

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

/** A hand as the camera reads it: a line of sight, a depth that only tells changes, and a grip. */
export interface RoomHand {
  ray: THREE.Ray;
  /** Larger: nearer to the person (m over the bench). */
  depth: number;
  grip: boolean;
  /** Perhaps the other hand: it takes nothing, but keeps what it holds. */
  unsure?: boolean;
}

/**
 * `near`: open, a thing in reach. `empty`: closed on nothing. `taken`: the thing it points at is in
 * another hand.
 */
export type HandState = 'free' | 'near' | 'empty' | 'taken' | 'holds';

/** What the room makes of a hand. */
export interface HandView {
  state: HandState;
  /** The thing it holds or points at. */
  thing: Thing | null;
  /** Where it is drawn. */
  at: THREE.Vector3;
  /** The spot below it: around the thing it would take, or where the held one would land. */
  ring: { x: number; y: number; z: number; radius: number };
}

/** One step of the physics (s), as in SimLab 3D. */
export const STEP = 1 / 60;
/** How far beside a thing a hand may point to take it, and to keep pointing at it (m). */
const GAIN = 0.05;
const KEEP = 0.08;
/** The thing already pointed at stays the one until another is this much nearer (m). */
const STICKY = 0.02;
/** A hand that closes just before it arrives still takes hold (s). */
const LATE = 0.25;
/** So does one closed for longer that waits at the thing this long (s), within this (m). */
const WAIT = 0.2;
const STILL = 0.03;
/** Changes of depth are read from the hand as it is this long (s) after it closed… */
const SETTLE = 0.25;
/** …and the first of them (m) are only the hand's shake, or its way up and down. */
const SHAKE = 0.03;
/** A held thing closes its gap to the hand at this rate (1/s), at most this fast (m/s). */
const CHASE = 30;
const CHASE_MAX = 3;
/** A thing let go slower than this (m/s) is put down, a faster one is thrown, up to this. */
const THROW_MIN = 0.5;
const THROW_MAX = 2;
const UPRIGHT = 10;
/** A held thing floats this high over what is under it (m): it rubs on nothing. */
const CLEAR = 0.006;

const radiusOf = (t: Thing) => (t.shape === 'cube' ? t.side / 2 : t.radius);

interface Item {
  thing: Thing;
  body: RAPIER.RigidBody;
}

/** One hand from step to step. */
const makeSeat = () => ({
  held: null as Item | null,
  target: null as Item | null,
  closed: false,
  /** Since it closed (s). */
  closedFor: 0,
  /** It has held something since it closed. */
  took: false,
  /** After "reset" a closed hand takes nothing until it opens. */
  mustOpen: false,
  /** Where it points near the target, and how long it has (s). */
  rest: new THREE.Vector3(),
  restFor: 0,
  /** Depths of the thing and of the hand at the start of the hold. */
  z: 0,
  depth: 0,
  heldFor: 0,
  view: {
    state: 'free',
    thing: null,
    at: new THREE.Vector3(),
    ring: { x: 0, y: 0, z: 0, radius: 0 },
  } as HandView,
});
type Seat = ReturnType<typeof makeSeat>;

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
  // Walls that are not seen keep everything where it is seen and in reach.
  const edge = 0.06;
  const [side, front, back] = [REACH.x + edge, REACH.near + edge, REACH.far - edge];
  const middle = (front + back) / 2;
  for (const s of [-1, 1]) fixed(0.05, 1, 1, s * (side + 0.05), 1, middle);
  for (const [z, s] of [
    [front, 1],
    [back, -1],
  ] as const)
    fixed(1, 1, 0.05, 0, 1, z + s * 0.05);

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

  const seats = [makeSeat(), makeSeat(), makeSeat()];
  const counts = { taken: 0, missed: 0, lost: 0 };
  /** The camera's hands are counted, not the mouse. */
  const count = (seat: Seat, what: keyof typeof counts) => {
    if (seat !== seats[2]) counts[what]++;
  };
  const done = new Set<Goal>();
  // Reused: nothing is allocated per step.
  const spot = new THREE.Vector3();
  const point = new THREE.Vector3();

  const holderOf = (item: Item) => seats.find((s) => s.held === item);
  const placeOf = (item: Item, out: THREE.Vector3) => out.copy(item.body.translation());

  const letGo = (seat: Seat, thrown: boolean): void => {
    const body = seat.held?.body;
    if (!body) return;
    seat.held = null;
    body.setGravityScale(1, true);
    const v = body.linvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    const k = thrown && speed > THROW_MIN ? Math.min(1, THROW_MAX / speed) : 0;
    body.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
  };

  const putBack = ({ body, thing }: Item): void => {
    const [x, y, z] = thing.at;
    body.setTranslation({ x, y, z }, true);
    body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  };
  items.forEach(putBack);

  /**
   * The thing the person points at: the first one the line of sight goes through, else the nearest
   * one beside it. Depth plays no part, a flat screen does not show it well enough.
   */
  const aimedAt = (ray: THREE.Ray, seat: Seat): Item | null => {
    let best: Item | null = null;
    let least = Infinity;
    for (const item of items) {
      const mine = item === seat.target;
      const gap = ray.distanceToPoint(placeOf(item, spot)) - radiusOf(item.thing);
      if (gap > (mine ? KEEP : GAIN)) continue;
      // Free things first: the one in the other hand only where there is nothing else.
      const taken = holderOf(item) ? 100 : 0;
      const rank =
        taken + (gap <= 0 ? spot.distanceTo(ray.origin) - 10 : gap) - (mine ? STICKY : 0);
      if (rank < least) {
        least = rank;
        best = item;
      }
    }
    return best;
  };

  const take = (seat: Seat, item: Item, hand: RoomHand): void => {
    seat.held = item;
    seat.took = true;
    seat.z = item.body.translation().z;
    seat.depth = hand.depth;
    seat.heldFor = 0;
    item.body.setGravityScale(0, true);
    count(seat, 'taken');
  };

  /** How near to a place to put a thing down the hand must point: there, and to feel it (m). */
  const pull = (ray: THREE.Ray, near: number, far: number) =>
    THREE.MathUtils.clamp((far - ray.distanceToPoint(spot)) / (far - near), 0, 1);

  /** The place where the hand holds the thing, pulled over the box or a cube it points at. */
  const holdAt = ({ held, z }: Seat, ray: THREE.Ray, depth: number): THREE.Vector3 => {
    const thing = held?.thing;
    if (!thing) return point;
    const half = thing.shape === 'beaker' ? thing.height / 2 : radiusOf(thing);
    atDepth(ray, THREE.MathUtils.clamp(z + depth, REACH.far, REACH.near), half + CLEAR, point);

    let most = 0;
    const toward = (near: number, far: number) => {
      const k = pull(ray, near, far);
      if (k <= most) return;
      most = k;
      best.copy(spot);
    };
    if (thing.shape !== 'beaker') {
      spot.set(BOX.x, BOX.height + half + 0.03, BOX.z);
      toward(0.06, 0.12);
    }
    if (thing.shape === 'cube') {
      for (const item of items) {
        if (item === held || item.thing.shape !== 'cube' || holderOf(item)) continue;
        const top = item.body.translation().y + CUBE;
        const covered = items.some((other) => {
          const p = placeOf(other, spot);
          const q = item.body.translation();
          return other !== held && p.y > q.y + CUBE / 2 && Math.hypot(p.x - q.x, p.z - q.z) < CUBE;
        });
        if (covered) continue;
        placeOf(item, spot).y = top + 2 * CLEAR;
        toward(0.03, 0.07);
      }
    }
    if (most > 0) point.lerp(best, most);

    // Over the box's walls, not against them.
    const outside =
      Math.max(Math.abs(point.x - BOX.x), Math.abs(point.z - BOX.z)) - BOX.side / 2 - half;
    const over = THREE.MathUtils.clamp(1 - outside / 0.05, 0, 1);
    point.y = Math.max(point.y, half + CLEAR + over * BOX.height);
    return point;
  };
  const best = new THREE.Vector3();

  const carry = (seat: Seat, hand: RoomHand): void => {
    const body = seat.held?.body;
    if (!body) return;
    seat.heldFor += STEP;
    // The closing fingers change the reading: the hold starts from the closed hand.
    if (seat.heldFor < SETTLE) seat.depth = hand.depth;
    const moved = hand.depth - seat.depth;
    const to = holdAt(seat, hand.ray, Math.sign(moved) * Math.max(0, Math.abs(moved) - SHAKE));
    const gap = to.sub(body.translation());
    body.setLinvel(gap.multiplyScalar(Math.min(CHASE, CHASE_MAX / (gap.length() || 1))), true);
    // Upright again: turn its own "up" towards the room's.
    const q = body.rotation();
    const ux = 2 * (q.x * q.y - q.w * q.z);
    const uz = 2 * (q.y * q.z + q.w * q.x);
    body.setAngvel({ x: -uz * UPRIGHT, y: 0, z: ux * UPRIGHT }, true);
  };

  /** An open hand lets go; returns whether this one is still closed. */
  const closes = (seat: Seat, hand: RoomHand | null | undefined): hand is RoomHand => {
    if (hand?.grip) {
      seat.closedFor = seat.closed ? seat.closedFor + STEP : 0;
      seat.closed = true;
      return true;
    }
    if (!hand && seat.held) count(seat, 'lost');
    if (hand && seat.closed && !seat.took && !seat.mustOpen) count(seat, 'missed');
    // A hand that is lost throws nothing: the thing drops where it is.
    letGo(seat, !!hand);
    seat.closed = false;
    seat.took = false;
    seat.mustOpen = false;
    return false;
  };

  const aim = (seat: Seat, hand: RoomHand): void => {
    const item = aimedAt(hand.ray, seat);
    const at = item ? hand.ray.closestPointToPoint(placeOf(item, spot), point) : point;
    if (item !== seat.target || at.distanceTo(seat.rest) > STILL) {
      seat.rest.copy(at);
      seat.restFor = 0;
    } else seat.restFor += STEP;
    seat.target = item;
    if (!item || !hand.grip || hand.unsure || seat.mustOpen || holderOf(item)) return;
    if (seat.closedFor <= LATE || seat.restFor >= WAIT) take(seat, item, hand);
  };

  /** What is drawn of a hand, after the step. */
  const see = (seat: Seat, hand: RoomHand): void => {
    const { view, held } = seat;
    const item = held ?? seat.target;
    view.thing = item?.thing ?? null;
    if (held) view.state = 'holds';
    else if (item && holderOf(item)) view.state = 'taken';
    else if (hand.grip) view.state = 'empty';
    else view.state = item ? 'near' : 'free';

    if (held) placeOf(held, view.at);
    else if (item) hand.ray.closestPointToPoint(placeOf(item, spot), view.at);
    else overBench(hand.ray, view.at);
    const over = item ? placeOf(item, spot) : view.at;
    const down = new RAPIER.Ray(over, { x: 0, y: -1, z: 0 });
    const hit = world.castRay(down, 2, true, undefined, undefined, undefined, item?.body);
    const { ring } = view;
    ring.x = over.x;
    ring.y = over.y - (hit?.timeOfImpact ?? over.y);
    ring.z = over.z;
    ring.radius = item ? radiusOf(item.thing) * 1.5 : 0.025;
  };

  const check = (): void => {
    const free = items.filter((i) => !holderOf(i));
    const still = (b: RAPIER.RigidBody) => {
      const v = b.linvel();
      return Math.hypot(v.x, v.y, v.z) < 0.05;
    };
    if (seats.some((s) => s.held && s.held.body.translation().y > 0.2)) done.add('lift');
    if (seats.filter((s) => s.held).length >= 2) done.add('both');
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
    /** Of the hands, since the room opened: holds, closings on nothing, and things dropped by a lost hand. */
    counts: counts as Readonly<typeof counts>,
    /** What each hand holds. */
    held: (i: number): string | null => seats[i]?.held?.thing.id ?? null,
    /** How each hand was at the last step. */
    view: (i: number): HandView | undefined => seats[i]?.view,
    /** One `STEP` with the hands where they are now (null: out of view, it lets go). */
    step(hands: readonly (RoomHand | null)[]): void {
      // First those that open, so that the other hand can take the thing over.
      const closed = seats.map((seat, i) => closes(seat, hands[i]));
      seats.forEach((seat, i) => {
        const hand = hands[i];
        if (!hand) {
          seat.target = null;
          return;
        }
        if (!seat.held) aim(seat, hand);
        if (closed[i]) carry(seat, hand);
      });
      world.step();
      for (const item of items) if (item.body.translation().y < -0.7) putBack(item);
      check();
      seats.forEach((seat, i) => {
        const hand = hands[i];
        if (hand) see(seat, hand);
      });
    },
    reset(): void {
      for (const seat of seats) {
        letGo(seat, false);
        seat.mustOpen = seat.closed;
      }
      items.forEach(putBack);
      done.clear();
    },
    dispose(): void {
      world.free();
    },
  };
}

export type Lab = Awaited<ReturnType<typeof createLab>>;
