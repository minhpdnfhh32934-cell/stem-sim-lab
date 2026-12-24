/**
 * The 3D scene of "Tụ điện" (three.js, on the biology scene kit): the capacitors of
 * `capacitor3d` as pairs of plates (+ --chart-4, − --chart-1, as in 2D), the wires that join them
 * to the source, and the charge on them as dots (two instanced meshes: + and −), recounted from the engine's state by
 * `setTime` / `tick` without allocating.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, type Vec3 } from '../view3d/arrow';
import {
  DOTS_MAX,
  GAP,
  SOURCE_GAP,
  capLayout,
  circuit3d,
  dotSpot,
  dotsFor,
  largestCharge,
} from './capacitor3d';
import { CP } from './engine';
import type { Bank } from './model';

export interface CapacitorScene extends Bio3DScene {
  state(): { dots: number[] };
}

export function buildCapacitorScene(
  kit: SceneKit,
  /** `source`: the source's name for the engine's state ("U = 18 V" half way). */
  o: {
    bank: Bank;
    names: string[];
    source: (state: Float64Array | null) => string;
    read: () => Float64Array | null;
  },
): CapacitorScene {
  const { bank } = o;
  const caps = capLayout(bank);
  const plus = kit.color('--chart-4');
  const minus = kit.color('--chart-1');
  const box = kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1));
  const wire = kit.color('--text-muted');

  caps.forEach((c, i) => {
    const [x, y, z] = c.center;
    for (const [dx, color] of [
      [-GAP / 2, plus],
      [GAP / 2, minus],
    ] as const) {
      // Half see-through: the charge on the inner faces shows from every side.
      const plate = kit.mesh(box, kit.glass(color, { opacity: 0.55 }));
      plate.scale.set(0.05, c.side, c.side);
      plate.position.set(x + dx, y, z);
    }
    kit.label(o.names[i] ?? '', [x, y + c.side / 2 + 0.3, z], 'strong');
  });

  // The circuit: wires that stop at the plates, and the source (long plate +, short plate −).
  const circuit = circuit3d(bank);
  for (const w of circuit.wires) addLine(kit, w, wire, 'cap-wire');
  const [sx, sy, sz] = circuit.source;
  const metal = kit.solid(kit.color('--text'), { roughness: 0.4 });
  for (const [side, thick, tall] of [
    [-1, 0.05, 0.6],
    [1, 0.1, 0.32],
  ] as const) {
    const plate = kit.mesh(box, metal);
    plate.scale.set(thick, tall, tall);
    plate.position.set(sx + (side * SOURCE_GAP) / 2, sy, sz);
  }
  kit.label('+', [sx - SOURCE_GAP / 2 - 0.2, sy + 0.22, sz], 'muted');
  kit.label('−', [sx + SOURCE_GAP / 2 + 0.2, sy + 0.22, sz], 'muted');
  const sourceTag = kit.label(o.source(o.read()), [sx, sy - 0.55, sz], 'strong').element;

  // The charge: + dots on the + plates, − dots on the − plates.
  const total = DOTS_MAX * caps.length;
  const dot = kit.sphere(0.5);
  const plusDots = kit.instanced(dot, kit.solid(plus), total);
  const minusDots = kit.instanced(dot, kit.solid(minus), total);
  plusDots.name = 'cap-plus';
  minusDots.name = 'cap-minus';
  const m4 = new THREE.Matrix4();
  const one = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const size = new THREE.Vector3().setScalar(0.045);
  const qMax = largestCharge(bank);
  const dots = caps.map(() => 0);
  const spots = caps.map((c) => Array.from({ length: DOTS_MAX }, (_, j) => dotSpot(j, c.side)));
  // Every frame while charging: nothing allocated but the source's name.
  const place = () => {
    const s = o.read();
    const source = o.source(s);
    if (sourceTag.textContent !== source) sourceTag.textContent = source;
    let k = 0;
    caps.forEach((c, i) => {
      const n = Math.min(DOTS_MAX, dotsFor(c.C, s?.[CP.U1 + i] ?? 0, qMax));
      dots[i] = n;
      for (let j = 0; j < n; j++) {
        const [dy, dz] = spots[i]?.[j] ?? [0, 0];
        // On the inner faces, where the charge sits (facing each other across the gap).
        pos.set(c.center[0] - GAP / 2 + 0.07, c.center[1] + dy, c.center[2] + dz);
        plusDots.setMatrixAt(k, m4.compose(pos, one, size));
        pos.set(c.center[0] + GAP / 2 - 0.07, c.center[1] + dy, c.center[2] + dz);
        minusDots.setMatrixAt(k, m4.compose(pos, one, size));
        k++;
      }
    });
    plusDots.count = k;
    minusDots.count = k;
    plusDots.instanceMatrix.needsUpdate = true;
    minusDots.instanceMatrix.needsUpdate = true;
  };
  place();

  // Framed by every end of the wires and every plate, the source's name included.
  const reach = Math.max(...caps.map((c) => c.side)) / 2 + 0.45;
  const at = [...circuit.wires.flat(), [sx, sy - 0.7, sz] as Vec3];
  const [xs, ys, zs] = [0, 1, 2].map((k) => at.map((v) => v[k] ?? 0)) as [
    number[],
    number[],
    number[],
  ];
  const lo: Vec3 = [Math.min(...xs), Math.min(-reach, ...ys), Math.min(...zs) - reach];
  const hi: Vec3 = [Math.max(...xs), reach, Math.max(reach, ...zs)];
  const points = [lo[0], hi[0]].flatMap((x) =>
    [lo[1], hi[1]].flatMap((y) => [lo[2], hi[2]].map((z): Vec3 => [x, y, z])),
  );
  return {
    kit,
    bounds: {
      center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
      radius: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2,
      points,
    },
    setTime: place,
    tick: place,
    state: () => ({ dots: [...dots] }),
  };
}
