import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, lookAt, placePlayer } from '../../game/testing';
import {
  HANDLE_HIT_HARD,
  HANDLE_HIT_SOFT,
  nearestSetting,
  snapToNotch,
  strikeSpeed,
  valueNearestRay,
} from './HandleSystem';
import type { BenchView } from './StationSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

const H = 1 / 60;

describe('the nearest value on a track', () => {
  it('is where the view passes nearest the line, none when they run parallel', () => {
    // A track along x at y = 1; the view from (2, 2, 3) looking at (0.5, 1, 0).
    const eye: Vec3 = [2, 2, 3];
    const to: Vec3 = [0.5 - 2, 1 - 2, -3];
    const n = Math.hypot(...to);
    const dir: Vec3 = [to[0] / n, to[1] / n, to[2] / n];
    expect(valueNearestRay([0, 1, 0], [1, 0, 0], eye, dir)).toBeCloseTo(0.5, 9);
    expect(valueNearestRay([0, 1, 0], [1, 0, 0], eye, [1, 0, 0])).toBeNull();
    // An axis a unit's step long (Phase N3: a height along a slope, 2 m a metre): half the value.
    expect(valueNearestRay([0, 1, 0], [2, 0, 0], eye, dir)).toBeCloseTo(0.25, 9);
    expect(valueNearestRay([0, 1, 0], [2, 0, 0], eye, [1, 0, 0])).toBeNull();
  });

  it('snaps to a preset, or to the step grid', () => {
    const presets = [0.4, 0.5, 0.6, 0.7].map((value) => ({ label: `${value}`, value }));
    const gate = { id: 'g', label: 'g', min: 0.4, max: 0.7, presets } as never;
    expect(nearestSetting(gate, 0.53)).toBe(0.5);
    expect(nearestSetting(gate, 0.66)).toBe(0.7);
    const dial = { id: 'h', label: 'h', min: 1, max: 2, step: 0.25, presets: [] } as never;
    expect(nearestSetting(dial, 1.6)).toBe(1.5);
    expect(nearestSetting(dial, 9)).toBe(2);
  });
});

describe('a part striking an end of its track', () => {
  const RANGE = [0, 0.8] as const;

  it('strikes once on arriving, at its speed toward where the hand took it', () => {
    const drag = { atEnd: false };
    expect(strikeSpeed(drag, 0.5, 0.6, 0.6, RANGE, 0.1)).toBeNull(); // between the ends
    expect(strikeSpeed(drag, 0.7, 0.9, 0.8, RANGE, 0.1)).toBeCloseTo(2, 9);
    // Pressed on: no more; nor after a hair's breadth off (3 mm), back on.
    expect(strikeSpeed(drag, 0.8, 1, 0.8, RANGE, 0.1)).toBeNull();
    expect(strikeSpeed(drag, 0.8, 0.797, 0.797, RANGE, 0.1)).toBeNull();
    expect(strikeSpeed(drag, 0.797, 0.9, 0.8, RANGE, 0.1)).toBeNull();
    // Away (1 cm) and back: a new strike; at the low end too.
    expect(strikeSpeed(drag, 0.8, 0.79, 0.79, RANGE, 0.1)).toBeNull();
    expect(strikeSpeed(drag, 0.79, 0.81, 0.8, RANGE, 0.1)).toBeCloseTo(0.2, 9);
    expect(strikeSpeed(drag, 0.8, 0.4, 0.4, RANGE, 0.1)).toBeNull();
    expect(strikeSpeed(drag, 0.05, -0.05, 0, RANGE, 0.05)).toBeCloseTo(2, 9);
  });

  it('is faster the further the hand goes in the same time, or the same way in less', () => {
    const at = (before: number, wanted: number, dt: number) =>
      strikeSpeed({ atEnd: false }, before, wanted, Math.min(wanted, 0.8), RANGE, dt);
    expect(at(0.7, 0.9, 0.1)).toBeCloseTo(2, 9);
    expect(at(0.6, 1, 0.1)).toBeCloseTo(4, 9);
    expect(at(0.7, 0.9, 0.05)).toBeCloseTo(4, 9);
    expect(at(0.7, 0.9, 0)).toBeNull(); // no time passed: no speed to tell
  });
});

/** The air track by hand (Phase N2): its station and pieces in the Physics Lab. */
const TRACK = 'physics-lab/newton';
const GLIDER = 'physics-lab/newton-glider';
const GATE_B = 'physics-lab/newton-gate-b';
/** Every piece RUN waits for, from the hall's cabinets. */
const ASSEMBLY = [
  'foot',
  'blower',
  'hose',
  'glider',
  'pulley',
  'string',
  'gate-a',
  'gate-b',
  'timer',
];
/** Where the desk stood, north of the track; by the launcher's end of the bench. */
const AT_TABLE: Vec3 = [19, 0, -5.1];
/** The way from the north wall's cabinets to the track, clear of the hall's stations. */
const FROM_CABINETS: readonly Vec3[] = [[19, 0, -10.2], AT_TABLE];
const BY_LAUNCHER: Vec3 = [20.3, 0, -4.1];

/** The Physics Lab, the air track assembled by hand, x_B set; the player by its launcher end. */
async function atTheAirTrack(stand: Vec3 = BY_LAUNCHER) {
  const { game } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  basesAsBefore(game); // the N7a bases where they stood before
  await game.scenes.load('physics-lab');
  frames(game, 60);
  for (const piece of ASSEMBLY) {
    takeFromShelf(game, `physics-lab/newton-${piece}`);
    walk(game, FROM_CABINETS);
    expect(actToEnd(game, TRACK, 'attach'), piece).toBe(true);
    frames(game, 6);
  }
  expect(game.stations.slideByHand(GATE_B, 'slide', 0.6)).toBe(true);
  placePlayer(game, stand);
  frames(game, 12); // standing where physics leaves the player, before looking
  const blocked: string[] = [];
  game.events.subscribe('ActionBlocked', (e: GameEvents['ActionBlocked']) =>
    blocked.push(e.reason),
  );
  const view = () => game.stations.view(TRACK) as BenchView;
  return { game, view, blocked };
}

/**
 * Where a part slid `value` m along the track is in the world: from the track's centre, the card's
 * start 0.45 m towards the launcher and `up` m over its centre (the track turned π: its +x is the
 * world's −x).
 */
function partAt(game: Game, value: number, up: number): Vec3 {
  const [x, y, z] = game.world.entity(TRACK)!.pose.position;
  return [x - (-0.45 + value), y + up, z];
}
/** The glider's card, a little over the glider's centre; gate B's upper half. */
const glider = (game: Game, value: number) => partAt(game, value, 0.0745);
const gateB = (game: Game, value: number) => partAt(game, value, 0.07);

function frames(game: Game, n = 2): void {
  for (let i = 0; i < n; i++) game.update(H);
}

describe('sliding apparatus parts by hand (the air track: its fitted pieces, Phase N2)', () => {
  it('drags the glider along its track with the left button held, never past its ends; let go against the launcher, RUN', async () => {
    const { game, view, blocked } = await atTheAirTrack();
    lookAt(game, glider(game, 0));
    frames(game);
    expect(game.interaction.focused?.id).toBe(GLIDER);
    expect(game.interaction.clickAction(GLIDER)?.label).toBe('Drag the Glider');
    game.input.press('throw');
    frames(game, 1);
    expect(game.handles.sliding).toEqual({ entityId: GLIDER, handleId: 'draw' });
    lookAt(game, glider(game, 0.3));
    frames(game);
    expect(view().pose.sample.distance).toBeCloseTo(0.3, 2);
    // Far past its end: it stops at the end of its track.
    lookAt(game, glider(game, 3));
    frames(game);
    expect(view().pose.sample.distance).toBeCloseTo(0.8, 6);
    game.input.release('throw');
    frames(game);
    expect(game.handles.sliding).toBeNull();
    expect(view().pose.sample.distance).toBeCloseTo(0.8, 6); // it stays where it was left
    expect(view().session.state).toBe('configured'); // let go off the launcher: no run
    expect(blocked.at(-1)).toBe('Draw the glider back to its start, then let go.');
    // Back against the launcher and let go: RUN, from the model's start.
    lookAt(game, glider(game, 0.8));
    frames(game);
    game.input.press('throw');
    frames(game, 1);
    lookAt(game, glider(game, -0.5));
    frames(game);
    expect(view().pose.sample.distance).toBe(0);
    game.input.release('throw');
    frames(game, 1);
    expect(view().session.state).toBe('running');
    expect(view().pose.sample.distance).toBeLessThan(0.05);
  });

  it('sets gate B to the presets of x_B, as a dial would, and refuses while a run goes', async () => {
    const { game, view } = await atTheAirTrack([18.6, 0, -5.25]);
    expect(view().session.parameters.gateB).toBe(0.6);
    lookAt(game, gateB(game, 0.6));
    frames(game);
    expect(game.interaction.focused?.id).toBe(GATE_B);
    expect(game.interaction.clickAction(GATE_B)?.label).toBe('Drag the Light gate B');
    game.input.press('throw');
    frames(game, 1);
    lookAt(game, gateB(game, 0.43));
    frames(game);
    expect(view().session.parameters.gateB).toBe(0.4);
    expect(view().pose.parameters.gateB).toBe(0.4);
    game.input.release('throw');
    frames(game);
    // Running: nothing to take (no slide while it runs), the gate stays.
    game.stations.slideByHand(GLIDER, 'draw', 0);
    game.stations.letGo(GLIDER, 'draw');
    expect(view().session.state).toBe('running');
    lookAt(game, gateB(game, 0.4));
    frames(game);
    game.input.press('throw');
    frames(game, 1);
    expect(game.handles.part).toBeNull();
    expect(game.handles.sliding).toBeNull();
    expect(view().session.parameters.gateB).toBe(0.4);
    game.input.release('throw');
  });

  it('takes the left button only while a part is aimed at; E keeps the piece’s own action', async () => {
    const { game } = await atTheAirTrack();
    // On the track, off its parts (its beam between the launcher and the glider): no part.
    lookAt(game, partAt(game, -0.15, 0.02));
    frames(game);
    expect(game.interaction.focused?.id).toBe(TRACK);
    expect(game.handles.part).toBeNull();
    expect(game.interaction.clickAction(TRACK)?.clickOnly).not.toBe(true);
    // On the glider: a left click takes it; E keeps its own action (taking it off).
    lookAt(game, glider(game, 0));
    frames(game);
    expect(game.handles.part?.handle.id).toBe('draw');
    expect(game.interaction.clickAction(GLIDER)?.id).toBe('slide:draw');
    expect(game.interaction.primaryAction(GLIDER)?.id).toBe('detach');
    game.input.press('throw');
    frames(game, 1);
    expect(game.handles.sliding).toEqual({ entityId: GLIDER, handleId: 'draw' });
    expect(game.handles.dragging).toBe(true);
    // Moved off the launcher before it is let go: no run.
    lookAt(game, glider(game, 0.2));
    frames(game);
    game.input.release('throw');
    frames(game);
    expect(game.handles.dragging).toBe(false);
  });

  it('the button let go of and pressed again within one frame takes the part anew, from where it stands', async () => {
    const { game, view } = await atTheAirTrack();
    lookAt(game, glider(game, 0));
    frames(game);
    game.input.press('throw');
    frames(game, 1);
    lookAt(game, glider(game, 0.3));
    frames(game);
    game.input.release('throw');
    game.input.press('throw');
    lookAt(game, glider(game, 0.32));
    frames(game, 1);
    expect(view().pose.sample.distance).toBeCloseTo(0.3, 2);
    lookAt(game, glider(game, 0.42));
    frames(game);
    expect(view().pose.sample.distance).toBeCloseTo(0.4, 2);
  });

  it('tells a strike at an end once, at the hand’s speed; a slow touch is soft, a crawl silent', async () => {
    const { game, view } = await atTheAirTrack();
    const hits: GameEvents['HandleHitLimit'][] = [];
    game.events.subscribe('HandleHitLimit', (e) => hits.push(e));
    // Aimed along the glider's own track (its centre), so the hand's speed is the view's.
    const to = (value: number) => {
      lookAt(game, partAt(game, value, 0.0645));
      frames(game, 1);
    };
    to(0); // the glider at its start
    frames(game);
    game.input.press('throw');
    frames(game, 1);
    expect(game.handles.dragging).toBe(true);
    to(0.5);
    // 0.75 m, then a frame's move toward 0.85 m: 0.1 m in 1/60 s, 6 m/s, stopped at 0.8 m.
    to(0.75);
    to(0.85);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.entityId).toBe(GLIDER);
    expect(hits[0]?.handleId).toBe('draw');
    expect(hits[0]?.speed).toBeCloseTo(6, 1);
    expect(hits[0]?.speed).toBeGreaterThan(HANDLE_HIT_HARD);
    const end = partAt(game, 0.8, 0.0645); // the glider's track, at its end
    for (let i = 0; i < 3; i++) expect(hits[0]?.position[i]).toBeCloseTo(end[i] ?? 0, 5);
    // Pressed on the end: told once only; the place stays the end's.
    lookAt(game, partAt(game, 1.2, 0.0645));
    frames(game, 5);
    expect(hits).toHaveLength(1);
    expect(view().pose.sample.distance).toBeCloseTo(0.8, 6);
    // Back off and in slowly (0.006 m in 1/60 s: 0.36 m/s): a soft strike.
    to(0.6);
    to(0.795);
    to(0.801);
    expect(hits).toHaveLength(2);
    expect(hits[1]?.speed).toBeCloseTo(0.36, 1);
    expect(hits[1]?.speed).toBeLessThan(HANDLE_HIT_HARD);
    // A crawl into it (0.001 m in 1/60 s, 0.06 m/s): too slow to be heard, nothing told.
    to(0.7);
    to(0.7995);
    to(0.8005);
    expect(0.001 * 60).toBeLessThan(HANDLE_HIT_SOFT);
    expect(hits).toHaveLength(2);
    game.input.release('throw');
  });
});

describe('a slide settling on its scale (snapToNotch, owner 2026-12-05)', () => {
  const mm = 0.001;
  const range: [number, number] = [-0.01, 0.01];
  it('within a third of a graduation of one, on it exactly', () => {
    expect(snapToNotch(0.00009, mm, range)).toBe(0);
    expect(snapToNotch(-0.00033, mm, range)).toBe(0);
    expect(snapToNotch(0.00532, mm, range)).toBe(0.005);
    expect(snapToNotch(0.0025 + 0.00015, 0.0005, range)).toBe(0.0025); // half-millimetre graduations
  });
  it('farther from every graduation, where it was let go', () => {
    expect(snapToNotch(0.00048, mm, range)).toBe(0.00048);
    expect(snapToNotch(0.0055, mm, range)).toBe(0.0055);
  });
  it('never onto a graduation outside its range', () => {
    expect(snapToNotch(0.0099, mm, [-0.0099, 0.0099])).toBe(0.0099);
  });
});
