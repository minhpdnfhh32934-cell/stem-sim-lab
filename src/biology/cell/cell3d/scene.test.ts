import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawStats } from '@/ui/three/drawStats';
import { DEFAULT_VIEW } from '@/ui/three/frame';
import { SceneKit } from '../../view3d/kit';
import { expectAllFreed, testKit } from '../../view3d/testing';
import { CELL_KINDS, partsFor, type CellKind, type PartId } from '../parts';
import { cellLayout } from './layout';
import { DOT_R } from './names';
import { CONTAINERS, buildCellScene, drawCellModel, pieceColor } from './scene';

afterEach(() => {
  vi.restoreAllMocks();
});

const names = (kind: CellKind) => Object.fromEntries(partsFor(kind).map((p) => [p, p]));

/** A tap aimed from the front (+z) straight at `at`. */
function rayAt(at: [number, number, number]): THREE.Raycaster {
  const ray = new THREE.Raycaster();
  ray.set(new THREE.Vector3(at[0], at[1], 40), new THREE.Vector3(0, 0, -1));
  return ray;
}

describe.each(CELL_KINDS)('3D %s cell', (kind) => {
  it.each(['low', 'medium', 'high'] as const)(
    '%s tier: builds, names its parts, frees everything',
    (tier) => {
      const { kit, track, start } = testKit(tier);
      const sc = buildCellScene(kit, { kind, names: names(kind) });
      const st = sc.state?.() as { parts: PartId[]; named: PartId[] };
      expect(new Set(st.named)).toEqual(new Set(partsFor(kind)));
      expect(sc.bounds.radius).toBeGreaterThan(4);
      expectAllFreed(kit, track, start);
    },
  );

  it('a tap picks an organelle, not the shells around it; the pick is outlined, then cleared', () => {
    const { kit } = testKit('medium');
    const sc = buildCellScene(kit, { kind, names: null });
    kit.scene.updateMatrixWorld(true);
    // Aimed at the middle of the cell: shells and cytoplasm are hit first, an organelle wins.
    const picked = sc.pick?.(rayAt(kind === 'bacterium' ? [0.2, 0, 0] : [0, 0, 0]));
    expect(picked).not.toBeNull();
    expect(CONTAINERS.has(picked as PartId)).toBe(false);
    expect(partsFor(kind)).toContain(picked);
    // Outside the cell: nothing.
    expect(sc.pick?.(rayAt([30, 30, 0]))).toBeNull();
    sc.select?.(picked ?? null);
    expect(sc.state?.()).toMatchObject({ selected: picked });
    sc.select?.(null);
    expect(sc.state?.()).toMatchObject({ selected: null });
    kit.dispose();
  });

  it('from every side, a name ends on its own part, never behind a wall or a large organelle', () => {
    const { kit } = testKit('medium');
    const sc = buildCellScene(kit, { kind, names: names(kind) });
    kit.scene.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera();
    const named = () => sc.callouts?.(camera) ?? [];
    camera.position.set(...DEFAULT_VIEW).setLength(25);
    expect(new Set(named().map((c) => c.id))).toEqual(new Set(partsFor(kind)));
    const { layers } = cellLayout(kind);
    const hides = new Set<string>([...layers.map((l) => l.part), 'nucleus', 'vacuole']);
    const ray = new THREE.Raycaster();
    const wrong: string[] = [];
    let some = 0;
    for (const y of [-14, 0, 5, 10, 15, 24])
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * 2 * Math.PI;
        camera.position.set(25 * Math.sin(a), y, 25 * Math.cos(a));
        const seen = named();
        if (seen.length > 1 && seen.length < partsFor(kind).length) some++;
        for (const c of seen) {
          const to = new THREE.Vector3(...c.point).sub(camera.position);
          // Up to just before the name's end: what it ends on is not in its way.
          ray.far = to.length() - 0.3;
          ray.set(camera.position, to.normalize());
          const before = sc.pick?.(ray);
          if (before && before !== c.id && hides.has(before))
            wrong.push(`${c.id} behind ${before} from ${k}/${y}`);
        }
      }
    expect(wrong).toEqual([]);
    expect(some).toBeGreaterThan(0);
    kit.dispose();
  });

  it('from every side, a name whose end is in plain sight is there', () => {
    const { kit } = testKit('medium');
    const sc = buildCellScene(kit, { kind, names: names(kind) });
    kit.scene.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(...DEFAULT_VIEW).setLength(25);
    const all = sc.callouts?.(camera) ?? [];
    expect(all).toHaveLength(partsFor(kind).length);
    const ray = new THREE.Raycaster();
    const [from, to] = [new THREE.Vector3(), new THREE.Vector3()];
    const [right, up] = [new THREE.Vector3(), new THREE.Vector3()];
    // In plain sight: nothing else is drawn before any of the dot that ends the name's line, its
    // middle and its edge (`DOT_R`, about 5 px as the view opens). Where a silhouette cuts through
    // the dot, either answer is right.
    const plain = (id: string, point: readonly [number, number, number]) => {
      to.set(...point).sub(camera.position);
      right.crossVectors(to, camera.up).setLength(DOT_R);
      up.crossVectors(right, to).setLength(DOT_R);
      return [null, 0, 1, 2, 3, 4, 5, 6, 7].every((k) => {
        from.copy(camera.position);
        if (k !== null)
          from
            .addScaledVector(right, Math.cos((k * Math.PI) / 4))
            .addScaledVector(up, Math.sin((k * Math.PI) / 4));
        ray.far = to.length() - 0.02;
        ray.set(from, to.clone().normalize());
        const before = sc.pick?.(ray) ?? null;
        return before === null || before === id;
      });
    };
    const missing: string[] = [];
    let hidden = 0;
    const look = (x: number, y: number, z: number) => {
      camera.position.set(x, y, z);
      const named = sc.callouts?.(camera) ?? [];
      for (const c of all) {
        if (named.includes(c)) continue;
        hidden++;
        if (plain(c.id, c.point)) missing.push(`${c.id} from ${[x, y, z].map(Math.round).join()}`);
      }
    };
    for (const y of [-14, -7, 0, 5, 10, 15, 20, 24])
      for (let k = 0; k < 24; k++) {
        const [a, r] = [(k / 24) * 2 * Math.PI, Math.sqrt(625 - y * y)];
        look(r * Math.sin(a), y, r * Math.cos(a));
      }
    expect(missing).toEqual([]);
    expect(hidden).toBeGreaterThan(0);
    kit.dispose();
  });

  it('asks what is seen again only when the camera has moved', () => {
    const { kit } = testKit('medium');
    const sc = buildCellScene(kit, { kind, names: names(kind) });
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 24, 7);
    const first = sc.callouts?.(camera);
    sc.tick?.(0.1);
    expect(sc.callouts?.(camera)).toBe(first);
    camera.position.set(0, -24, 7);
    expect(sc.callouts?.(camera)).not.toEqual(first);
    kit.dispose();
  });
});

it('the plant cell’s peroxisome, seen past the end of the vacuole, keeps its name', () => {
  const { kit } = testKit('medium');
  const sc = buildCellScene(kit, { kind: 'plant', names: names('plant') });
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(15, 16, -12);
  expect(sc.callouts?.(camera).map((c) => c.id)).toContain('peroxysome');
  kit.dispose();
});

describe('the slow motion', () => {
  it('moves what is drawn as moving, and nothing leaves its cell', () => {
    for (const kind of CELL_KINDS) {
      const { kit } = testKit('medium');
      const sc = buildCellScene(kit, { kind, names: null });
      const read = () => {
        const out: number[] = [];
        kit.scene.traverse((o) => {
          if (o instanceof THREE.InstancedMesh)
            out.push(...(o.instanceMatrix.array as Float32Array));
          else if (o instanceof THREE.Mesh) out.push(...o.quaternion.toArray());
        });
        return out;
      };
      const still = read();
      for (let i = 0; i < 200; i++) sc.tick?.(0.25);
      const moved = read();
      const most = Math.max(...moved.map((v, i) => Math.abs(v - (still[i] ?? 0))));
      expect(most, kind).toBeGreaterThan(0.01);
      // Vesicles stay between the ER and the membrane; organelles only sway.
      expect(Math.max(...moved.map(Math.abs)), kind).toBeLessThan(6.2);
      kit.dispose();
    }
  });
});

it('the flagellum turns so that its wave runs away from the cell', () => {
  const { kit } = testKit('medium');
  const m = drawCellModel(kit, cellLayout('bacterium'));
  const mesh = [...m.partOf].find(([, part]) => part === 'flagellum')?.[0] as THREE.Mesh;
  const pos = mesh.geometry.getAttribute('position');
  const normal = mesh.geometry.getAttribute('normal');
  /** The tube cut across at distance x from the pole: its vertices and their middle. */
  const cut = (x: number) => {
    const at = Array.from({ length: pos.count }, (_, i) => i).filter(
      (i) => Math.abs(pos.getX(i) - x) < 0.03,
    );
    const mean = (of: (i: number) => number) => at.reduce((s, i) => s + of(i), 0) / at.length;
    return { at, y: mean((i) => pos.getY(i)), z: mean((i) => pos.getZ(i)) };
  };
  const [near, far] = [cut(1.5), cut(1.6)];
  const along = near.y * far.z - near.z * far.y;
  const still = mesh.quaternion.clone().invert();
  m.tick(0.1);
  const turn = still.multiply(mesh.quaternion);
  // Counter-clockwise seen from outside (about +x, out of the cell), on a left-handed helix.
  expect(turn.x).toBeGreaterThan(0.05);
  expect(Math.hypot(turn.y, turn.z)).toBeLessThan(1e-6);
  expect(along).toBeLessThan(0);
  // Its surface faces outwards.
  for (const i of near.at)
    expect(
      normal.getY(i) * (pos.getY(i) - near.y) + normal.getZ(i) * (pos.getZ(i) - near.z),
    ).toBeGreaterThan(0);
  kit.dispose();
});

/**
 * Draw calls and triangles per cell and tier, measured with drawStats (2026-12-25, the cut-open
 * cells). The number of organelles is the same on every tier (the layout has no tier); only the
 * segments change.
 */
const BUDGET: Record<'low' | 'medium' | 'high', Record<CellKind, [number, number]>> = {
  low: { bacterium: [10, 20864], animal: [24, 43876], plant: [25, 45000] },
  medium: { bacterium: [10, 26976], animal: [24, 55636], plant: [25, 59152] },
  high: { bacterium: [10, 54320], animal: [24, 119136], plant: [25, 130496] },
};

describe('colours', () => {
  it('organelles keep the 2D picture’s colour; walls, membranes and cytoplasm are muted', () => {
    // Distinct token values (the test kit answers one grey for every token).
    const TOKENS: Record<string, string> = {
      '--chart-1': '#0072b2',
      '--chart-5': '#cc79a7',
      '--chart-7': '#f0e442',
      '--subject-biology': '#16804a',
      '--chart-2': '#e69f00',
      '--chart-3': '#009e73',
      '--chart-4': '#d55e00',
      '--chart-6': '#56b4e9',
      '--bg-stage': '#f4f6f9',
    };
    const kit = new SceneKit({
      tier: 'medium',
      segments: 16,
      maxParticles: 4000,
      token: (n) => TOKENS[n] ?? '#808080',
    });
    const hex = (c: string) => new THREE.Color(c).getHexString();
    // The tokens `../draw.ts` paints these parts with.
    const DRAWN_2D = {
      nucleoid: '--chart-1',
      plasmid: '--chart-5',
      flagellum: '--chart-4',
      er: '--chart-5',
      golgi: '--chart-2',
      mitochondrion: '--chart-4',
      chloroplast: '--chart-3',
      lysosome: '--chart-7',
      peroxysome: '--chart-6',
      centrosome: '--chart-3',
      vacuole: '--chart-6',
    } as const;
    for (const [part, token] of Object.entries(DRAWN_2D))
      expect(pieceColor(kit, part as keyof typeof DRAWN_2D), part).toBe(kit.color(token));
    // Shells: the token mixed towards the stage background, never the token itself.
    expect(pieceColor(kit, 'plantWall')).not.toBe(kit.color('--subject-biology'));
    expect(pieceColor(kit, 'cytoplasm')).not.toBe(kit.color('--chart-6'));
    // The plant cell's chloroplasts are drawn in that colour.
    buildCellScene(kit, { kind: 'plant', names: null });
    const colors = new Set<string>();
    kit.scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial)
        colors.add(o.material.color.getHexString());
    });
    expect(colors.has(hex(kit.color('--chart-3')))).toBe(true);
    kit.dispose();
  });
});

describe('draw budget (one instanced draw per shape of an organelle)', () => {
  it.each(
    CELL_KINDS.flatMap((kind) =>
      (['low', 'medium', 'high'] as const).map((t) => [kind, t] as const),
    ),
  )('%s, %s tier', (kind, tier) => {
    const { kit } = testKit(tier);
    buildCellScene(kit, { kind, names: null });
    const s = drawStats(kit.scene);
    kit.dispose();
    const [calls, triangles] = BUDGET[tier][kind];
    expect(s.calls).toBe(calls);
    expect(s.triangles).toBeLessThanOrEqual(triangles * 1.05);
    expect(s.triangles).toBeGreaterThan(triangles * 0.95);
    // The limit of a rebuilt lesson.
    if (tier === 'medium') expect(s.triangles).toBeLessThan(60000);
  });
});
