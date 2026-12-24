/**
 * The 3D scene of "Nhiệt lượng" (three.js, on the 3D scene kit; 1 unit = 1 m): the sample on a
 * laboratory bench. Ice and water stand in a glass beaker on a hot plate with a thermometer in
 * them; a metal melts in a quartz crucible inside a crucible furnace drawn cut open, and mercury
 * boils in a closed vessel and condenses in the bottle beside it, both read by a thermocouple. How
 * much is solid, liquid or gone comes from the model (`heat3d`). Beside it stands the particle
 * picture of `thermal3d`: on a lattice (solid), packed loosely at the bottom (liquid) or flying
 * above (gas). `setTime(τ)` asks the model; `tick` only jiggles particles, bubbles and mist
 * (illustration, no allocation).
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { mixLinear } from '@/ui/three/color';
import { jitter } from '../common/jitter';
import { addLine } from '../view3d/arrow';
import { surface } from '../view3d/dynamicsProps';
import { enterPlace, type Place } from '../view3d/place';
import { addBench, addCable, addTimer, Parts } from '../view3d/props';
import { benchAt, emptyContents, fillVessel, fullLevel, PIECES } from './heat3d';
import { addMist, addStand, addThermometer, addVessel, glowing } from './labware';
import { K_OFFSET, type Preset, type Stage } from './model';
import { COUNT, GRID, phasesAt, type Phases } from './thermal3d';

const A = 0.32;
const SIDE = GRID * A;
/** Radius of a drawn particle: neighbours leave room to be seen moving. */
export const R = A * 0.34;
/** Container: as wide as the lattice + a margin, tall enough for the gas (units of the model box). */
export const BOX_W = SIDE + 0.9;
export const BOX_H = SIDE * 2.2;
/** Metres for one unit of the particle picture. */
const MODEL = 0.056;
/**
 * How far (model units, at the hottest moment) and how fast (rad/s) a particle jiggles in each
 * state: an illustration. A solid's stay well under half the spacing A, so the lattice holds.
 */
const JIGGLE = {
  solid: { far: 0.06, fast: 9 },
  liquid: { far: 0.16, fast: 7 },
  gas: { far: 0.45, fast: 3 },
};
/** Half the width a centre may sit in and still jiggle inside the walls. */
const room = (far: number) => BOX_W / 2 - R - far;

/** Top of the bench, and where the heater and the particle picture stand on it (m). */
export const BENCH = 0.9;
const HEATER_X = -0.1;
const MODEL_X = 0.17;
const BODY = { w: 0.19, h: 0.055, d: 0.18 };
/** Height of the hot plate above the bench: the vessel stands on it. */
const TOP = 0.076;
const BUBBLES = 22;

/** The vessel each substance is heated in: inner radius and height (m). */
export const vesselOf = (preset: Preset) => {
  const metal = preset === 'iron' || preset === 'copper' || preset === 'lead';
  const small = metal || preset === 'mercury';
  return { metal, r: small ? 0.036 : 0.0495, height: small ? 0.105 : 0.142 };
};
/** The bottle that takes the mercury boiled away: inner radius, height, middle of its floor (m). */
const BOTTLE = { r: 0.029, height: 0.1, at: [0.0345, 0.004, -0.004] as Vec3 };

export interface ThermalScene extends Bio3DScene {
  state(): Phases & {
    heating: boolean;
    boiling: boolean;
    /** Volume of liquid in the bottle beside the vessel (mercury only, m³). */
    collected: number;
    /** Height of the liquid in the vessel (m) and what the instrument shows. */
    level: number;
    reading: string;
  };
}

export interface ThermalSceneOptions {
  stages: Stage[];
  preset: Preset;
  place: Place | null;
  texts: { t: (p: Phases) => string; reading: (t: number) => string; model: string };
}

export function buildThermalScene(kit: SceneKit, o: ThermalSceneOptions): ThermalScene {
  const { metal, r, height } = vesselOf(o.preset);
  const water = o.preset === 'ice' || o.preset === 'water';
  if (o.place)
    enterPlace(kit, o.place, {
      ground: 14,
      shadow: { center: [0, BENCH + 0.15, 0], radius: 0.6, reach: 5 },
    });
  addBench(kit, o.place?.things.wood ?? null, { width: 1.5, depth: 0.62, height: BENCH });
  const bench = new THREE.Group();
  bench.position.y = BENCH;
  kit.scene.add(bench);

  // The heater: an enamelled body with a knob and a lamp, and the coil or the furnace on it.
  const enamel = kit.solid(kit.color('--place-paint-white'), { roughness: 0.35, clearcoat: 0.6 });
  const steel = surface(kit, 'steel');
  const dark = kit.solid(kit.color('--place-ink'), { roughness: 0.55, metalness: 0.25 });
  const body = kit.mesh(kit.geometry(bevelled(BODY.w, BODY.h, BODY.d, 0.009, 3)), enamel, bench);
  body.position.set(HEATER_X, 0.008 + BODY.h / 2, 0);
  body.castShadow = body.receiveShadow = true;
  const parts = new Parts(kit, bench);
  const front = BODY.d / 2;
  for (const x of [-1, 1])
    for (const z of [-1, 1]) parts.rod(dark, 0.011, 0.01, [HEATER_X + x * 0.072, 0.005, z * 0.066]);
  parts.box(dark, [0.15, 0.032, 0.003], [HEATER_X, 0.034, front]);
  const flat: Vec3 = [Math.PI / 2, 0, 0];
  parts.rod(steel, 0.0125, 0.012, [HEATER_X - 0.045, 0.034, front + 0.006], flat);
  parts.box(dark, [0.0022, 0.011, 0.002], [HEATER_X - 0.045, 0.039, front + 0.0125]);
  for (let k = 0; k < 7; k++) {
    const a = ((k - 3) * 40 * Math.PI) / 180;
    parts.box(
      enamel,
      [0.0012, 0.003, 0.001],
      [HEATER_X - 0.045 + 0.0155 * Math.sin(a), 0.034 + 0.0155 * Math.cos(a), front + 0.0018],
      [0, 0, -a],
    );
  }
  const lamp = glowing(kit, kit.color('--place-paint'), {
    kelvin: 1400,
    roughness: 0.3,
    metalness: 0,
  });
  const bead = kit.mesh(kit.sphere(0.5), lamp.material, bench);
  bead.scale.setScalar(0.005);
  bead.position.set(HEATER_X + 0.045, 0.034, front + 0.002);

  const coil = glowing(kit, kit.color('--place-ink'), {
    kelvin: 1550,
    roughness: 0.6,
    metalness: 0.2,
  });
  const lining = glowing(kit, kit.color('--place-label'), {
    kelvin: 1450,
    roughness: 0.95,
    metalness: 0,
  });
  if (metal) addFurnace(kit, bench, parts, { coil: coil.material, lining: lining.material });
  else {
    parts.rod(dark, 0.088, 0.008, [HEATER_X, TOP - 0.013, 0]);
    parts.rod(steel, 0.0915, 0.004, [HEATER_X, TOP - 0.013, 0]);
    const ring = kit.mesh(
      kit.geometry(spiral(kit.tier === 'high' ? 220 : 120)),
      coil.material,
      bench,
    );
    ring.position.set(HEATER_X, TOP - 0.0042, 0);
    ring.receiveShadow = true;
  }

  // The vessel and what is in it.
  const floor = TOP + (metal ? 0.012 : 0.0035);
  const vessel = new THREE.Group();
  vessel.position.set(HEATER_X, floor, 0);
  bench.add(vessel);
  addVessel(kit, vessel, { r, height, wall: 0.0022, lip: metal ? 0 : 0.0022, at: [0, 0, 0] });
  if (!metal) addMarks(kit, vessel, r, height);
  const melt = metalLook(kit, o.preset);
  const poolMat = water
    ? kit.own(
        new THREE.MeshStandardMaterial({
          color: kit.color('--place-water'),
          roughness: 0.06,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        }),
      )
    : melt.liquid.material;
  const pool = kit.mesh(kit.cylinder(kit.tier === 'high' ? 48 : 28), poolMat, vessel);
  pool.name = 'pool';
  pool.renderOrder = 3;
  const surfaceDisc = water
    ? kit.mesh(
        kit.geometry(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2)),
        kit.own(
          new THREE.MeshStandardMaterial({
            color: mixLinear(kit.color('--place-water'), kit.color('--place-paint-white'), 0.45),
            roughness: 0.05,
            transparent: true,
            opacity: 0.45,
            depthWrite: false,
          }),
        ),
        vessel,
      )
    : null;
  if (surfaceDisc) surfaceDisc.renderOrder = 4;

  const white = kit.color('--place-paint-white');
  // On the plain stage, nearly white itself, the ice needs its blue to be seen.
  const blue = (share: number) => mixLinear(white, kit.color('--place-water'), share);
  const pieceMat = water
    ? kit.glass(blue(o.place ? 0.1 : 0.45), {
        opacity: 0.42,
        roughness: 0.06,
        rim: { color: o.place ? white : blue(0.8), power: 1.3, strength: 0.4, alpha: 0.55 },
      })
    : melt.solid.material;
  const pieces = kit.instanced(
    kit.geometry(bevelled(1, 1, 1, 0.09, kit.tier === 'high' ? 3 : 1)),
    pieceMat,
    PIECES,
    vessel,
  );
  pieces.name = 'pieces';
  pieces.renderOrder = 2;
  pieces.castShadow = !water;
  const contents = emptyContents(r);

  const bubbles = kit.instanced(
    kit.sphere(0.5),
    water
      ? kit.glass(kit.color('--place-paint-white'), {
          opacity: 0.35,
          roughness: 0.05,
          rim: { color: white, power: 1.4, strength: 0.5, alpha: 0.6 },
        })
      : melt.liquid.material,
    BUBBLES,
    vessel,
  );
  bubbles.name = 'bubbles';
  bubbles.renderOrder = 4;
  const mist = water
    ? addMist(kit, bench, { r, rise: 0.2, at: [HEATER_X, floor + height - 0.01, 0] })
    : null;

  // The stand and what reads the temperature.
  const probeX = HEATER_X + (water ? 0.02 : metal ? 0.012 : -0.004);
  const stand: Vec3 = [-0.245, 0, -0.085];
  let show: (t: number, text: string) => void;
  let trap: Trap | null = null;
  if (water) {
    const thermometer = addThermometer(kit, bench, parts, {
      at: [probeX, floor + 0.014, 0.012],
      stem: height + 0.009,
      length: 0.135,
      lo: -40,
      hi: 110,
      every: 20,
      unit: '°C',
      write: (t) => String(t).replace('-', '−'),
    });
    addStand(kit, parts, {
      at: stand,
      height: 0.41,
      to: [probeX - 0.021, thermometer.top - 0.02, 0.006],
      grip: 0.004,
    });
    show = (t) => {
      thermometer.show(t);
    };
  } else {
    const high = floor + height + (metal ? 0.15 : 0.12);
    const rod = kit.mesh(kit.cylinder(12), steel, bench);
    rod.scale.set(0.0032, high - floor - 0.012, 0.0032);
    rod.position.set(probeX, (high + floor + 0.012) / 2, 0.004);
    const grip = kit.mesh(kit.cylinder(16), dark, bench);
    grip.scale.set(0.0085, 0.05, 0.0085);
    grip.position.set(probeX, high, 0.004);
    rod.castShadow = grip.castShadow = true;
    addStand(kit, parts, {
      at: stand,
      height: 0.39,
      to: [probeX, high - 0.012, 0.004],
      grip: 0.0085,
    });
    const small = new THREE.Group();
    small.scale.setScalar(0.52);
    small.position.set(-0.292, 0, 0.045);
    bench.add(small);
    const meter = addTimer(kit, small, [0, 0, 0]);
    addCable(kit, bench, [probeX, high + 0.024, 0.004], [-0.292, 0.05, 0.004], -0.09);
    show = (_t, text) => {
      meter.show(text);
    };
    if (!metal) trap = addTrap(kit, bench, parts, floor + height, r, melt.liquid.material);
  }

  // The particle picture, in an acrylic case on its own foot.
  const model = new THREE.Group();
  model.scale.setScalar(MODEL);
  model.position.set(MODEL_X, 0.034, 0);
  bench.add(model);
  const half = (BOX_W * MODEL) / 2;
  const tall = BOX_H * MODEL;
  parts.box(dark, [2 * half + 0.03, 0.03, 2 * half + 0.03], [MODEL_X, 0.017, 0]);
  parts.box(steel, [2 * half + 0.01, 0.004, 2 * half + 0.01], [MODEL_X, 0.032, 0]);
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      parts.box(steel, [0.004, tall, 0.004], [MODEL_X + x * half, 0.034 + tall / 2, z * half]);
  for (const s of [-1, 1]) {
    parts.box(steel, [2 * half, 0.004, 0.004], [MODEL_X, 0.034 + tall, s * half]);
    parts.box(steel, [0.004, 0.004, 2 * half], [MODEL_X + s * half, 0.034 + tall, 0]);
  }
  parts.done();
  const glass = kit.glass(kit.color('--place-paint-white'), {
    opacity: 0.1,
    side: THREE.DoubleSide,
  });
  const box = kit.mesh(
    kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1)),
    glass,
    model,
  );
  box.scale.set(BOX_W, BOX_H, BOX_W);
  box.position.set(0, BOX_H / 2, 0);
  box.renderOrder = 8;

  // Lattice sites, ranked from the top layer down (they melt and boil first).
  const solid = new Float32Array(COUNT * 3);
  const liquid = new Float32Array(COUNT * 3);
  const gas = new Float32Array(COUNT * 3);
  let k = 0;
  for (let iy = GRID - 1; iy >= 0; iy--)
    for (let ix = 0; ix < GRID; ix++)
      for (let iz = 0; iz < GRID; iz++) {
        const low0 = R + JIGGLE.solid.far;
        solid.set([(ix - (GRID - 1) / 2) * A, low0 + iy * A, (iz - (GRID - 1) / 2) * A], 3 * k);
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

  const parts216 = kit.instanced(
    kit.tier === 'high' ? kit.sphere(0.6) : kit.geometry(new THREE.IcosahedronGeometry(1, 1)),
    kit.solid(kit.color('--chart-1'), { roughness: 0.35 }),
    COUNT,
    model,
  );
  parts216.name = 'th-parts';
  const m4 = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const turns = Array.from({ length: PIECES }, (_, i) =>
    new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        0.16 * (jitter(i, 21) - 0.5),
        0.5 * (jitter(i, 22) - 0.5),
        0.16 * (jitter(i, 23) - 0.5),
      ),
    ),
  );
  const size = new THREE.Vector3();
  const v = new THREE.Vector3();
  const label = kit.label('', [MODEL_X, BENCH + 0.034 + tall + 0.05, 0], 'strong');
  kit.label(o.texts.model, [MODEL_X, BENCH + 0.017, half + 0.016], 'plain');
  // Two dashed lines: the picture shows a tiny part of what stands in the vessel. White on the
  // photo; the plain stage is nearly white itself.
  const zoom = o.place ? white : kit.color('--text-muted');
  for (const y of [0, 1]) {
    const line = addLine(
      kit,
      [
        [HEATER_X + r, BENCH + floor + 0.024 + 0.006 * y, 0.4 * r],
        [MODEL_X - half, BENCH + 0.034 + tall * y, half],
      ],
      zoom,
      'zoom-line',
    );
    line.computeLineDistances();
    line.material.dashed = true;
    line.material.dashSize = 0.009;
    line.material.gapSize = 0.007;
  }

  let phases = phasesAt(o.stages, 0);
  let now = benchAt(o.stages, 0);
  let reading = '';
  let clock = 0;
  const drawModel = () => {
    const amp = phases.jiggle;
    size.setScalar(R);
    turn.identity();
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
      parts216.setMatrixAt(i, m4.compose(v, turn, size));
    }
    parts216.instanceMatrix.needsUpdate = true;
  };
  const drawBoiling = () => {
    bubbles.visible = now.boiling && contents.level > 0.002;
    mist?.(clock, now.boiling);
    trap?.drip(clock, now.boiling);
    if (!bubbles.visible) return;
    turn.identity();
    for (let i = 0; i < BUBBLES; i++) {
      const p = (jitter(i, 11) + clock * (0.7 + 0.5 * jitter(i, 12))) % 1;
      const s = (0.002 + 0.0052 * p * (0.5 + jitter(i, 13))) * (p > 0.93 ? (1 - p) / 0.07 : 1);
      const far = (r - 0.007) * Math.sqrt(jitter(i, 14));
      const a = 6.283 * jitter(i, 15) + 0.4 * Math.sin(5 * p + i);
      v.set(
        far * Math.cos(a),
        Math.max(s, contents.level * Math.min(1, p * 1.08)),
        far * Math.sin(a),
      );
      bubbles.setMatrixAt(i, m4.compose(v, turn, size.setScalar(Math.max(1e-5, s))));
    }
    bubbles.instanceMatrix.needsUpdate = true;
  };
  const drawVessel = () => {
    fillVessel(contents, r, water, now.melted, now.boiled);
    const h = contents.level;
    pool.visible = h > 1e-5;
    pool.scale.set(r * 0.995, Math.max(1e-5, h), r * 0.995);
    pool.position.y = h / 2;
    trap?.fill(now.boiled * Math.PI * r * r * fullLevel(r, false));
    if (surfaceDisc) {
      surfaceDisc.visible = pool.visible;
      surfaceDisc.scale.setScalar(r * 0.995);
      surfaceDisc.position.y = h + 0.0002;
    }
    pieces.visible = now.melted < 1;
    for (let i = 0; i < PIECES; i++) {
      v.set(contents.xs[i] ?? 0, contents.ys[i] ?? 0, contents.zs[i] ?? 0);
      size.setScalar(Math.max(1e-5, contents.edges[i] ?? 0));
      pieces.setMatrixAt(i, m4.compose(v, turns[i] ?? turn, size));
    }
    pieces.instanceMatrix.needsUpdate = true;
    const on = now.heating ? 1 : 0;
    coil.glow(1.05 * on);
    lining.glow(0.3 * on);
    lamp.glow(0.9 * on);
    melt.heat(now.t + K_OFFSET);
  };
  const setTime = (tau: number) => {
    phases = phasesAt(o.stages, tau);
    now = benchAt(o.stages, tau);
    const text = o.texts.t(phases);
    if (label.element.textContent !== text) label.element.textContent = text;
    reading = o.texts.reading(now.t);
    show(now.t, reading);
    drawVessel();
    drawBoiling();
    drawModel();
  };
  setTime(0);

  const points: Vec3[] = [];
  for (const x of [-0.31, MODEL_X + half + 0.02])
    for (const y of [0, 0.4]) for (const z of [-0.1, 0.1]) points.push([x, BENCH + y, z]);
  return {
    kit,
    bounds: {
      center: [-0.03, BENCH + 0.2, 0],
      radius: 0.36,
      points,
      fitEye: BENCH + 0.36,
      fitMargin: 1.04,
    },
    setTime,
    tick: (dt) => {
      clock += Math.min(dt, 0.05);
      drawModel();
      drawBoiling();
    },
    state: () => ({
      ...phases,
      heating: now.heating,
      boiling: now.boiling,
      collected: trap?.volume() ?? 0,
      level: contents.level,
      reading,
    }),
  };
}

/** A box of w × h × d with bevelled edges, centred. */
function bevelled(w: number, h: number, d: number, bevel: number, steps: number) {
  const [x, y] = [w / 2 - bevel, h / 2 - bevel];
  const face = new THREE.Shape([
    new THREE.Vector2(-x, -y),
    new THREE.Vector2(x, -y),
    new THREE.Vector2(x, y),
    new THREE.Vector2(-x, y),
  ]);
  return new THREE.ExtrudeGeometry(face, {
    depth: d - 2 * bevel,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: steps,
  }).translate(0, 0, bevel - d / 2);
}

/** A flat spiral of heating tube, 5 turns, from the middle to the rim of the plate. */
function spiral(steps: number): THREE.TubeGeometry {
  const points: THREE.Vector3[] = [];
  const turns = 4.6;
  for (let i = 0; i <= steps / 2; i++) {
    const s = i / (steps / 2);
    const a = 2 * Math.PI * turns * s;
    const far = 0.018 + 0.062 * s;
    points.push(new THREE.Vector3(far * Math.cos(a), 0, far * Math.sin(a)));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, 0.0042, 6);
}

/** Printed marks on the beaker's side (equal heights, no numbers: nothing is read there). */
function addMarks(kit: SceneKit, parent: THREE.Object3D, r: number, height: number): void {
  const parts = new Parts(kit, parent);
  const white = kit.solid(kit.color('--place-paint-white'), { roughness: 0.6 });
  const a = -0.62;
  for (let i = 1; i <= 6; i++) {
    const long = i % 2 ? 0.008 : 0.014;
    const turn = a + (0.5 * long) / r;
    const out = r + 0.0026;
    parts.box(
      white,
      [long, 0.0009, 0.0006],
      [out * Math.sin(turn), (height * i) / 7.5, out * Math.cos(turn)],
      [0, turn, 0],
    );
  }
  parts.done();
}

/** The crucible furnace: steel jacket, white lining and glowing coils, cut open towards the view. */
function addFurnace(
  kit: SceneKit,
  parent: THREE.Object3D,
  parts: Parts,
  look: { coil: THREE.Material; lining: THREE.Material },
): void {
  const steel = surface(kit, 'steel');
  const [from, arc] = [1.15, 2 * Math.PI - 2.3];
  const seg = kit.tier === 'high' ? 56 : 28;
  const h = 0.15;
  const y0 = TOP - 0.013;
  const lathe = (points: [number, number][], material: THREE.Material) => {
    const m = kit.mesh(
      kit.geometry(
        new THREE.LatheGeometry(
          points.map(([x, y]) => new THREE.Vector2(x, y)),
          seg,
          from,
          arc,
        ),
      ),
      material,
      parent,
    );
    m.position.set(HEATER_X, y0, 0);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const [inner, mid, outer] = [0.057, 0.079, 0.083];
  lathe(
    [
      [inner, h],
      [inner, 0],
    ],
    look.lining,
  );
  const cap = kit.solid(kit.color('--place-label'), { roughness: 0.95 });
  lathe(
    [
      [mid, h],
      [inner, h],
    ],
    cap,
  );
  lathe(
    [
      [outer, 0],
      [outer, h],
      [mid, h],
    ],
    steel,
  );
  parts.rod(cap, outer, 0.024, [HEATER_X, y0 + 0.012, 0]);
  for (const phi of [from, 2 * Math.PI - from]) {
    const at = (d: number): Vec3 => [HEATER_X + d * Math.sin(phi), y0 + h / 2, d * Math.cos(phi)];
    parts.box(cap, [mid - inner, h, 0.0012], at((inner + mid) / 2), [0, phi - Math.PI / 2, 0]);
    parts.box(steel, [outer - mid, h, 0.0014], at((mid + outer) / 2), [0, phi - Math.PI / 2, 0]);
  }
  const ring: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = (2 * Math.PI * i) / 8;
    ring.push([0.0525 + 0.0031 * Math.cos(a), 0.0031 * Math.sin(a)]);
  }
  const coils = kit.instanced(
    kit.geometry(
      new THREE.LatheGeometry(
        ring.map(([x, y]) => new THREE.Vector2(x, y)),
        seg,
        from,
        arc,
      ),
    ),
    look.coil,
    6,
    parent,
  );
  for (let i = 0; i < 6; i++)
    coils.setMatrixAt(i, new THREE.Matrix4().makeTranslation(HEATER_X, y0 + 0.036 + 0.019 * i, 0));
}

interface Trap {
  /** Fills the bottle with this much liquid (m³). */
  fill: (volume: number) => void;
  volume: () => number;
  /** Drops from the tube while it boils (illustration). */
  drip: (clock: number, on: boolean) => void;
}

/**
 * What covers boiling mercury: a stopper, a tube that leads the vapour away and the closed bottle
 * where it is liquid again, exactly as much as has left the vessel.
 */
function addTrap(
  kit: SceneKit,
  parent: THREE.Object3D,
  parts: Parts,
  mouth: number,
  r: number,
  liquid: THREE.Material,
): Trap {
  const cork = kit.solid(kit.color('--place-tape'), { roughness: 0.9 });
  parts.rod(cork, r + 0.001, 0.014, [HEATER_X, mouth + 0.002, 0]);
  const [x1, y1, z1] = BOTTLE.at;
  const rim = y1 + BOTTLE.height;
  parts.rod(cork, BOTTLE.r + 0.001, 0.014, [x1, rim + 0.002, z1]);
  addVessel(kit, parent, { r: BOTTLE.r, height: BOTTLE.height, wall: 0.0018, at: BOTTLE.at });
  const x0 = HEATER_X + 0.024;
  const top = mouth + 0.035;
  /** Where the tube ends: above the bottle's highest level. */
  const end = rim - 0.014;
  const path = new THREE.CatmullRomCurve3(
    (
      [
        [x0, mouth - 0.012, 0.008],
        [x0, mouth + 0.018, 0.008],
        [x0 + 0.012, top, 0.012],
        [x1 - 0.014, top, z1 + 0.004],
        [x1, top - 0.02, z1],
        [x1, end, z1],
      ] as Vec3[]
    ).map((p) => new THREE.Vector3(...p)),
    false,
    'catmullrom',
    0.35,
  );
  const tube = kit.mesh(
    kit.geometry(new THREE.TubeGeometry(path, 40, 0.0032, 8)),
    kit.glass(kit.color('--place-paint-white'), { opacity: 0.4, roughness: 0.08 }),
    parent,
  );
  tube.renderOrder = 9;
  const pool = kit.mesh(kit.cylinder(kit.tier === 'high' ? 48 : 28), liquid, parent);
  pool.name = 'collected';
  const drop = kit.mesh(kit.sphere(0.4), liquid, parent);
  let height = 0;
  return {
    fill: (volume) => {
      height = volume / (Math.PI * BOTTLE.r ** 2);
      pool.visible = height > 1e-5;
      pool.scale.set(BOTTLE.r * 0.995, Math.max(1e-5, height), BOTTLE.r * 0.995);
      pool.position.set(x1, y1 + height / 2, z1);
    },
    volume: () => height * Math.PI * BOTTLE.r ** 2,
    drip: (clock, on) => {
      drop.visible = on;
      const p = (1.6 * clock) % 1;
      drop.scale.setScalar(0.0032 * Math.min(1, 4 * p));
      drop.position.set(x1, end - (end - y1 - height) * p * p, z1);
    },
  };
}

/** The metal of a preset, solid and molten: it glows as a hot body does (illustration). */
function metalLook(kit: SceneKit, preset: Preset) {
  const [steel, ink, coil] = ['--place-steel', '--place-ink', '--place-coil'].map((c) =>
    kit.color(c),
  ) as [string, string, string];
  const color =
    preset === 'copper'
      ? coil
      : preset === 'iron'
        ? mixLinear(steel, ink, 0.45)
        : preset === 'lead'
          ? mixLinear(steel, ink, 0.6)
          : steel;
  const solid = glowing(kit, color, { kelvin: 1000, roughness: 0.42, metalness: 0.75 });
  const liquid = glowing(kit, color, { kelvin: 1000, roughness: 0.12, metalness: 0.9 });
  return {
    solid,
    liquid,
    heat: (kelvin: number) => {
      // Dull red from about 800 K, bright from about 1 400 K; then it no longer mirrors the room.
      const share = Math.min(0.95, Math.max(0, (kelvin - 800) / 600) ** 1.6);
      for (const m of [solid, liquid]) {
        m.heat(1.25 * kelvin);
        m.glow(share);
        m.material.color.set(color).multiplyScalar(1 - 0.8 * share);
      }
    },
  };
}
