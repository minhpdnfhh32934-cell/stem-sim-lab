import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { StumbleState } from '../../game/GameState';
import { ItemDefinitionSchema } from '../item';
import {
  BRACE_FRAME,
  BRACE_HAND_APART,
  BRACE_HAND_INSET,
  BRACE_HANDS_S,
  BRACE_S,
  bracesOn,
  createStumblePose,
  FALL_S,
  fumbleVelocity,
  HIP_SHARE,
  isRoller,
  kickImpulse,
  kickSpeed,
  LIE_TORSO,
  sampleStumble,
  startBrace,
  startFall,
  stepStumble,
  stumbleSlide,
  torsoRoom,
  underFoot,
  yawOf,
} from './stumble';

const SIZE = { eyeHeight: 1.6, height: 1.7 };
const FEET: Vec3 = [0, 0, 0];
const H = 1 / 60;

/** The view's pitch a stumble's pose draws from a level look (as WorldRenderer turns it). */
const viewOf = (p: { look: number; hold: number; dip: number }) => p.look * p.hold + p.dip;

/** Every frame's pose of a stumble from start to end. */
function frames(stumble: StumbleState) {
  const out: ReturnType<typeof createStumblePose>[] = [];
  do {
    out.push({
      ...sampleStumble(stumble, FEET, SIZE, createStumblePose()),
    });
  } while (stepStumble(stumble, H));
  out.push({ ...sampleStumble(stumble, FEET, SIZE, createStumblePose()) });
  return out;
}

const item = (data: object) =>
  ItemDefinitionSchema.parse({ id: 'x', displayName: 'X', category: 'equipment', ...data });

describe('a brace on a bench run into', () => {
  // A bench ahead (−z), its edge 0.31 m before the feet, its top 0.9 m up.
  const brace = () => startBrace('lab/bench', 4.5, [0, 0.9, -0.31], [0, 0, 1]);

  it('faces into the bench and lasts BRACE_S', () => {
    const b = brace();
    expect(b.facing).toBeCloseTo(0, 9); // forward (−sin 0, −cos 0) = −z: into the bench
    const all = frames(b);
    expect(all.length).toBeCloseTo(BRACE_S / H, -1);
  });

  it('pitches forward, the palms on the top, the view down at them, then stands straight', () => {
    const all = frames(brace());
    const deepest = all.reduce((m, p) => (p.bow > m.bow ? p : m));
    expect(deepest.bow).toBeGreaterThan(0.4);
    expect(deepest.eyeForward).toBeGreaterThan(0.15);
    expect(deepest.eyeUp).toBeLessThan(-0.05);
    // The palms are down by BRACE_HANDS_S, flat on the top, either side of the bench's edge point.
    const pressed = all[Math.ceil(BRACE_HANDS_S / H) + 1];
    expect(pressed?.handWeight).toBe(1);
    expect(pressed?.handL[1]).toBe(0.9);
    expect(pressed?.handL[2]).toBeCloseTo(-0.31 - BRACE_HAND_INSET, 9); // the arms out
    expect(pressed?.handL[0]).toBeCloseTo(-BRACE_HAND_APART, 9);
    expect(pressed?.handR[0]).toBeCloseTo(BRACE_HAND_APART, 9);
    // Braced, the view looks down at the palms, BRACE_FRAME over them: in sight, whatever the
    // look before (the 70° view's lower edge is 0.61 rad under its middle). Level, they were far
    // below it (owner, 2026-12-10: "no palms").
    const held = all[Math.round(0.5 / H)]!;
    expect(held.phase).toBe('braced');
    expect(held.hold).toBe(1);
    const ahead = -held.handL[2] - held.eyeForward;
    const below = SIZE.eyeHeight + held.eyeUp - held.handL[1];
    const palms = -Math.atan2(below, ahead);
    expect(palms).toBeLessThan(-0.61); // out of a level view
    expect(viewOf(held)).toBeLessThan(-0.6);
    expect(viewOf(held) - palms).toBeCloseTo(BRACE_FRAME, 9);
    const end = all[all.length - 1];
    expect(end?.bow).toBeCloseTo(0, 6);
    expect(end?.eyeForward).toBeCloseTo(0, 6);
    expect(end?.eyeUp).toBeCloseTo(0, 6);
    expect(end?.handWeight).toBe(0);
    expect(end?.hold).toBe(0); // the player's own view again
    expect(end?.phase).toBe('stand');
  });

  it('moves the view continuously: the head goes on no faster than it ran', () => {
    const all = frames(brace());
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1];
      const b = all[i];
      if (!a || !b) continue;
      const moved = Math.hypot(b.eyeForward - a.eyeForward, b.eyeUp - a.eyeUp);
      expect(moved / H).toBeLessThan(4.5); // the feet stop at the bench, the head carries on
      expect(Math.abs(viewOf(b) - viewOf(a)) / H).toBeLessThan(4.5); // a nod, rad/s
    }
  });

  it('a top between 0.55 and 1.25 m is braced on; a low step or a high shelf is not', () => {
    expect(bracesOn(0.9)).toBe(true);
    expect(bracesOn(0.45)).toBe(false);
    expect(bracesOn(1.6)).toBe(false);
  });

  it('stops at the bench (no slide); a fall slides on, braking hard', () => {
    expect(stumbleSlide(brace(), 0)).toBe(0);
    const fall = startFall('lab/ball', 4.5, 0, 1.2);
    expect(stumbleSlide(fall, 0)).toBe(4.5);
    expect(stumbleSlide(fall, 0.1)).toBeLessThan(4.5);
    expect(stumbleSlide(fall, 0.4)).toBe(0);
  });
});

describe('a fall after slipping on a small round object', () => {
  it('tilts the view back to the ceiling, lies a moment, props up on the hands, stands', () => {
    const all = frames(startFall('lab/ball', 4.5, 0, 1.2));
    expect(all.length).toBeCloseTo(FALL_S / H, -1);
    const at = (s: number) => all[Math.round(s / H)] ?? all[0];
    // Down: lying on the back, the eye near the floor, behind where the feet were, the view up.
    const down = at(1);
    expect(down?.phase).toBe('down');
    expect(down?.torso).toBeCloseTo(LIE_TORSO, 6);
    expect(SIZE.eyeHeight + (down?.eyeUp ?? 0)).toBeLessThan(0.3);
    expect(down?.eyeForward).toBeLessThan(-0.6);
    expect(down?.hold).toBe(1);
    expect(down?.look).toBeGreaterThan(1); // the ceiling
    expect(down?.handWeight).toBe(1); // palms on the floor
    expect(down?.handL[1]).toBeCloseTo(0.03, 9);
    // Propped up on the hands behind, sitting.
    const prop = at(2.35);
    expect(prop?.torso).toBeCloseTo(0.5, 2);
    expect(prop?.handWeight).toBe(1);
    // Up, as before.
    const end = all[all.length - 1];
    expect(end?.eyeUp).toBeCloseTo(0, 6);
    expect(end?.eyeForward).toBeCloseTo(0, 6);
    expect(end?.hold).toBe(0);
    expect(end?.handWeight).toBe(0);
    expect(end?.hipY).toBeCloseTo(HIP_SHARE * SIZE.height, 6);
  });

  it('falls faster and faster (gravity) and moves continuously, never popping', () => {
    const all = frames(startFall('lab/ball', 4.5, 0, 1.2));
    let previousDrop = 0;
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1];
      const b = all[i];
      if (!a || !b) continue;
      const moved = Math.hypot(b.eyeForward - a.eyeForward, b.eyeUp - a.eyeUp);
      expect(moved / H).toBeLessThan(7); // a fall from eye height lands at ≈ 5.6 m/s
      expect(Math.abs(b.look * b.hold - a.look * a.hold)).toBeLessThan(0.12);
      const t = i * H;
      if (t > 0.2 && t < 0.6) {
        const drop = a.eyeUp - b.eyeUp;
        expect(drop).toBeGreaterThan(previousDrop - 1e-9);
        previousDrop = drop;
      }
    }
  });

  it('a wall close behind leaves the body sitting against it, the eye not through the wall', () => {
    const all = frames(startFall('lab/ball', 4.5, 0, 0.5));
    const down = all[Math.round(1 / H)];
    expect(down?.torso).toBeLessThan(0.6);
    expect(down?.eyeForward).toBeGreaterThanOrEqual(-0.5 - 1e-9); // the room behind: 0.5 m
    expect(SIZE.eyeHeight + (down?.eyeUp ?? 0)).toBeGreaterThan(0.6); // sitting, not lying
    expect(torsoRoom(1.2, 0.7)).toBe(LIE_TORSO);
    expect(torsoRoom(0.1, 0.7)).toBeGreaterThan(0.19);
  });

  it('turns with the way it ran: palms either side of the hips', () => {
    const fall = startFall(null, 4.5, Math.PI / 2, 1.2); // running towards −x
    fall.t = 1;
    const pose = sampleStumble(fall, [2, 0, 3], SIZE, createStumblePose());
    // Behind is +x: the hips are back that way, the palms either side (along z).
    const mid = (pose.handL[0] + pose.handR[0]) / 2;
    expect(mid).toBeGreaterThan(2);
    expect(pose.handL[2]).toBeGreaterThan(3); // the left hand to the runner's left (+z)
    expect(pose.handR[2]).toBeLessThan(3);
    expect(yawOf(-1, 0)).toBeCloseTo(Math.PI / 2, 9);
  });
});

describe('objects underfoot', () => {
  it('small round free objects slip; glassware, boxes and large balls do not', () => {
    const ball = item({
      physical: { massKg: 0.03, body: 'dynamic' },
      visual: { shape: 'sphere', size: [0.02, 0.02, 0.02], color: '#cccccc' },
    });
    const mass = item({
      physical: { massKg: 0.5, body: 'dynamic' },
      visual: { shape: 'cylinder', size: [0.05, 0.06, 0.05], color: '#cccccc' },
    });
    const box = item({
      physical: { massKg: 0.2, body: 'dynamic' },
      visual: { shape: 'box', size: [0.05, 0.05, 0.05], color: '#cccccc' },
    });
    const beaker = item({
      physical: { massKg: 0.1, body: 'dynamic', handling: 'upright' },
      visual: { shape: 'cylinder', size: [0.07, 0.09, 0.07], color: '#cccccc' },
    });
    const big = item({
      physical: { massKg: 0.4, body: 'dynamic' },
      visual: { shape: 'sphere', size: [0.22, 0.22, 0.22], color: '#cccccc' },
    });
    const fixed = item({
      physical: { massKg: 1 },
      visual: { shape: 'sphere', size: [0.05, 0.05, 0.05], color: '#cccccc' },
    });
    expect(isRoller(ball)).toBe(true);
    expect(isRoller(mass)).toBe(true);
    expect(isRoller(box)).toBe(false);
    expect(isRoller(beaker)).toBe(false);
    expect(isRoller(big)).toBe(false);
    expect(isRoller(fixed)).toBe(false);
  });

  it('is under the foot when touching the capsule’s bottom, not on a bench or away', () => {
    const radius = 0.3;
    // A 2 cm ball on the floor, just touching the capsule's bottom sphere.
    const touch = Math.sqrt((radius + 0.01) ** 2 - (radius - 0.01) ** 2);
    expect(underFoot([0, 0, 0], radius, 1.7, [0, 0.01, -touch], 0.01)).toBe(true);
    expect(underFoot([0, 0, 0], radius, 1.7, [0, 0.01, -touch - 0.1], 0.01)).toBe(false);
    expect(underFoot([0, 0, 0], radius, 1.7, [0, 0.91, -0.3], 0.01)).toBe(false); // on a bench
  });

  it('pushes at walking pace, kicks harder running; the impulse only makes up the difference', () => {
    expect(kickSpeed(2.2, false)).toBe(2.2);
    expect(kickSpeed(4.5, true)).toBeCloseTo(5.85, 9);
    expect(kickImpulse(0.03, 0, 2.2)).toBeCloseTo(0.066, 9);
    expect(kickImpulse(0.03, 3, 2.2)).toBe(0); // already going away faster
  });

  it('a light held object flies on out of the hand; a heavy one drops beside', () => {
    const light = fumbleVelocity(0.2, 0, 4.5, [0, 0, 0]);
    expect(light[2]).toBeLessThan(-2); // on, the way it ran (−z)
    expect(light[1]).toBeGreaterThan(0);
    const heavy = fumbleVelocity(2, 0, 4.5, [0, 0, 0]);
    expect(Math.hypot(heavy[0], heavy[2])).toBeLessThan(1);
    expect(heavy[0]).toBeGreaterThan(0); // to the right (+x)
    expect(heavy[1]).toBe(0);
  });
});
