import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOX, createLab, STEP, type Lab, type RoomHand } from './lab';

let lab: Lab;
const hands: (RoomHand | null)[] = [null, null, null];

beforeEach(async () => {
  hands.fill(null);
  lab = await createLab();
});
afterEach(() => {
  lab.dispose();
});

const run = (seconds: number) => {
  for (let t = 0; t < seconds; t += STEP) lab.step(hands);
};
const at = (id: string) => {
  const item = lab.items.find((i) => i.thing.id === id);
  if (!item) throw new Error(id);
  return item.body.translation();
};
/** Hand `i` glides to a place at a person's pace, opening or closing only once there. */
const move = (i: number, to: { x: number; y: number; z: number }, grip: boolean) => {
  const from = hands[i] ?? { ...to, grip: false };
  for (let k = 1; k <= 40; k++) {
    const mix = (a: number, b: number) => a + ((b - a) * k) / 40;
    hands[i] = {
      x: mix(from.x, to.x),
      y: mix(from.y, to.y),
      z: mix(from.z, to.z),
      grip: from.grip,
    };
    lab.step(hands);
  }
  hands[i] = { ...to, grip };
  run(0.1);
};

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

  it('lifts a cube, puts it on another one and leaves it there', () => {
    move(0, at('cube1'), true);
    expect(lab.held(0)).toBe('cube1');
    const below = { ...at('cube2') };
    move(0, { ...at('cube1'), y: 0.3 }, true);
    expect(at('cube1').y).toBeCloseTo(0.3, 2);
    expect([...lab.done]).toEqual(['lift']);
    move(0, { ...below, y: 0.3 }, true);
    move(0, { ...below, y: below.y + 0.08 }, true);
    expect(lab.done.has('stack')).toBe(false);
    move(0, { ...below, y: below.y + 0.08 }, false);
    run(1);
    expect(lab.held(0)).toBeNull();
    expect(lab.done.has('stack')).toBe(true);
  });

  it('drops the ball into the box', () => {
    move(1, at('ball'), true);
    move(1, { x: BOX.x, y: 0.2, z: BOX.z }, true);
    expect(lab.done.has('box')).toBe(false);
    move(1, { x: BOX.x, y: 0.2, z: BOX.z }, false);
    run(1.5);
    expect(lab.done.has('box')).toBe(true);
  });

  it('two hands hold two things, never the same one', () => {
    move(0, at('cube1'), true);
    move(1, at('cube1'), true);
    expect(lab.held(1)).toBeNull();
    move(1, at('ball'), false);
    move(1, at('ball'), true);
    expect([lab.held(0), lab.held(1)]).toEqual(['cube1', 'ball']);
    expect(lab.done.has('both')).toBe(true);
  });

  it('a closed hand picks nothing up on its way, a hand that leaves the picture lets go', () => {
    move(0, { x: 0.3, y: 0.4, z: 0.1 }, true);
    run(0.5);
    move(0, at('cube1'), true);
    expect(lab.held(0)).toBeNull();
    move(0, at('cube1'), false);
    move(0, at('cube1'), true);
    move(0, { ...at('cube1'), y: 0.3 }, true);
    hands[0] = null;
    run(1);
    expect(lab.held(0)).toBeNull();
    expect(at('cube1').y).toBeLessThan(0.05);
  });

  it('a hand that may be the other one takes nothing, even just after it closed', () => {
    hands[0] = { ...at('cube1'), y: 0.3, grip: true };
    run(0.05);
    hands[0] = { ...at('cube1'), grip: true, unsure: true };
    run(0.1);
    expect(lab.held(0)).toBeNull();
    hands[0] = { ...at('cube1'), grip: false };
    run(0.05);
    hands[0] = { ...at('cube1'), grip: true };
    run(0.05);
    hands[0] = { ...hands[0], unsure: true };
    run(0.5);
    expect(lab.held(0)).toBe('cube1');
  });

  it('a held thing does not go through the bench, and one off the bench comes back', () => {
    move(0, at('beaker'), true);
    expect(lab.held(0)).toBe('beaker');
    move(0, { ...at('beaker'), y: -0.3 }, true);
    run(1);
    expect(at('beaker').y).toBeGreaterThan(0.05);
    move(0, { x: -1.3, y: 0.3, z: 0 }, true);
    expect(at('beaker').x).toBeLessThan(-1);
    move(0, { x: -1.3, y: 0.3, z: 0 }, false);
    run(2);
    expect(at('beaker').x).toBeCloseTo(0.14, 1);
  });

  it('reset puts everything back and clears the goals, even in a closed hand', () => {
    move(0, at('cube1'), true);
    move(0, { ...at('cube1'), y: 0.3 }, true);
    lab.reset();
    run(0.5);
    expect(lab.held(0)).toBeNull();
    expect(at('cube1').y).toBeCloseTo(0.0375, 2);
    expect(lab.done.size).toBe(0);
  });
});
