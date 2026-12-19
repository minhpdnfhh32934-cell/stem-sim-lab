import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOX, createLab, STEP, type Lab, type RoomHand } from './lab';
import { REACH, ROOM } from './space';

let lab: Lab;
const hands: (RoomHand | null)[] = [null, null, null];
const eye = new THREE.Vector3(...ROOM.eye);

beforeEach(async () => {
  hands.fill(null);
  lab = await createLab();
});
afterEach(() => {
  lab.dispose();
});

type Place = { x: number; y: number; z: number };

const run = (seconds: number) => {
  for (let t = 0; t < seconds - STEP / 2; t += STEP) lab.step(hands);
};
const at = (id: string): Place => {
  const item = lab.items.find((i) => i.thing.id === id);
  if (!item) throw new Error(id);
  return { ...item.body.translation() };
};
/** A hand whose line of sight goes through a place in the room. */
const toward = (to: Place, grip: boolean, over: Partial<RoomHand> = {}): RoomHand => ({
  ray: new THREE.Ray(eye, new THREE.Vector3().copy(to).sub(eye).normalize()),
  depth: 0.75,
  grip,
  ...over,
});
/** Hand `i` glides from one place to the other in `seconds`. */
const glide = (
  i: number,
  from: Place,
  to: Place,
  grip: boolean,
  seconds = 1,
  over: Partial<RoomHand> = {},
) => {
  const n = Math.round(seconds / STEP);
  for (let k = 1; k <= n; k++) {
    const p = new THREE.Vector3().copy(from).lerp(to, k / n);
    hands[i] = toward(p, grip, over);
    lab.step(hands);
  }
};
/** Hand `i` points at a place, then opens or closes there. */
const point = (i: number, to: Place, grip: boolean, over: Partial<RoomHand> = {}) => {
  hands[i] = toward(to, hands[i]?.grip ?? false, over);
  run(0.1);
  hands[i] = toward(to, grip, over);
  run(0.1);
};
const high = (p: Place, y = 0.3): Place => ({ ...p, y });

describe('the bench of the hand test room', () => {
  it('things stay where they are put', () => {
    const before = lab.items.map((i) => ({ ...i.body.translation() }));
    run(3);
    lab.items.forEach((item, k) => {
      const [p, q] = [item.body.translation(), before[k]];
      expect(Math.hypot(p.x - (q?.x ?? 9), p.y - (q?.y ?? 9), p.z - (q?.z ?? 9))).toBeLessThan(
        0.005,
      );
    });
    expect(lab.done.size).toBe(0);
  });

  it('a hand takes what it points at, also from beside it, whatever its depth', () => {
    for (const { id } of lab.items.map((i) => i.thing))
      for (const depth of [0.4, 0.9]) {
        const p = at(id);
        point(0, { ...p, x: p.x + 0.07 }, false, { depth });
        expect(lab.view(0)).toMatchObject({ state: 'near', thing: { id } });
        point(0, { ...p, x: p.x + 0.07 }, true, { depth });
        expect(lab.held(0)).toBe(id);
        expect(lab.view(0)?.state).toBe('holds');
        lab.reset();
        hands[0] = null;
        run(0.5);
      }
    expect(lab.counts).toEqual({ taken: 10, missed: 0, lost: 0 });
  });

  it('lifts a cube and puts it on another one that is farther away', () => {
    const [cube, below] = [at('cube1'), at('cube2')];
    point(0, cube, true);
    glide(0, cube, high(cube), true);
    expect([...lab.done]).toEqual(['lift']);
    const top = high(below, below.y + 0.08);
    glide(0, high(cube), top, true);
    run(0.5);
    expect(lab.done.has('stack')).toBe(false);
    hands[0] = toward(top, false);
    run(1);
    expect(lab.held(0)).toBeNull();
    expect(lab.done.has('stack')).toBe(true);
    // And the one on top comes off again.
    point(0, at('cube1'), true);
    expect(lab.held(0)).toBe('cube1');
  });

  it('drops the ball into the box and takes it out again', () => {
    const inside = { x: BOX.x, y: 0.1, z: BOX.z };
    point(1, at('ball'), true);
    glide(1, at('ball'), inside, true, 1.5);
    run(0.5);
    expect(lab.done.has('box')).toBe(false);
    hands[1] = toward(inside, false);
    run(1.5);
    expect(lab.done.has('box')).toBe(true);
    point(1, at('ball'), true);
    expect(lab.held(1)).toBe('ball');
    glide(1, inside, { x: 0, y: 0.04, z: 0 }, true, 1.5);
    run(0.3);
    expect(at('ball').x).toBeCloseTo(0, 1);
  });

  it('a thing held low follows the hand along the bench, over the box, never out of reach', () => {
    point(0, at('cube1'), true);
    const places: Place[] = [
      { x: -0.5, y: 0.04, z: 0.1 },
      { x: 0.5, y: 0.04, z: 0.1 },
      { x: 0.5, y: 0.04, z: -0.1 },
      { x: 3, y: -1, z: 0.3 },
      { x: 0, y: 3, z: -2 },
      { x: -3, y: 0.04, z: -0.1 },
    ];
    let from = at('cube1');
    for (const to of places) {
      glide(0, from, to, true, 0.7);
      run(0.5);
      const p = at('cube1');
      expect(Math.abs(p.x)).toBeLessThanOrEqual(REACH.x + 0.01);
      expect(p.y).toBeGreaterThan(0.03);
      expect(p.y).toBeLessThanOrEqual(REACH.top + 0.01);
      expect(p.z).toBeGreaterThanOrEqual(REACH.far - 0.01);
      expect(p.z).toBeLessThanOrEqual(REACH.near + 0.01);
      from = to;
    }
    expect(lab.held(0)).toBe('cube1');
  });

  it('moves the held thing away as the hand nears the camera, but not for a shake', () => {
    const cube = at('cube1');
    point(0, cube, true, { depth: 0.8 });
    // The closing fingers changed the reading: that is no move.
    hands[0] = toward(high(cube, 0.4), true, { depth: 0.75 });
    run(0.5);
    const before = at('cube1').z;
    expect(before).toBeCloseTo(cube.z, 2);
    hands[0] = toward(high(cube, 0.4), true, { depth: 0.73 });
    run(0.5);
    expect(at('cube1').z).toBeCloseTo(before, 3);
    hands[0] = toward(high(cube, 0.4), true, { depth: 0.55 });
    run(0.5);
    expect(at('cube1').z).toBeCloseTo(before - 0.17, 2);
  });

  it('a closed hand picks nothing up on its way, but takes the thing it waits at', () => {
    const cube = at('cube1');
    point(0, { x: -0.55, y: 0.04, z: 0.12 }, true);
    run(0.3);
    glide(0, { x: -0.55, y: 0.04, z: 0.12 }, { x: 0.3, y: 0.04, z: 0.02 }, true, 1);
    expect(lab.held(0)).toBeNull();
    expect(lab.view(0)?.state).toBe('empty');
    glide(0, { x: 0.3, y: 0.04, z: 0.1 }, cube, true, 0.5);
    run(0.3);
    expect(lab.held(0)).toBe('cube1');
  });

  it('a hand that closes just before it arrives takes hold', () => {
    const cube = at('cube1');
    hands[0] = toward({ ...cube, x: cube.x - 0.15 }, false);
    run(0.2);
    glide(0, { ...cube, x: cube.x - 0.15 }, cube, true, 0.2);
    expect(lab.held(0)).toBe('cube1');
  });

  it('what a lost hand held falls straight down, what an open hand swings is thrown', () => {
    const cube = at('cube1');
    const swing = (end: RoomHand | null, seconds: number) => {
      point(0, cube, true);
      glide(0, cube, high(cube), true, 0.5);
      glide(0, high(cube), { x: 0.2, y: 0.3, z: cube.z }, true, 0.3);
      const x = at('cube1').x;
      hands[0] = end;
      run(seconds);
      return at('cube1').x - x;
    };
    // Measured while it falls (from 0.25 m to 0.1 m in 0.2 s): where it lands, Rapier 0.21 lets it slide
    // off what is below, which says nothing about a throw.
    expect(Math.abs(swing(null, 0.2))).toBeLessThan(0.005);
    expect(lab.counts.lost).toBe(1);
    lab.reset();
    run(0.5);
    expect(swing(toward(high(cube), false), 1)).toBeGreaterThan(0.1);
    expect(lab.counts.lost).toBe(1);
  });

  it('a thing in one hand is not for the other, until that hand lets go', () => {
    const cube = at('cube1');
    point(0, cube, true);
    point(1, at('cube1'), true);
    expect(lab.held(1)).toBeNull();
    expect(lab.view(1)?.state).toBe('taken');
    run(0.5);
    hands[0] = toward(cube, false);
    lab.step(hands);
    expect([lab.held(0), lab.held(1)]).toEqual([null, 'cube1']);
    point(0, at('ball'), true);
    expect([lab.held(0), lab.held(1)]).toEqual(['ball', 'cube1']);
    expect(lab.done.has('both')).toBe(true);
  });

  it('a hand that may be the other one takes nothing, but keeps what it holds', () => {
    const cube = at('cube1');
    point(0, cube, true, { unsure: true });
    run(0.5);
    expect(lab.held(0)).toBeNull();
    run(0.1);
    hands[0] = toward(cube, true);
    run(0.3);
    expect(lab.held(0)).toBe('cube1');
    hands[0] = toward(cube, true, { unsure: true });
    run(0.5);
    expect(lab.held(0)).toBe('cube1');
  });

  it('nothing thrown leaves the part of the bench in reach', () => {
    const ball = at('ball');
    point(0, ball, true);
    glide(0, ball, high(ball), true, 0.4);
    glide(0, high(ball), { x: -1.5, y: 0.3, z: ball.z }, true, 0.3);
    hands[0] = toward({ x: -1.5, y: 0.3, z: ball.z }, false);
    run(3);
    expect(at('ball').y).toBeGreaterThan(0.03);
    expect(at('ball').x).toBeGreaterThan(-0.66);
  });

  it('reset puts everything back, and a hand still closed must open first', () => {
    const cube = at('cube1');
    point(0, cube, true);
    glide(0, cube, high(cube), true);
    lab.reset();
    hands[0] = toward(cube, true);
    run(0.6);
    expect(lab.held(0)).toBeNull();
    expect(at('cube1').y).toBeCloseTo(0.0375, 2);
    expect(lab.done.size).toBe(0);
    point(0, cube, false);
    expect(lab.counts.missed).toBe(0);
    point(0, cube, true);
    expect(lab.held(0)).toBe('cube1');
  });
});
