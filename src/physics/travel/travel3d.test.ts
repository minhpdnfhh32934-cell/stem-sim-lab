import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelOverlaps,
  testPlace,
} from '../view3d/placeTesting';
import { shiftScale, verticalScale, viewLength } from './draw';
import { TW, TravelEngine } from './engine';
import { KIND, displacement, isValid, travelInput, wavelength, type Travel } from './model';
import { buildTravelScene } from './scene3d';
import { LENGTH, drawnShift, riseScale, sceneScale } from './travel3d';

const base = travelInput({});
const texts = {
  O: 'O',
  M: 'M',
  v: 'v',
  lambda: 'λ',
  press: 'Nén',
  thin: 'Dãn',
  front: 'đầu sóng',
  beyond: 'M →',
};
const front: [number, number, number] = [0.12, 0, 1];

/** Both kinds over the whole range of the sliders, with the amplitudes the lesson refuses. */
const RANGE: Travel[] = [KIND.transverse, KIND.longitudinal]
  .flatMap((kind) =>
    [0.001, 0.12, 0.5].flatMap((A) =>
      [0.1, 0.6, 20].flatMap((f) =>
        [0.1, 2, 20].flatMap((v) => [0, 10, 20].map((xM) => ({ kind, A, f, v, xM }))),
      ),
    ),
  )
  .filter(isValid);

function build(q: Travel, state: Float64Array | null, o: { place?: boolean } = {}) {
  const made = testKit();
  const scene = buildTravelScene(made.kit, {
    q,
    place: o.place ? testPlace('workshop') : null,
    texts,
    read: () => state,
  });
  return { ...made, scene };
}

const mesh = (scene: THREE.Scene, name: string) => scene.getObjectByName(name) as THREE.Mesh;

describe('travelling wave on the bench: the binding', () => {
  it('the drawn length of Ox is the rope; the shifts are the model’s, enlarged as in 2D', () => {
    expect(sceneScale(base) * viewLength(base)).toBeCloseTo(LENGTH, 12);
    expect(riseScale(base)).toBe(verticalScale(base));
    const long = { ...base, kind: KIND.longitudinal };
    expect(riseScale(long)).toBe(shiftScale(long));
    for (const q of [base, long])
      for (const t of [0, 1.3, 4.7, 9.9])
        for (const x of [0, 1.1, 5, 10])
          expect(drawnShift(q, x, t)).toBe(displacement(q, x, t) * riseScale(q) * sceneScale(q));
  });

  it('crests stay over the bench and never fold the rope, whatever the values', () => {
    for (const q of RANGE) {
      const A = q.A * riseScale(q) * sceneScale(q);
      expect(A).toBeGreaterThan(0);
      expect(A).toBeLessThanOrEqual(0.08 * LENGTH * (1 + 1e-6));
      if (q.kind === KIND.transverse)
        expect(A).toBeLessThanOrEqual(0.3 * wavelength(q) * sceneScale(q) * (1 + 1e-6));
    }
  });
});

describe('travelling wave on the bench: the scene', () => {
  it('moves to the engine’s instant t = front / v: rope, wheel and M follow the model; frees all', () => {
    for (const kind of [KIND.transverse, KIND.longitudinal]) {
      const q = { ...base, kind };
      const engine = new TravelEngine();
      engine.reset({ kind });
      const state = new Float64Array(engine.stateSize);
      const { kit, track, start, scene } = build(q, state);
      const next = () => {
        const probe = new THREE.BufferGeometry();
        probe.dispose();
        return probe.id;
      };
      const made = next();
      for (let i = 0; i < 1500; i++) engine.step();
      engine.readState(state);
      scene.tick?.(1 / 60);
      expect(next() - made).toBe(1);
      const s = scene.state();
      expect(s.t).toBeCloseTo((state[TW.front] ?? 0) / q.v, 12);
      // M: the engine's own displacement at x_M, at its own tick of the rule.
      const scale = riseScale(q) * sceneScale(q);
      expect(s.mY).toBeCloseTo((state[TW.uM] ?? 0) * scale, 12);
      expect(Math.abs(s.mY)).toBeGreaterThan(0);
      expect(s.mX).toBeCloseTo(-LENGTH / 2 + q.xM * sceneScale(q), 12);
      // The front, the end of what moves: gone once the wave has filled the drawn length.
      const line = mesh(kit.scene, 'tw-front');
      const gone = state[TW.front] ?? 0;
      expect(line.visible).toBe(gone > 0 && gone < viewLength(q));
      expect(line.position.x).toBeCloseTo(-LENGTH / 2 + gone * sceneScale(q), 12);
      const bead = mesh(kit.scene, 'tw-m').position;
      if (kind === KIND.transverse) expect(bead.x).toBe(s.mX);
      else expect(bead.x).toBeCloseTo(s.mX + s.mY, 12);
      // The slider and the pin of the wheel are where the source O is.
      const uO = (state[TW.uO] ?? 0) * scale;
      const slider = kit.scene.getObjectByName('tw-slider') as THREE.Group;
      const wheel = kit.scene.getObjectByName('tw-wheel') as THREE.Group;
      const pin = q.A * scale;
      if (kind === KIND.transverse) {
        expect(slider.position.y - wheel.position.y).toBeCloseTo(uO, 12);
        expect(pin * Math.sin(wheel.rotation.z)).toBeCloseTo(uO, 12);
      } else {
        expect(slider.position.x - wheel.position.x).toBeCloseTo(uO, 12);
        expect(pin * Math.cos(wheel.rotation.z)).toBeCloseTo(uO, 12);
      }
      // Every piece of the medium between O and the foam is where the model puts it.
      const at = mesh(kit.scene, 'tw-parts').geometry.getAttribute('position');
      const around = kind === KIND.transverse ? 11 : 4;
      for (let i = 0; i < s.parts; i += 7) {
        let [x, y] = [0, 0];
        // The seam of the tube is there twice.
        const n = kind === KIND.transverse ? around - 1 : around;
        for (let j = 0; j < n; j++) {
          x += at.getX(i * around + j) / n;
          y += at.getY(i * around + j) / n;
        }
        if (kind === KIND.transverse) {
          const rest = x + LENGTH / 2;
          if (rest > LENGTH) continue;
          expect(y - wheel.position.y).toBeCloseTo(drawnShift(q, rest / sceneScale(q), s.t), 6);
        } else {
          const rest = (i * LENGTH) / 96 / 18;
          if (rest > LENGTH) continue;
          expect(x - rest).toBeCloseTo(drawnShift(q, rest / sceneScale(q), s.t), 6);
        }
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('draws the whole range of values in view, over the bench and within the budget', () => {
    for (const q of RANGE) {
      const at = JSON.stringify(q);
      for (const time of [0, 0.37, 2.6]) {
        const state = new Float64Array(4);
        state[TW.front] = q.v * (time / q.f);
        const { kit, track, start, scene } = build(q, state, { place: true });
        const box = new THREE.Box3().setFromBufferAttribute(
          mesh(kit.scene, 'tw-parts').geometry.getAttribute('position') as THREE.BufferAttribute,
        );
        expect([...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite), at).toBe(true);
        if (q.kind === KIND.transverse) expect(box.min.y, at).toBeGreaterThan(0.96);
        // The crank turns over the bench and beside it, however large the amplitude.
        const wheel = kit.scene.getObjectByName('tw-wheel') as THREE.Group;
        kit.scene.updateMatrixWorld(true);
        const rim = wheel.children[0] as THREE.Mesh;
        const round = new THREE.Box3().setFromObject(rim, true);
        expect(round.min.y, at).toBeGreaterThan(0.91);
        expect(round.min.x, at).toBeGreaterThan(-1.45);
        kit.scene.traverse((o) => {
          expect(
            o.matrix.compose(o.position, o.quaternion, o.scale).elements.every(Number.isFinite),
            at,
          ).toBe(true);
        });
        const view = placeFrameMetrics(
          scene.bounds,
          front,
          NEWTON_VIEW_INSETS,
          NEWTON_STAGE_VIEWPORT,
        );
        expect(view.fits, at).toBe(true);
        const stats = drawStats(kit.scene);
        expect(stats.calls, at).toBeLessThanOrEqual(PLACE_BUDGET.calls);
        expect(stats.triangles, at).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
        expectAllFreed(kit, track, start);
      }
    }
  });

  it('opens with its names apart; M past the drawn length is said, not drawn', () => {
    for (const kind of [KIND.transverse, KIND.longitudinal]) {
      const { kit, scene } = build({ ...base, kind }, null);
      expect(placeLabelOverlaps(scene, front, NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS)).toEqual(
        [],
      );
      kit.dispose();
    }
    const { kit } = build({ ...base, f: 20, xM: 20 }, null);
    expect(kit.scene.getObjectByName('tw-m')).toBeUndefined();
    kit.dispose();
  });
});
