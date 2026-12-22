import { describe, expect, it } from 'vitest';
import { EventBus } from '../../core/EventBus';
import { createTexts } from '../../core/i18n';
import type { Vec3 } from '../../core/math';
import { Logger } from '../../core/Logger';
import type { GameEvents } from '../../game/GameEvents';
import type { NpcDriver } from '../npc/NpcSystem';
import {
  DEMO_WALK_SPEED,
  DemoDirector,
  HAND_SPEED,
  type DemoBody,
  type DemoWorld,
} from './DemoDirector';
import type { DemoPlan } from './demoPlan';
import { DemoSystem, TALK_M, type DemoNpc } from './DemoSystem';

const H = 1 / 60;

const REFS: Record<string, Vec3> = {
  'home:a': [0, 1, 0],
  'slot:a': [3, 1, 0],
  'socket:a': [3, 1.5, 1],
  station: [3, 0, -1],
};
const world = (runSeconds = 1): DemoWorld => {
  let t = 0;
  return {
    at: (ref) => REFS[ref] ?? null,
    stand: (ref) => {
      const key = ref.startsWith('cabinet:') ? `home:${ref.slice(8)}` : ref;
      const p = REFS[key];
      return p ? [p[0], p[2] - 0.8] : null;
    },
    run: (dt) => {
      t += dt;
      return t >= runSeconds;
    },
  };
};

const PLAN: DemoPlan = {
  experimentId: 'demo-exp',
  steps: [
    {
      id: 'take.a',
      kind: 'take',
      actions: [
        { k: 'walk', ref: 'cabinet:a' },
        { k: 'door', ref: 'cabinet:a' },
        { k: 'grab', piece: 'a' },
      ],
      label: { vi: 'lấy a', en: 'take a' },
      say: { vi: 'lấy a', en: 'take a' },
    },
    {
      id: 'place.a',
      kind: 'place',
      actions: [
        { k: 'walk', ref: 'slot:a' },
        { k: 'set', piece: 'a', ref: 'slot:a' },
      ],
      label: { vi: 'đặt a', en: 'place a' },
      say: { vi: 'đặt a', en: 'place a' },
    },
    {
      id: 'setup.s',
      kind: 'setup',
      actions: [
        { k: 'walk', ref: 'station' },
        { k: 'grab', piece: 'a' },
        { k: 'set', piece: 'a', ref: 'socket:a' },
        { k: 'work', verb: 'fit', piece: 'a' },
      ],
      label: { vi: 'lắp a', en: 'fit a' },
      say: { vi: 'lắp a', en: 'fit a' },
    },
    {
      id: 'run',
      kind: 'run',
      actions: [{ k: 'walk', ref: 'station' }, { k: 'run' }],
      label: { vi: 'chạy', en: 'run' },
      say: { vi: 'chạy', en: 'run' },
    },
  ],
};

interface Rig {
  body: DemoBody;
  director: DemoDirector;
  said: string[];
  maxBody: number;
  maxPiece: number;
  locs: string[];
  stepsSeen: number[];
  frame(): void;
}

function rig(): Rig {
  const body: DemoBody = { x: 0, z: -2, heading: 0 };
  const said: string[] = [];
  const director = new DemoDirector({
    plan: PLAN,
    world: world(),
    body,
    // The NPC walker's contract: one step towards, never a jump.
    walk: (x, z, speed, dt) => {
      const d = Math.hypot(x - body.x, z - body.z);
      const step = speed * dt;
      if (d <= step) {
        body.x = x;
        body.z = z;
        return true;
      }
      body.x += ((x - body.x) / d) * step;
      body.z += ((z - body.z) / d) * step;
      body.heading = Math.atan2(-(x - body.x), -(z - body.z));
      return false;
    },
    language: () => 'en',
    say: (text) => said.push(text),
  });
  const r: Rig = {
    body,
    director,
    said,
    maxBody: 0,
    maxPiece: 0,
    locs: [],
    stepsSeen: [],
    frame() {
      const bx = body.x;
      const bz = body.z;
      const before = director.piecePos('a') ? [...(director.piecePos('a') as Vec3)] : null;
      director.update(H);
      r.maxBody = Math.max(r.maxBody, Math.hypot(body.x - bx, body.z - bz));
      const after = director.piecePos('a');
      if (before && after) {
        r.maxPiece = Math.max(
          r.maxPiece,
          Math.hypot(...(after.map((v, i) => v - (before[i] ?? 0)) as Vec3)),
        );
      }
      const loc = director.where('a');
      if (loc && r.locs[r.locs.length - 1] !== loc) r.locs.push(loc);
      if (r.stepsSeen[r.stepsSeen.length - 1] !== director.stepIndex) {
        r.stepsSeen.push(director.stepIndex);
      }
    },
  };
  return r;
}

const until = (r: Rig, done: () => boolean, max = 60 * 120) => {
  for (let i = 0; i < max && !done(); i++) r.frame();
  expect(done()).toBe(true);
};

describe('DemoDirector', () => {
  it('only walks and carries: the teacher and the piece never jump, and all is put back', () => {
    const r = rig();
    until(r, () => r.director.phase === 'done');
    expect(r.maxBody).toBeLessThanOrEqual(DEMO_WALK_SPEED * H + 1e-9);
    expect(r.maxPiece).toBeLessThanOrEqual((HAND_SPEED + DEMO_WALK_SPEED) * H + 1e-9);
    expect(r.director.where('a')).toBe('home:a');
    expect(r.said[0]).toBe('take a');
    expect(r.locs).toEqual(['home:a', 'hand', 'slot:a', 'hand', 'socket:a', 'hand', 'home:a']);
  });

  it('undoes the previous step with the hands, then does it again', () => {
    const r = rig();
    until(r, () => r.director.stepIndex === 2);
    expect(r.director.undo()).toBe(true);
    until(r, () => r.director.phase === 'done');
    // Step 1 (place) was entered again after step 2 began; the piece was lifted out of its slot
    // by hand and set into it again, and the demo still ended with everything back.
    expect(r.stepsSeen.slice(0, 4)).toEqual([0, 1, 2, 1]);
    expect(r.locs.slice(0, 6)).toEqual(['home:a', 'hand', 'slot:a', 'hand', 'slot:a', 'hand']);
    expect(r.maxPiece).toBeLessThanOrEqual((HAND_SPEED + DEMO_WALK_SPEED) * H + 1e-9);
    expect(r.director.where('a')).toBe('home:a');
    expect(r.said.filter((s) => s === 'place a')).toHaveLength(2);
  });

  it('undoing a take puts the piece back in the cabinet by hand first', () => {
    const r = rig();
    until(r, () => r.director.stepIndex === 1);
    expect(r.director.undo()).toBe(true);
    until(r, () => r.director.phase === 'done');
    expect(r.locs.slice(0, 4)).toEqual(['home:a', 'hand', 'home:a', 'hand']);
  });

  it('pauses after the current motion and goes on when asked', () => {
    const r = rig();
    for (let i = 0; i < 30; i++) r.frame();
    r.director.pause();
    until(r, () => r.director.phase === 'paused');
    const at = { x: r.body.x, z: r.body.z, step: r.director.stepIndex };
    for (let i = 0; i < 120; i++) r.frame();
    expect({ x: r.body.x, z: r.body.z, step: r.director.stepIndex }).toEqual(at);
    r.director.resume();
    until(r, () => r.director.phase === 'done');
  });

  it('tidies by hand when the player takes over, and ends cleanly when aborted', () => {
    const r = rig();
    until(r, () => r.director.stepIndex === 2);
    r.director.stop();
    until(r, () => r.director.phase === 'done');
    expect(r.director.where('a')).toBe('home:a');
    expect(r.maxPiece).toBeLessThanOrEqual((HAND_SPEED + DEMO_WALK_SPEED) * H + 1e-9);
    const o = rig();
    for (let i = 0; i < 100; i++) o.frame();
    o.director.abort();
    expect(o.director.phase).toBe('done');
  });
});

describe('DemoDirector: two-handed jobs', () => {
  it('the other hand steadies the apparatus only while the piece is fitted', () => {
    const steadyAt: Vec3 = [3, 1.2, 0.5];
    const asked: string[] = [];
    const body: DemoBody = { x: 3, z: -1.8, heading: 0 };
    const director = new DemoDirector({
      plan: { experimentId: 'demo-exp', steps: [PLAN.steps[2]!] },
      world: {
        ...world(),
        steady: (piece) => {
          asked.push(piece);
          return steadyAt;
        },
      },
      body,
      walk: () => true,
      language: () => 'en',
    });
    const seen: { verb: string; steadying: boolean }[] = [];
    for (let i = 0; i < 1200 && director.phase !== 'done'; i++) {
      director.update(H);
      seen.push({ verb: director.hand.verb, steadying: director.hand.steadying });
      if (director.hand.steadying) expect([...director.hand.steady]).toEqual(steadyAt);
    }
    // Steadied during the fit, never while grabbing or carrying the piece; let go after it.
    expect(seen.some((s) => s.verb === 'fit' && s.steadying)).toBe(true);
    expect(seen.filter((s) => s.steadying).every((s) => s.verb === 'fit')).toBe(true);
    expect(director.hand.steadying).toBe(false);
    expect(asked.every((p) => p === 'a')).toBe(true);
  });
});

describe('DemoSystem', () => {
  function system(distance: () => number) {
    const events = new EventBus<GameEvents>(Logger.create('error', () => undefined));
    const body: DemoNpc = {
      sceneId: 'scene',
      x: 0,
      z: -2,
      heading: 0,
      reaching: false,
      reachX: 0,
      reachY: 0,
      reachZ: 0,
      work: '',
      workPhase: 0,
      steadying: false,
      steadyX: 0,
      steadyY: 0,
      steadyZ: 0,
    };
    let driver: NpcDriver | null = null;
    const log: string[] = [];
    const texts = createTexts({ vi: {}, en: {} }, () => 'en');
    const sys = new DemoSystem({
      events,
      texts,
      language: () => 'en',
      teacherId: 'teacher',
      npcs: {
        drive: (_id, d) => {
          driver = d;
          log.push(d ? 'drive' : 'release');
          return true;
        },
        speak: (_id, script) => {
          log.push(script.text);
          return true;
        },
        view: () => body,
      },
      offsetOf: () => [0, 0, 0],
      build: (id) =>
        id === 'demo-exp'
          ? {
              plan: PLAN,
              world: world(),
              sync: () => undefined,
              dispose: () => log.push('dispose'),
            }
          : null,
      playerDistance: distance,
    });
    sys.init();
    return {
      sys,
      events,
      get driver() {
        return driver;
      },
      log,
    };
  }

  it('offers its dialogue options only near the teacher, only during a demo', () => {
    let d = 1;
    const s = system(() => d);
    expect(s.sys.start('nothing')).not.toBeNull();
    expect(s.sys.start('demo-exp')).toBeNull();
    const driver = s.driver as NpcDriver;
    const script = driver.talk();
    expect(script?.choices?.map((c) => c.id)).toEqual(['undo', 'pause', 'explain', 'stop']);
    d = TALK_M + 1;
    expect(driver.talk()).toBeNull();
    d = 1;
    script?.pick?.('pause');
    expect(s.log).toContain('All right, I will stop after this motion.');
    s.sys.cancel();
    expect(driver.talk()).toBeNull();
  });

  it('ends cleanly, removing its own pieces, when the scene changes', () => {
    const s = system(() => 1);
    s.sys.start('demo-exp');
    s.events.publish('SceneLoading', { sceneId: 'hub' });
    expect(s.sys.active).toBe(false);
    expect(s.log).toEqual(['drive', 'release', 'dispose']);
  });
});
