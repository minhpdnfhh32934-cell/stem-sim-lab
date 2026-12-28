/**
 * The 3D scene of "Giao thoa sóng hai nguồn" as a ripple tank (three.js, on the 3D scene kit, metres of
 * the picture): a tray on legs, foam round its water, a motor on a beam that moves two balls up and
 * down at S₁ and S₂, a lamp above and the bright and dark bands on the screen below. The water is the
 * 2D view's region; its height, the balls and M follow the model at the engine's time. `setTime` /
 * `tick` rewrite the same buffers (no allocation). Model (x, y) lies in the tank's (x, −z).
 */
import * as THREE from 'three';
import type { Locale } from '@/app/i18n/types';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import type { Vec3 } from '../view3d/arrow';
import { surface } from '../view3d/dynamicsProps';
import { enterPlace, type Place } from '../view3d/place';
import { Parts, addBench } from '../view3d/props';
import type { WorldBounds } from '../types';
import { addRounded, addRule, foam } from '../wave/waveProps';
import { IF } from './engine';
import {
  TANK,
  crestRoom,
  heightAt,
  meshCells,
  sceneScale,
  surfaceGrid,
  type Grid,
} from './interference3d';
import { waveAt, type Source } from './model';
import { screenMaterial, setPhase, waterMaterial, waveUniforms } from './water';

/** Grid points per side the tier may show waves with (`surfaceGrid`), and cells of its mesh. */
export const MAX_CELLS = { high: 320, medium: 200, low: 120 } as const;
const MESH_CELLS = { high: 16000, medium: 8000, low: 4000 } as const;

/** The bench, the water over it, the beam over the water, the lamp (m). */
const BENCH = 0.82;
export const WATER = 1.12;
/** Low: from above it lies over the water between S₁S₂ and M, and hides neither. */
const BEAM = WATER + 0.095;
/** The dipper bar: seen from above it lies over the water behind S₁S₂, which stays free. */
export const BAR = 0.04;
/** A small lamp on a thin arm: seen from above it must not cover the water. */
const LAMP = WATER + 0.34;
const FOAM = 0.034;
/** S₁ and S₂ stand this far beside their balls, outside the bar: clear of them and of each other. */
export const NAME_SIDE = 0.05;

const MAST = 0.045;

export interface InterferenceScene extends Bio3DScene {
  /** t (s); the grid the waves are shown with, or null; u(M)/(2a). */
  state(): { t: number; grid: Grid | null; hM: number | null };
}

export function buildInterferenceScene(
  kit: SceneKit,
  o: {
    sources: [Source, Source];
    view: WorldBounds;
    lambdaMin: number;
    m: { x: number; y: number } | null;
    /** Height of a crest of 2a, enlarged (metres of the lesson); without it, all the room it has. */
    crest?: number;
    texts: { S1: string; S2: string; M: string };
    place?: Place | null;
    locale?: Locale;
    read: () => Float64Array | null;
  },
): InterferenceScene {
  const { sources, view: v, place = null, locale = 'vi' } = o;
  const [s1, s2] = sources;
  const k = sceneScale(v);
  const cx = (v.xMin + v.xMax) / 2;
  const cy = (v.yMin + v.yMax) / 2;
  const W = TANK;
  const D = (v.yMax - v.yMin) * k;
  const H = (o.crest ?? crestRoom(v, o.lambdaMin)) * k;
  const X = (x: number) => (x - cx) * k;
  const Z = (y: number) => -(y - cy) * k;
  const grid = surfaceGrid(v, o.lambdaMin, MAX_CELLS[kit.tier]);
  if (place) enterPlace(kit, place, { ground: 12, shadow: { center: [0, 1, 0], radius: 1.3 } });
  addBench(kit, place?.things.wood ?? null, { width: 1.5, depth: 0.95, height: BENCH });
  const steel = surface(kit, 'steel');
  const ink = surface(kit, 'ink');
  const still = new Parts(kit, kit.scene);
  const facing: Vec3 = [Math.PI / 2, 0, 0];
  const along: Vec3 = [0, 0, Math.PI / 2];

  // The tray: a steel frame round the foam, on four legs.
  const inX = W / 2 + FOAM;
  const inZ = D / 2 + FOAM;
  for (const s of [-1, 1]) {
    still.box(steel, [2 * inX + 0.024, 0.05, 0.012], [0, WATER - 0.012, s * (inZ + 0.006)]);
    still.box(steel, [0.012, 0.05, 2 * inZ], [s * (inX + 0.006), WATER - 0.012, 0]);
    for (const z of [-1, 1]) {
      const at: [number, number] = [s * (inX - 0.02), z * (inZ - 0.02)];
      still.rod(steel, 0.009, WATER - 0.03 - BENCH, [at[0], (WATER - 0.03 + BENCH) / 2, at[1]]);
      still.rod(ink, 0.016, 0.012, [at[0], BENCH + 0.006, at[1]]);
    }
    // Foam beaches: they swallow the waves, so that none comes back.
    const soft = foam(kit);
    const high = 0.052;
    const y = WATER - 0.008;
    addRounded(kit, kit.scene, soft, [2 * inX, high, FOAM], [0, y, s * (inZ - FOAM / 2)], 0.008);
    addRounded(kit, kit.scene, soft, [FOAM, high, D], [s * (inX - FOAM / 2), y, 0], 0.008);
    // The posts of the beam.
    still.rod(steel, 0.006, BEAM + 0.02 - WATER, [
      s * (inX + 0.02),
      (BEAM + 0.02 + WATER) / 2,
      -0.05,
    ]);
    still.box(ink, [0.03, 0.05, 0.03], [s * (inX + 0.02), WATER - 0.012, -0.05]);
  }
  still.rod(steel, 0.0065, 2 * inX + 0.07, [0, BEAM, -0.05], along);
  addRule(kit, kit.scene, {
    at: [0, WATER - 0.002, inZ + 0.017],
    length: W,
    height: 0.034,
    metres: v.xMax - v.xMin,
    locale,
    name: 'if-rule',
  });

  // The lamp over the middle of the water, on a stand behind the bench's back edge.
  const back = -inZ - 0.09;
  still.box(ink, [0.2, 0.016, 0.13], [0.3, BENCH + 0.008, back]);
  still.rod(steel, 0.0075, LAMP + 0.07 - BENCH, [0.3, (LAMP + 0.07 + BENCH) / 2, back]);
  still.box(steel, [0.306, 0.007, 0.007], [0.15, LAMP + 0.05, back]);
  still.box(steel, [0.007, 0.007, -back], [0, LAMP + 0.05, back / 2]);
  still.rod(ink, 0.02, 0.05, [0, LAMP + 0.029, 0]);
  const bulb = kit.mesh(
    kit.sphere(),
    kit.own(new THREE.MeshBasicMaterial({ color: kit.color('--place-paint-white') })),
  );
  bulb.name = 'if-lamp';
  bulb.scale.setScalar(0.014);
  bulb.position.set(0, LAMP, 0);

  // The water, and what the lamp throws on the white screen through it.
  const uniforms = waveUniforms(sources, (s) => [X(s.x), Z(s.y)], k, H);
  uniforms.uBand.value.set(kit.color('--place-paint'));
  uniforms.uStill.value.set(kit.color('--place-ink'));
  const cells = grid ? meshCells(v, o.lambdaMin, MESH_CELLS[kit.tier]) : null;
  const geometry = kit.geometry(new THREE.PlaneGeometry(W, D, cells?.nx ?? 1, cells?.ny ?? 1));
  geometry.rotateX(-Math.PI / 2);
  const heights = geometry.getAttribute('position') as THREE.BufferAttribute;
  heights.usage = THREE.DynamicDrawUsage;
  const blue = kit.color('--place-water');
  const water = kit.mesh(
    geometry,
    grid
      ? kit.own(waterMaterial(blue, uniforms))
      : kit.own(new THREE.MeshStandardMaterial({ color: blue, roughness: 0.12 })),
  );
  water.name = 'if-water';
  water.position.y = WATER;
  water.frustumCulled = false;
  water.receiveShadow = true;
  // The tray's glass bottom, only there for a learner who looks from below.
  const pane = kit.geometry(new THREE.PlaneGeometry(2 * inX, 2 * inZ));
  pane.rotateX(Math.PI / 2);
  const bottom = kit.mesh(pane, kit.glass(blue, { opacity: 0.6 }));
  bottom.name = 'if-glass';
  bottom.position.y = WATER - 0.03;
  // The lamp is a point: its picture grows with the distance from it.
  const reach = (LAMP - BENCH) / (LAMP - WATER);
  const white = kit.color('--place-paint-white');
  const sheet = kit.geometry(new THREE.PlaneGeometry(1.24 * W, 1.24 * D));
  sheet.rotateX(-Math.PI / 2);
  const screen = kit.mesh(
    sheet,
    grid
      ? kit.own(screenMaterial(white, uniforms, reach))
      : kit.own(new THREE.MeshStandardMaterial({ color: white, roughness: 0.9 })),
  );
  screen.name = 'if-screen';
  screen.position.y = BENCH + 0.004;

  // The dippers: with one frequency a bar carries both balls; with two, each has its own motor.
  const paint = surface(kit, 'paint');
  const xs = [X(s1.x), X(s2.x)] as const;
  // A negative distance (a typed problem, a file) only swaps the two sources.
  const side = xs[1] < xs[0] ? -1 : 1;
  const apart = Math.abs(xs[1] - xs[0]);
  const small = Math.min(1, apart / 0.09);
  const ball = 0.0115 * Math.min(1, apart / 0.04);
  const swing = H / 2;
  const together = s1.omega === s2.omega;
  const z0 = Z(0);
  const motorY = BEAM + 0.055;
  const wheelR = swing + 0.013;
  const dippers = (
    together
      ? [{ at: (xs[0] + xs[1]) / 2, s: s1, balls: xs }]
      : [
          { at: xs[0], s: s1, balls: [xs[0]] },
          { at: xs[1], s: s2, balls: [xs[1]] },
        ]
  ).map(({ at, s, balls }) => {
    const size = together ? 1 : small;
    // The motor sits on the beam, behind the plane of the balls.
    still.box(ink, [0.05 * size, 0.045, 0.05], [at, motorY, z0 - 0.055]);
    still.box(steel, [0.03 * size, 0.03, 0.02], [at, BEAM + 0.016, -0.05]);
    still.rod(steel, 0.004 * size, 0.03, [at, motorY, z0 - 0.022], facing);
    const wheel = new THREE.Group();
    wheel.position.set(at, motorY, z0 - 0.012);
    kit.scene.add(wheel);
    const turning = new Parts(kit, wheel);
    turning.rod(steel, wheelR * size, 0.006, [0, 0, 0], facing);
    turning.rod(paint, 0.0035 * size, 0.014, [swing * size, 0, 0.006], facing);
    turning.done();
    const slider = new THREE.Group();
    slider.position.set(0, WATER, z0);
    kit.scene.add(slider);
    const moving = new Parts(kit, slider);
    // The slot the pin runs in, the rod down from it, the bar with its balls.
    const slot = motorY - WATER;
    for (const up of [-0.006, 0.006])
      moving.box(ink, [2 * wheelR * size, 0.004 * size, 0.004], [at, slot + up * size, 0]);
    moving.rod(ink, 0.003 * size, slot - 0.006 * size - BAR, [at, (slot + BAR) / 2, 0]);
    if (balls.length > 1) moving.box(ink, [apart + 0.014, 0.006, 0.006], [at, BAR, 0]);
    for (const x of balls) {
      moving.rod(steel, 0.18 * ball, BAR, [x, BAR / 2, 0]);
    }
    moving.done();
    const beads = kit.instanced(kit.sphere(), paint, balls.length, slider);
    beads.name = 'if-balls';
    beads.castShadow = true;
    const m4 = new THREE.Matrix4().makeScale(ball, ball, ball);
    balls.forEach((x, i) => {
      beads.setMatrixAt(i, m4.setPosition(x, 0, 0));
    });
    return { s, wheel, slider };
  });
  still.done();

  kit.label(o.texts.S1, [xs[0] - side * NAME_SIDE, WATER + BAR, z0], 'strong');
  kit.label(o.texts.S2, [xs[1] + side * NAME_SIDE, WATER + BAR, z0], 'strong');
  // M: a float with a thin mast, seen over the crests before it.
  const float = o.m ? new THREE.Group() : null;
  if (float) {
    float.name = 'if-M';
    kit.scene.add(float);
    const pink = kit.solid(kit.color('--chart-5'));
    const cork = kit.mesh(kit.sphere(), pink, float);
    cork.scale.setScalar(0.0135);
    const mast = kit.mesh(kit.cylinder(8), pink, float);
    mast.scale.set(0.0025, MAST, 0.0025);
    mast.position.y = MAST / 2;
    cork.castShadow = mast.castShadow = true;
  }
  const mLabel = o.m ? kit.label(o.texts.M, [0, 0, 0], 'strong') : null;

  let t = 0;
  let hM: number | null = null;
  const move = () => {
    t = o.read()?.[IF.t] ?? 0;
    setPhase(uniforms, sources, t);
    if (cells) {
      for (let i = 0; i < heights.count; i++) {
        const x = cx + heights.getX(i) / k;
        const y = cy - heights.getZ(i) / k;
        heights.setY(i, H * heightAt(s1, s2, x, y, t));
      }
      heights.needsUpdate = true;
    }
    for (const { s, wheel, slider } of dippers) {
      slider.position.y = WATER + waveAt(s, swing, 0, t);
      wheel.rotation.z = Math.PI / 2 - s.omega * t;
    }
    if (o.m && float && mLabel) {
      hM = heightAt(s1, s2, o.m.x, o.m.y, t);
      float.position.set(X(o.m.x), WATER + (grid ? H * hM : 0), Z(o.m.y));
      mLabel.position.set(float.position.x, float.position.y + MAST + 0.02, float.position.z);
    }
  };
  move();

  const points: Vec3[] = [[0, motorY + 0.04, z0 - 0.05]];
  for (const x of [-inX - 0.03, inX + 0.03])
    for (const z of [-inZ - 0.02, inZ + 0.03])
      points.push([x, WATER - 0.04, z], [x, WATER + 0.03, z]);
  // The lamp too on the plain stage; in the workshop it would leave the water too little room.
  if (!place) points.push([-0.03, LAMP + 0.05, 0], [0.03, LAMP + 0.05, 0]);
  // On the plain stage the screen under the tray too, up to its edge; in the workshop its front
  // shows below the tray anyway, and the water has the room.
  if (!place) for (const x of [-0.5 * W, 0.5 * W]) points.push([x, BENCH + 0.004, 0.62 * D]);
  return {
    kit,
    bounds: {
      center: [0, WATER - 0.03, 0.03],
      radius: Math.hypot(inX, inZ),
      points,
      fitMargin: 1,
      // Bent over the tank: seen from where one stands upright, the lines on the water run together.
      ...(place ? { fitEye: WATER + 0.7, lookDown: Math.SQRT1_2 } : {}),
    },
    setTime: move,
    tick: move,
    state: () => ({ t, grid, hM }),
  };
}
