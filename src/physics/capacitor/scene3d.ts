/**
 * The 3D scene of "Tụ điện" (three.js, on the 3D scene kit; metres): a circuit board standing on
 * the bench, wired as `circuit3d` says to a supply whose display reads the source's present
 * voltage. Each column has the real component, its voltmeter (the pointer at the engine's Uᵢ) and,
 * enlarged above, its two plates with the charge on them as + and − signs and the field lines
 * between them (three instanced meshes), recounted by `setTime` / `tick` without building anything.
 */
import * as THREE from 'three';
import type { Locale } from '@/app/i18n/types';
import { NEUTRAL, type Bio3DScene, type SceneKit, type Vec3 } from '@/biology/view3d/kit';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  Built,
  METER,
  SUPPLY,
  addLead,
  addMeter,
  addSocket,
  addSupply,
  benchMaterials,
  meterRange,
  type Socket,
} from '../view3d/electricBench';
import { enterPlace, type Place } from '../view3d/place';
import { addBench, canvasOf, printed } from '../view3d/props';
import {
  BOARD,
  DOTS_MAX,
  DOTS_PER_LINE,
  GAP,
  LINES_MAX,
  RING,
  TERMINAL,
  TURN,
  capLayout,
  cell,
  circuit3d,
  dotSpot,
  dotsFor,
  largestCharge,
  lineHeight,
  sizeShare,
  terminals,
  type P2,
} from './capacitor3d';
import { CP } from './engine';
import { parts, type Bank } from './model';

/** From the front, a step to the left: the supply and the board side by side. */
export const CAPACITOR_VIEW: Vec3 = [-0.1, 0, 1];

const BENCH = 0.75;
/** Middle of the enlarged plates before the board (m). */
const ZOOM_Z = 0.105;

export interface CapacitorTexts {
  /** "C₁ = 2 µF" */
  names: string[];
  /** What is printed on each component: capacitance, highest voltage. */
  printed: [string, string][];
  /** The supply's display at the engine's state. */
  source: (state: Float64Array | null) => string;
  /** The reading beside voltmeter i: "U₁ = 16,6 V". */
  meter: (i: number, U: number) => string;
}

export interface CapacitorScene extends Bio3DScene {
  state(): { dots: number[]; lines: number; source: string; meters: number[] };
}

/** The sleeve of a capacitor with its print facing the viewer (the axis lies along x). */
function sleeve(kit: SceneKit, [top, bottom]: [string, string]): THREE.Material {
  const [W, H] = [512, 350];
  const ctx = canvasOf(W, H);
  if (ctx) {
    ctx.fillStyle = kit.color('--place-water');
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = kit.color('--place-label');
    ctx.fillRect(0, 12, W, 10);
    ctx.fillRect(0, H - 22, W, 10);
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 74px Inter, sans-serif';
    ctx.fillText(top, 0, -38, H * 0.8);
    ctx.font = '600 58px Inter, sans-serif';
    ctx.fillText(bottom, 0, 40, H * 0.8);
  }
  const map = printed(kit, ctx);
  return kit.own(
    new THREE.MeshPhysicalMaterial({
      color: map ? NEUTRAL : kit.color('--place-water'),
      map,
      roughness: 0.38,
      clearcoat: 0.6,
      clearcoatRoughness: 0.3,
    }),
  );
}

/** The perforated panel of a circuit board. */
function pegboard(kit: SceneKit, w: number, h: number): THREE.Material {
  const ctx = canvasOf(64, 64);
  if (ctx) {
    ctx.fillStyle = kit.color('--place-label');
    ctx.fillRect(0, 0, 64, 64);
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = kit.color('--place-ink');
    ctx.beginPath();
    ctx.arc(32, 32, 6, 0, 2 * Math.PI);
    ctx.fill();
  }
  const map = printed(kit, ctx);
  if (map) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(Math.round(w / 0.02), Math.round(h / 0.02));
  }
  return kit.own(
    new THREE.MeshStandardMaterial({
      color: map ? NEUTRAL : kit.color('--place-label'),
      map,
      roughness: 0.75,
      // White enamel in a room lit from above: a little light of its own keeps it white.
      emissive: map ? NEUTRAL : kit.color('--place-label'),
      emissiveMap: map,
      emissiveIntensity: 0.16,
    }),
  );
}

export function buildCapacitorScene(
  kit: SceneKit,
  o: {
    bank: Bank;
    texts: CapacitorTexts;
    locale: Locale;
    place: Place | null;
    read: () => Float64Array | null;
  },
): CapacitorScene {
  const { bank, texts, place } = o;
  const caps = capLayout(bank);
  const ends = terminals(bank);
  const circuit = circuit3d(bank);
  const lastX = ends[ends.length - 1]?.[1][0] ?? 0;
  const left = circuit.input.plus[0] - 0.035;
  const right = lastX + 0.06;
  const width = right - left;
  const middle = (left + right) / 2;
  const supplyX = left - 0.05 - SUPPLY.w / 2;
  /** So near the board each column is seen from another side: its plates turn along (the eye's place, roughly). */
  const span = right - supplyX + SUPPLY.w / 2;
  const slant = (x: number) => (x - (right + supplyX) / 2 + 0.1 * span) / Math.max(1.3, 1.3 * span);
  const turnAt = (x: number) => TURN - Math.atan(slant(x));
  /** Standing before the board, they are moved so as to be seen in the middle of their ring. */
  const zoomX = (x: number) => x - 1.25 * slant(x) * ZOOM_Z;
  if (place)
    enterPlace(kit, place, {
      ground: 12,
      shadow: { center: [(supplyX + right) / 2, BENCH + 0.25, 0], radius: 1.1 },
    });
  addBench(kit, place?.things.wood ?? null, {
    width: Math.max(1.5, right - supplyX + SUPPLY.w + 0.4),
    depth: 0.7,
    height: BENCH,
    x: (supplyX + right) / 2,
  });

  /** Everything on the bench: x along it, y above its top, z = 0 the front of the board. */
  const top = new THREE.Group();
  top.position.y = BENCH;
  kit.scene.add(top);
  const mat = benchMaterials(kit);
  const b = new Built(kit, top);

  // ---- The board: panel, frame, feet.
  const height = BOARD.top + 0.012;
  const panel = kit.mesh(
    kit.geometry(new THREE.PlaneGeometry(width, height - 0.012)),
    pegboard(kit, width, height),
    top,
  );
  panel.position.set(middle, height / 2 + 0.006, 0);
  panel.receiveShadow = true;
  b.box(mat.paper, [width, height - 0.012, 0.012], [middle, height / 2 + 0.006, -0.0065]);
  for (const y of [0.012, height + 0.006])
    b.box(mat.metal, [width + 0.024, 0.014, 0.026], [middle, y, -0.006], 0.003);
  for (const x of [left - 0.006, right + 0.006])
    b.box(mat.metal, [0.014, height, 0.026], [x, height / 2 + 0.006, -0.006], 0.003);
  for (const x of [left + 0.05, right - 0.05])
    b.box(mat.dark, [0.03, 0.02, 0.24], [x, 0.01, -0.03], 0.005);

  // ---- The circuit: stiff insulated wires on the board, a brass terminal where they meet.
  const colours = { plus: mat.red, minus: mat.dark, link: mat.yellow };
  const WIRE = 0.0032;
  const Z = 0.008;
  const at3 = ([x, y]: P2, z = Z): Vec3 => [x, y, z];
  for (const { node, points } of circuit.wires)
    points.forEach((p, i) => {
      const before = points[i - 1];
      if (before) b.bar(colours[node], WIRE, at3(before), at3(p));
      b.add(colours[node], new THREE.SphereGeometry(WIRE, 10, 8), at3(p));
    });
  const socket = (p: P2, colour: THREE.Material): Socket =>
    addSocket(b.from(), mat, colour, at3(p, 0.004));
  const input = {
    plus: socket(circuit.input.plus, mat.red),
    minus: socket(circuit.input.minus, mat.shell),
  };

  // ---- Each column: component, voltmeter, the ring round its enlarged plates.
  const full = meterRange(Math.max(...parts(bank).map((p) => p.U)));
  const plateMaterials = [
    kit.glass(kit.color('--chart-4'), { opacity: 0.42 }),
    kit.glass(kit.color('--chart-1'), { opacity: 0.42 }),
  ] as const;
  const clear = new Built(kit, top);
  const meters = caps.map(({ C, x, side }, i) => {
    const posts = [
      socket([x - TERMINAL, BOARD.part], mat.red),
      socket([x + TERMINAL, BOARD.part], mat.shell),
    ] as const;
    // The component: a cylinder on its two leads, larger for a larger capacitance.
    const r = 0.016 + 0.007 * sizeShare(bank, C);
    const long = 0.092;
    const front = r + 0.004;
    const body = kit.mesh(
      kit.geometry(
        new THREE.CylinderGeometry(r, r, long, 40, 1, true, Math.PI).rotateZ(-Math.PI / 2),
      ),
      sleeve(kit, texts.printed[i] ?? ['', '']),
      top,
    );
    body.position.set(x, BOARD.part, front);
    body.castShadow = true;
    const along: Vec3 = [0, 0, Math.PI / 2];
    for (const s of [-1, 1]) {
      b.rod(mat.dark, r * 0.93, 0.006, [x + s * (long / 2 - 0.001), BOARD.part, front], along);
      b.rod(mat.metal, r * 0.55, 0.004, [x + s * (long / 2 + 0.003), BOARD.part, front], along);
      b.wire(mat.metal, 0.0016, [
        [x + s * (long / 2 + 0.003), BOARD.part, front],
        [x + s * (TERMINAL - 0.022), BOARD.part, front],
        [x + s * TERMINAL, BOARD.part, 0.012],
      ]);
    }
    // Its voltmeter, across its two terminals.
    const meter = addMeter(kit, b, mat, top, {
      at: [x, BOARD.meter, 0.002],
      unit: 'V',
      full,
      locale: o.locale,
      name: `cap-meter-${String(i + 1)}`,
    });
    for (const [s, from, to] of [
      [-1, meter.plus, posts[0]],
      [1, meter.minus, posts[1]],
    ] as const)
      addLead(
        b,
        s < 0 ? mat.red : mat.dark,
        from,
        to,
        [
          [x + s * 0.09, BOARD.meter + 0.045, METER.d + 0.035],
          [x + s * 0.096, BOARD.meter + 0.15, METER.d + 0.012],
        ],
        0.0018,
      );
    // Two lines from the component to the ring: what stands in the ring is the inside, enlarged.
    b.from();
    b.add(mat.dark, new THREE.TorusGeometry(RING, 0.0011, 6, 56), [x, BOARD.zoom, 0.002]);
    for (const s of [-1, 1])
      b.bar(
        mat.dark,
        0.0008,
        [x + s * 0.03, BOARD.part + r, 0.002],
        [x + s * RING * 0.8, BOARD.zoom - RING * 0.6, 0.002],
        6,
      );
    // The plates, each on its own lead.
    clear.from([zoomX(x), BOARD.zoom, ZOOM_Z], turnAt(x));
    b.from([zoomX(x), BOARD.zoom, ZOOM_Z], turnAt(x));
    [-1, 1].forEach((s, k) => {
      clear.box(plateMaterials[k as 0 | 1], [0.004, side, side], [(s * GAP) / 2, 0, 0], 0.001);
      b.bar(
        k === 0 ? mat.red : mat.dark,
        0.0026,
        [(s * GAP) / 2, -side / 2 - 0.018, 0],
        [(s * GAP) / 2, -side / 2, 0],
      );
    });
    b.from();
    kit
      .label(texts.names[i] ?? '', [x, BENCH + BOARD.zoom + RING + 0.004, 0.02], 'strong')
      .center.set(0.5, 0.75);
    // Under its meter, below the board's edge: on the meter it would cover the two terminals. Three
    // of them side by side are wider than their meters on a small stage: the middle one stands a
    // line lower, always, so that no name has to jump out of another's way.
    const reading = kit.label(texts.meter(i, 0), [x, BENCH, METER.d], 'plain');
    reading.center.set(0.5, caps.length === 3 && i === 1 ? -1.1 : 0);
    return { ...meter, tag: reading.element };
  });
  clear.done(false);

  // ---- The supply and its two leads to the board.
  const supply = addSupply(kit, b, mat, top, [supplyX, 0, 0.02], 0.16);
  addLead(b, mat.red, supply.plus, input.plus, [
    [supply.plus.at[0] + 0.015, 0.006, supply.plus.at[2] + 0.07],
    [supply.minus.at[0] + 0.07, 0.006, supply.minus.at[2] + 0.1],
    [left - 0.05, 0.03, 0.17],
    [left - 0.012, 0.17, 0.11],
  ]);
  addLead(b, mat.dark, supply.minus, input.minus, [
    [supply.minus.at[0] + 0.02, 0.006, supply.minus.at[2] + 0.06],
    [left - 0.05, 0.006, 0.13],
  ]);
  b.done();

  // ---- The charge: + signs on the + plates, − signs on the − plates, on the inner faces.
  const total = DOTS_MAX * caps.length;
  const unit = (plus: boolean) => () => {
    const bar = (y: number, z: number) => new THREE.BoxGeometry(0.22, y, z);
    if (!plus) return bar(0.3, 0.86);
    const [one, two] = [bar(0.26, 1), bar(1, 0.26)];
    const cross = mergeGeometries([one, two]);
    one.dispose();
    two.dispose();
    return cross;
  };
  const signs = ([true, false] as const).map((plus) => {
    const mesh = kit.instanced(
      kit.shared(plus ? 'sign-plus' : 'sign-minus', unit(plus)),
      kit.solid(kit.color(plus ? '--chart-4' : '--chart-1'), { roughness: 0.4 }),
      total,
      top,
    );
    mesh.name = plus ? 'cap-plus' : 'cap-minus';
    return mesh;
  });
  /** Where sign j of capacitor i stands: on its + plate, on its − plate. */
  const spots = caps.map(({ x, side }) => {
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turnAt(x), 0));
    const size = new THREE.Vector3().setScalar(cell(side) * 0.62);
    return Array.from({ length: DOTS_MAX }, (_, j) => {
      const [dy, dz] = dotSpot(j, side);
      return [-1, 1].map((s) => {
        const at = new THREE.Vector3(s * (GAP / 2 - 0.0035), dy, dz).applyQuaternion(turn);
        at.add(new THREE.Vector3(zoomX(x), BOARD.zoom, ZOOM_Z));
        return new THREE.Matrix4().compose(at, turn, size);
      });
    });
  });
  // Field lines from the + plate to the − plate, their heads in the open gap.
  const arrow = () => {
    const [r, long] = [0.0013, GAP - 0.006];
    const parts = [
      new THREE.CylinderGeometry(r, r, long, 8),
      new THREE.ConeGeometry(0.0046, 0.014, 12).translate(0, 0.007, 0),
    ];
    const g = mergeGeometries(parts).rotateZ(-Math.PI / 2);
    for (const p of parts) p.dispose();
    return g;
  };
  const field = kit.instanced(
    kit.shared('cap-arrow', arrow),
    kit.solid(kit.color('--chart-5'), { roughness: 0.4 }),
    LINES_MAX * caps.length,
    top,
  );
  field.name = 'cap-field';
  const lineSpots = caps.map(({ x, side }) =>
    Array.from({ length: LINES_MAX }, (_, j) =>
      new THREE.Matrix4()
        .makeRotationY(turnAt(x))
        .setPosition(zoomX(x), BOARD.zoom + lineHeight(j, side), ZOOM_Z),
    ),
  );
  const qMax = largestCharge(bank);
  const dots = caps.map(() => 0);
  // Every frame while charging: nothing allocated but the readings.
  const update = () => {
    const s = o.read();
    supply.show(texts.source(s));
    let k = 0;
    let lines = 0;
    caps.forEach((c, i) => {
      const U = s?.[CP.U1 + i] ?? 0;
      const meter = meters[i];
      if (meter) {
        meter.set(U);
        const text = texts.meter(i, U);
        if (meter.tag.textContent !== text) meter.tag.textContent = text;
      }
      const n = Math.min(DOTS_MAX, dotsFor(c.C, U, qMax));
      dots[i] = n;
      for (let j = 0; j < n; j++) {
        const spot = spots[i]?.[j];
        if (!spot) continue;
        signs.forEach((mesh, side) => {
          const m4 = spot[side];
          if (m4) mesh.setMatrixAt(k, m4);
        });
        k++;
      }
      for (let j = 0; j < Math.floor(n / DOTS_PER_LINE); j++) {
        const spot = lineSpots[i]?.[j];
        if (spot) field.setMatrixAt(lines++, spot);
      }
    });
    field.count = lines;
    field.instanceMatrix.needsUpdate = true;
    for (const mesh of signs) {
      mesh.count = k;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  update();

  const first = supplyX - SUPPLY.w / 2 - 0.02;
  const points: Vec3[] = [];
  for (const x of [left, right])
    for (const y of [0, BOARD.top + 0.03]) points.push([x, BENCH + y, 0]);
  points.push([first, BENCH, 0.12], [first, BENCH + SUPPLY.h, 0.12], [right, BENCH, 0.1]);
  return {
    kit,
    bounds: {
      center: [(first + right) / 2, BENCH + BOARD.top / 2, 0.03],
      radius: Math.hypot((right - first) / 2, BOARD.top / 2),
      points,
      fitMargin: 1.02,
      fitEye: BENCH + BOARD.part + 0.05,
    },
    setTime: update,
    tick: update,
    state: () => ({
      dots: [...dots],
      lines: field.count,
      source: supply.text(),
      meters: meters.map((m) => m.reading()),
    }),
  };
}
