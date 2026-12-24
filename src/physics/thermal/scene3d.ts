/**
 * The 3D scene of "Nhiệt lượng" (three.js, on the biology scene kit): a see-through container with
 * the sample's particles of `thermal3d` — on a lattice (solid), packed loosely at the bottom
 * (liquid) or flying in the space above (gas). `setTime(τ)` asks the model how many are in each
 * state; `tick` only jiggles them (illustration, no allocation). The top layers melt and boil
 * first.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { jitter } from '../common/jitter';
import type { Vec3 } from '../view3d/arrow';
import type { Stage } from './model';
import { COUNT, GRID, phasesAt, type Phases } from './thermal3d';

const A = 0.32;
const SIDE = GRID * A;
/** Radius of a drawn particle: neighbours leave room to be seen moving. */
export const R = A * 0.34;
/** Container: as wide as the lattice + a margin, tall enough for the gas. */
export const BOX_W = SIDE + 0.9;
export const BOX_H = SIDE * 2.2;
/**
 * How far (scene units, at the hottest moment) and how fast (rad/s) a particle jiggles in each
 * state: an illustration. A solid's stay well under half the spacing A, so the lattice holds.
 */
const JIGGLE = {
  solid: { far: 0.09, fast: 9 },
  liquid: { far: 0.16, fast: 7 },
  gas: { far: 0.45, fast: 3 },
};
/** Half the width a centre may sit in and still jiggle inside the walls. */
const room = (far: number) => BOX_W / 2 - R - far;

export interface ThermalScene extends Bio3DScene {
  state(): Phases;
}

export function buildThermalScene(
  kit: SceneKit,
  o: { stages: Stage[]; texts: { t: (p: Phases) => string } },
): ThermalScene {
  const glass = kit.glass(kit.color('--text-muted'), { opacity: 0.12, side: THREE.DoubleSide });
  const box = kit.mesh(
    kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1)),
    glass,
  );
  box.scale.set(BOX_W, BOX_H, BOX_W);
  box.position.set(0, BOX_H / 2, 0);

  // Lattice sites, ranked from the top layer down (they melt and boil first).
  const solid = new Float32Array(COUNT * 3);
  const liquid = new Float32Array(COUNT * 3);
  const gas = new Float32Array(COUNT * 3);
  let k = 0;
  for (let iy = GRID - 1; iy >= 0; iy--)
    for (let ix = 0; ix < GRID; ix++)
      for (let iz = 0; iz < GRID; iz++) {
        const floor = R + JIGGLE.solid.far;
        solid.set([(ix - (GRID - 1) / 2) * A, floor + iy * A, (iz - (GRID - 1) / 2) * A], 3 * k);
        // Liquid: loosely packed in a slightly wider, slightly lower pool, in the layer it melted
        // from (the solid left stays below it, and the pool sinks as it boils away).
        const wet = 2 * room(JIGGLE.liquid.far);
        liquid.set(
          [
            (jitter(k, 1) - 0.5) * wet,
            R + JIGGLE.liquid.far + (1 - (k + jitter(k, 2)) / COUNT) * SIDE * 0.9,
            (jitter(k, 3) - 0.5) * wet,
          ],
          3 * k,
        );
        // Gas: spread through the space above.
        const free = 2 * room(JIGGLE.gas.far);
        const low = SIDE * 1.05 + JIGGLE.gas.far;
        gas.set(
          [
            (jitter(k, 4) - 0.5) * free,
            low + jitter(k, 5) * (BOX_H - R - JIGGLE.gas.far - low),
            (jitter(k, 6) - 0.5) * free,
          ],
          3 * k,
        );
        k++;
      }

  const parts = kit.instanced(kit.sphere(0.5), kit.solid(kit.color('--chart-1')), COUNT);
  parts.name = 'th-parts';
  const m4 = new THREE.Matrix4();
  const one = new THREE.Quaternion();
  const size = new THREE.Vector3().setScalar(R);
  const v = new THREE.Vector3();
  // Clear of the container's far top edge, which a view from above draws higher than the near one.
  const label = kit.label('', [0, BOX_H + 1.1, 0], 'strong');

  let phases = phasesAt(o.stages, 0);
  let clock = 0;
  const draw = () => {
    const amp = phases.jiggle;
    for (let i = 0; i < COUNT; i++) {
      // Rank i: the first `gas` are gas, then `liquid` liquid (melting from the top), the rest solid.
      const isGas = i < phases.gas;
      const isLiquid = !isGas && i < phases.gas + phases.liquid;
      const src = isGas ? gas : isLiquid ? liquid : solid;
      const { far: a, fast: w } = isGas ? JIGGLE.gas : isLiquid ? JIGGLE.liquid : JIGGLE.solid;
      v.set(
        (src[3 * i] ?? 0) + a * amp * Math.sin(w * clock + 6.28 * jitter(i, 7)),
        (src[3 * i + 1] ?? 0) + a * amp * Math.sin(1.13 * w * clock + 6.28 * jitter(i, 8)),
        (src[3 * i + 2] ?? 0) + a * amp * Math.sin(0.91 * w * clock + 6.28 * jitter(i, 9)),
      );
      parts.setMatrixAt(i, m4.compose(v, one, size));
    }
    parts.instanceMatrix.needsUpdate = true;
  };
  const setTime = (tau: number) => {
    phases = phasesAt(o.stages, tau);
    label.element.textContent = o.texts.t(phases);
    draw();
  };
  setTime(0);

  const points: Vec3[] = [];
  for (const x of [-BOX_W / 2, BOX_W / 2])
    for (const y of [0, BOX_H + 1.4])
      for (const z of [-BOX_W / 2, BOX_W / 2]) points.push([x, y, z]);
  return {
    kit,
    bounds: {
      center: [0, BOX_H / 2, 0],
      radius: Math.hypot(BOX_W / 2, BOX_H / 2, BOX_W / 2),
      points,
    },
    setTime,
    tick: (dt) => {
      clock += Math.min(dt, 0.05);
      draw();
    },
    state: () => ({ ...phases }),
  };
}
