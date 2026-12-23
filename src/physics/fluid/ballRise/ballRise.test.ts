// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { GRAVITY_PRESETS } from '@/core/constants';
import { createEngine } from '@/core/sim/engine';
import '@/workers/engines';
import { compareCheck } from '@/physics/tolerance';
import { FL } from '@/physics/fluid/engine';
import { reynoldsWarning, terminalSpeed, travelTime } from '@/physics/fluid/model';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelOverlaps,
  testPlace,
} from '@/physics/view3d/placeTesting';
import { drawStats } from '@/ui/three/drawStats';
import { evaluate } from '@/learn/challenges';
import { ballForceScale } from './draw';
import { ballRise } from './scenes';
import { BALL_RISE_CHALLENGE } from './learning';
import { ballRiseInput, ballRiseState } from './model';
import { buildBallRiseScene } from './scene3d';
import { BALL_RISE_RADIUS, BALL_RISE_START_CENTRE } from './variants';

const CORNERS = [0.05, 0.3, 0.52].flatMap((m) => [0.5, 1, 2].map((H) => ({ m, H })));
const dir: [number, number, number] = [0.08, 0, 1];

function build(p: { m: number; H: number }, state: () => Float64Array | null, locale: 'vi' | 'en') {
  const t = testKit();
  const scene = buildBallRiseScene(t.kit, {
    p: { ...p, g: 9.81 },
    place: testPlace('workshop'),
    locale,
    read: state,
  });
  return { ...t, scene };
}

describe('ballRise', () => {
  it('agrees with DOPRI5 and the force balance over every slider and from the Moon to Jupiter', () => {
    for (const g of [1.62, 9.8, 24.8])
      for (const { m, H } of CORNERS) {
        const checked = ballRise
          .solve({ ...ballRise.defaults, m, H, g }, 'vi')
          .answers.filter((a) => a.check !== undefined);
        expect(checked.map((a) => a.id)).toEqual([
          'terminal_speed',
          'surface_time',
          'surface_speed',
          'terminal_share',
        ]);
        for (const a of checked)
          expect(compareCheck(a.value, a.check ?? NaN).agrees, `${a.id} m=${m} H=${H} g=${g}`).toBe(
            true,
          );
      }
  });

  it('replays exactly what the engine shows, and ends at the surface', async () => {
    const engine = await createEngine(ballRise.engineId);
    for (const { m, H } of CORNERS) {
      const p = { ...ballRise.defaults, m, H, g: 9.81 };
      engine.reset(ballRise.engineParams?.(p) ?? p);
      const out = new Float64Array(engine.stateSize);
      const end = travelTime(ballRiseInput(p));
      for (let i = 0; !(engine.finished?.() ?? false); i += 1) {
        if (i % 97 === 0) {
          engine.readState(out);
          const exact = ballRise.exactState?.(p, engine.time()) ?? [];
          for (const k of [FL.y, FL.v, FL.a, FL.Fd])
            expect(
              Math.abs((exact[k] ?? NaN) - (out[k] ?? NaN)),
              `${k} t=${engine.time()}`,
            ).toBeLessThan(1e-9);
        }
        engine.step();
      }
      expect(engine.time()).toBeGreaterThanOrEqual(end - 1e-9);
      expect(ballRiseState(ballRiseInput(p), end)[FL.y]).toBeCloseTo(H, 9);
    }
  });

  it('never goes faster than its terminal speed, and comes close to it', () => {
    const q = ballRiseInput({ m: 0.05, H: 1, g: 9.81 });
    const v = ballRiseState(q, travelTime(q))[FL.v] ?? 0;
    expect(v).toBeLessThan(terminalSpeed(q));
    expect(v / terminalSpeed(q)).toBeGreaterThan(0.99);
  });

  it('the ballasts that rise at 0.3 ± 0.1 m/s win the challenge, and no other; every gravity of Settings has one', () => {
    for (const m of [0.05, 0.3, 0.45, 0.49, 0.5, 0.51, 0.52]) {
      const p = { ...ballRise.defaults, m, g: 9.81 };
      expect(evaluate(ballRise, BALL_RISE_CHALLENGE, p, { m: 'user' }).state, `m = ${m}`).toBe(
        m === 0.5 || m === 0.51 ? 'done' : 'trying',
      );
    }
    for (const g of [1.62, ...GRAVITY_PRESETS, 24.8]) {
      const steps = Array.from({ length: 48 }, (_, k) => ({ m: 0.05 + 0.01 * k }));
      const won = steps.filter(
        (s) =>
          evaluate(ballRise, BALL_RISE_CHALLENGE, { ...ballRise.defaults, ...s, g }, { m: 'user' })
            .state === 'done',
      );
      expect(won.length, `g = ${g}`).toBeGreaterThan(0);
    }
  });

  it('fits the arrow of the weight and its name in the picture, however heavy the ball', () => {
    for (const { m, H } of CORNERS) {
      const p = { ...ballRise.defaults, m, H, g: 9.8 };
      const q = ballRiseInput(p);
      const { yMin, yMax } = ballRise.view(p);
      const tip = BALL_RISE_START_CENTRE - q.m * q.g * ballForceScale(q);
      // The name needs 6 + 13 px under the tip on the 385 px stage.
      expect(((tip - yMin) / (yMax - yMin)) * 385, `m=${m} H=${H}`).toBeGreaterThan(19);
    }
  });

  it('names the limit that Re passes: 200 000,45 is not printed as the limit itself', () => {
    const notes = ballRise.solve({ ...ballRise.defaults, m: 0.06, H: 1, g: 16.01 }, 'vi').notes;
    expect(notes?.at(-1)?.vi).toContain('lớn hơn 2·10⁵');
    expect(reynoldsWarning(2e5)).toBeNull();
    expect(reynoldsWarning(999)?.en).toContain('below 10³');
  });

  it('is an approximation in water, and says why', () => {
    const card = ballRise.scienceCard({ ...ballRise.defaults, g: 9.81 });
    expect(card.confidence).toBe('approx');
    expect(card.confidenceNote?.vi).toContain('lịch sử');
    expect(card.assumptions.map((a) => a.vi).join(' ')).toContain('999 kg/m³');
  });

  it('a share that rounds to 1 is said to be close to it, never equal', () => {
    const last = (p: object) => ballRise.solve({ ...ballRise.defaults, g: 9.81, ...p }, 'vi').steps;
    expect(last({ H: 2 }).at(-1)?.tex).toContain('\\approx 1');
    expect(last({ m: 0.52, H: 0.5 }).at(-1)?.tex).toContain('= 0');
  });

  it('writes the weight as each language does, and no Vietnamese in the English page', () => {
    const tex = (l: 'vi' | 'en') =>
      ballRise
        .solve(ballRise.defaults, l)
        .steps.map((s) => s.tex ?? '')
        .join(' ');
    expect(tex('vi')).toContain('F_A - P');
    expect(tex('en')).toContain('F_A - F_g');
  });
});

describe('ballRise in 3D', () => {
  it('keeps the ball in the water, clear of the holder, and the timer empty until the surface', () => {
    for (const p of CORNERS) {
      const q = ballRiseInput({ ...p, g: 9.81 });
      const end = travelTime(q);
      let state = ballRiseState(q, 0);
      const { kit, scene, track, start } = build(p, () => state, 'vi');
      const ball = kit.scene.getObjectByName('ball-rise-ball') as THREE.Object3D;
      const shadows = kit.scene.getObjectByName('place-contact-shadows') as
        THREE.InstancedMesh | undefined;
      const opacity = shadows?.geometry.getAttribute('instanceOpacity') as
        THREE.InstancedBufferAttribute | undefined;
      expect(shadows?.count).toBe(1);
      expect(opacity?.getX(0)).toBeGreaterThan(0.9);
      const water = kit.scene.getObjectByName('ball-rise-water') as THREE.Object3D;
      const surface = water.position.y + water.scale.y / 2;
      expect(ball.position.y).toBeCloseTo(BALL_RISE_START_CENTRE, 9);
      expect(scene.state().surfaceReading).toBe('');
      state = ballRiseState(q, end);
      scene.setTime?.(end);
      expect(ball.position.y + BALL_RISE_RADIUS).toBeCloseTo(surface, 2);
      expect(opacity?.getX(0)).toBeCloseTo(0, 12);
      expect(scene.state().surfaceReading).not.toBe('');
      // The arms swing out of the way: nothing of them within the ball's path.
      kit.scene.updateMatrixWorld(true);
      for (const side of ['left', 'right']) {
        const box = new THREE.Box3().setFromObject(
          kit.scene.getObjectByName(`ball-rise-holder-arm-${side}`) as THREE.Object3D,
        );
        expect(Math.min(Math.abs(box.min.x), Math.abs(box.max.x))).toBeGreaterThan(
          BALL_RISE_RADIUS,
        );
      }
      // Scrubbed back, the reading goes.
      state = ballRiseState(q, 0);
      scene.setTime?.(0);
      expect(scene.state().surfaceReading).toBe('');
      expectAllFreed(kit, track, start);
    }
  });

  it('is in view, readable and within the budget at the size of the stage', () => {
    for (const locale of ['vi', 'en'] as const)
      for (const p of [...CORNERS, { m: 0.25, H: 1 }]) {
        const q = ballRiseInput({ ...p, g: 9.81 });
        let t = 0;
        const { kit, scene, track, start } = build(p, () => ballRiseState(q, t), locale);
        const frame = placeFrameMetrics(
          scene.bounds,
          dir,
          NEWTON_VIEW_INSETS,
          NEWTON_STAGE_VIEWPORT,
        );
        expect(frame.fits, JSON.stringify(p)).toBe(true);
        const px =
          (2 * BALL_RISE_RADIUS * NEWTON_STAGE_VIEWPORT.height) /
          (2 * frame.cameraDistance * Math.tan((25 * Math.PI) / 180));
        expect(px, `ball px, H=${p.H}`).toBeGreaterThanOrEqual(p.H > 1 ? 7 : 11);
        // The names stay apart while the drag grows, up to the surface.
        for (const part of [0, 0.1, 0.3, 0.6, 1]) {
          t = part * travelTime(q);
          scene.setTime?.(t);
          expect(
            placeLabelOverlaps(scene, dir, NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS),
            `${locale} ${JSON.stringify(p)} ${part}`,
          ).toEqual([]);
        }
        const stats = drawStats(kit.scene);
        expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
        expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
        expectAllFreed(kit, track, start);
      }
  });
});
