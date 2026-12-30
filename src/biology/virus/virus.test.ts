import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawStats } from '@/ui/three/drawStats';
import { DEFAULT_VIEW } from '@/ui/three/frame';
import { expectAllFreed, testKit } from '../view3d/testing';
import { VIRUS_CARD, virusIllustration, virusIllustration3d } from './card';
import {
  ICOSAHEDRON_FACES,
  VIRUS_OPENING,
  VIRUS_SIZE,
  capsidRadius,
  capsomereCentres,
  coreCoil,
  icosahedronVertices,
  sphereDirections,
  type V3,
} from './geometry';
import { HOST, R, cycleAt } from './cycle';
import { PART_TEXT, STAGES, STAGE_TEXT, VIRUS_PARTS, partsShown } from './parts';
import { buildVirusScene } from './scene';
import { placeOf } from './clock';
import { restoreVirus, setEnveloped, setStage, useVirus } from './store';

afterEach(() => {
  vi.restoreAllMocks();
});

const len = (v: readonly number[]) => Math.hypot(...v);
const dist = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

describe('icosahedral capsid (illustration)', () => {
  it('12 vertices on the sphere, 20 faces with equal edges, each edge shared by two faces', () => {
    const v = icosahedronVertices(2);
    expect(v).toHaveLength(12);
    for (const p of v) expect(len(p)).toBeCloseTo(2, 12);
    const edges = new Map<string, number>();
    const lengths: number[] = [];
    for (const f of ICOSAHEDRON_FACES)
      for (let k = 0; k < 3; k++) {
        const a = f[k] ?? 0;
        const b = f[(k + 1) % 3] ?? 0;
        const key = `${String(Math.min(a, b))}-${String(Math.max(a, b))}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
        lengths.push(dist(v[a] ?? [], v[b] ?? []));
      }
    expect(ICOSAHEDRON_FACES).toHaveLength(20);
    expect(edges.size).toBe(30);
    expect([...edges.values()].every((n) => n === 2)).toBe(true);
    for (const l of lengths) expect(l).toBeCloseTo(lengths[0] ?? 0, 12);
    // Faces face outwards (counter-clockwise seen from outside).
    for (const [a, b, c] of ICOSAHEDRON_FACES) {
      const A = new THREE.Vector3(...(v[a] ?? []));
      const n = new THREE.Vector3(...(v[b] ?? []))
        .sub(A)
        .cross(new THREE.Vector3(...(v[c] ?? [])).sub(A));
      expect(n.dot(A)).toBeGreaterThan(0);
    }
  });

  it('capsomeres: 10f² + 2 distinct points between the flat faces and the sphere', () => {
    for (const f of [1, 2, 3, 4]) {
      const pts = capsomereCentres(2, f);
      expect(pts).toHaveLength(10 * f * f + 2);
      for (const p of pts) {
        expect(len(p)).toBeLessThanOrEqual(2 + 1e-9);
        expect(len(p)).toBeGreaterThan(2 * 0.79);
      }
    }
    const pts = capsomereCentres(2, VIRUS_SIZE.facets);
    // Neighbours never overlap at the drawn size.
    let closest = Infinity;
    pts.forEach((a, i) => {
      for (const b of pts.slice(i + 1)) closest = Math.min(closest, dist(a, b));
    });
    expect(closest).toBeGreaterThan(2 * VIRUS_SIZE.capsomere);
  });

  it('spikes point everywhere (unit vectors, mean ≈ 0); the core stays inside the capsid', () => {
    const d = sphereDirections(VIRUS_SIZE.spikes);
    for (const p of d) expect(len(p)).toBeCloseTo(1, 12);
    const mean = [0, 1, 2].map((k) => d.reduce((s, p) => s + (p[k] ?? 0), 0) / d.length);
    expect(len(mean)).toBeLessThan(0.05);
    for (const p of coreCoil(VIRUS_SIZE.core)) expect(len(p)).toBeLessThan(VIRUS_SIZE.capsid);
    expect(VIRUS_SIZE.envelope).toBeGreaterThan(VIRUS_SIZE.capsid + VIRUS_SIZE.capsomere);
  });
});

describe('parts and stages (SGK Sinh học 10 KNTT, Bài 24)', () => {
  it('the captions name spikes only where they are drawn', () => {
    for (const caption of [virusIllustration, virusIllustration3d]) {
      expect(caption(true).vi).toContain('gai');
      expect(caption(true).en).toContain('spike');
      expect(caption(false).vi).not.toContain('gai');
      expect(caption(false).en).not.toContain('spike');
    }
  });

  it('every virus has a core and a capsid; envelope and spikes only when enveloped', () => {
    expect(partsShown(false)).toEqual(['core', 'capsid']);
    expect(partsShown(true)).toEqual(VIRUS_PARTS);
    // The book names no subunit of the coat: no "capsomere" part (decision 16/11/2026).
    expect(VIRUS_PARTS).not.toContain('capsomere');
    for (const p of VIRUS_PARTS) expect(PART_TEXT[p].source.id).toBe('sgk-sh10-kntt-bai24');
    expect(PART_TEXT.core.source.id).toBe('sgk-sh10-kntt-bai24');
  });

  it('five stages in the book’s order and names, no numbers in the texts', () => {
    expect(STAGES.map((s) => STAGE_TEXT[s].name.vi)).toEqual([
      'Hấp phụ',
      'Xâm nhập',
      'Tổng hợp',
      'Lắp ráp',
      'Giải phóng',
    ]);
    for (const t of [...Object.values(STAGE_TEXT), ...Object.values(PART_TEXT)])
      expect(t.name.vi + ('text' in t ? t.text.vi : '')).not.toMatch(/\d/);
  });

  it('the card is qualitative with the textbook as its only source', () => {
    expect(VIRUS_CARD.confidence).toBe('qualitative');
    expect(VIRUS_CARD.equations).toEqual([]);
    expect(VIRUS_CARD.sources.map((s) => s.id)).toEqual(['sgk-sh10-kntt-bai24']);
  });
});

describe('store', () => {
  it('a picked stage shows what it does, not the picture before it', () => {
    const picked = (i: number) => {
      setStage(i);
      expect(useVirus.getState().stage).toBe(i);
      return cycleAt(placeOf(useVirus.getState()));
    };
    expect(picked(0).coat).toEqual(cycleAt(1).coat);
    expect(picked(0).coat).not.toEqual(cycleAt(0).coat);
    expect(picked(2).cores.length).toBeGreaterThan(1);
    expect(picked(4)).toEqual(cycleAt(5));
    // A file knows only the stage.
    restoreVirus({ stage: 2 });
    expect(placeOf(useVirus.getState())).toBe(3);
  });

  it('removing the envelope drops a picked spike; stages are clamped; files are checked', () => {
    useVirus.setState({ enveloped: true, selected: 'spikes', stage: 0 });
    setEnveloped(false);
    expect(useVirus.getState()).toMatchObject({ enveloped: false, selected: null });
    useVirus.setState({ selected: 'core' });
    setEnveloped(true);
    expect(useVirus.getState().selected).toBe('core');
    setStage(9);
    expect(useVirus.getState().stage).toBe(4);
    setStage(-2);
    expect(useVirus.getState().stage).toBe(0);
    restoreVirus({ enveloped: 'yes', stage: 2.5 });
    expect(useVirus.getState()).toMatchObject({ enveloped: true, stage: 0 });
    restoreVirus({ enveloped: false, stage: 3 });
    expect(useVirus.getState()).toMatchObject({ enveloped: false, stage: 3 });
  });
});

/** The screen's right of a camera, in the scene. */
const rightOf = (camera: THREE.Camera) =>
  new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);

describe('3D virus', () => {
  it.each([true, false])('enveloped %s: builds, names its parts, frees everything', (enveloped) => {
    for (const tier of ['low', 'medium', 'high'] as const) {
      const { kit, track, start } = testKit(tier);
      const names = Object.fromEntries(partsShown(enveloped).map((p) => [p, p]));
      const sc = buildVirusScene(kit, { enveloped, names });
      expect(sc.state?.()).toMatchObject({
        enveloped,
        capsomeres: 92,
        spikes: enveloped ? VIRUS_SIZE.spikes : 0,
        named: partsShown(enveloped),
      });
      expectAllFreed(kit, track, start);
    }
  });

  it('draw calls: core, capsid wall, two kinds of unit (+ envelope, lipids, spikes)', () => {
    for (const enveloped of [false, true]) {
      const { kit } = testKit('medium');
      buildVirusScene(kit, { enveloped, names: null });
      const { calls, triangles } = drawStats(kit.scene);
      kit.dispose();
      expect(calls).toBe(enveloped ? 4 + 3 : 4);
      expect(triangles).toBeLessThan(60_000);
    }
  });

  it('cut open: a unit on every place but those of the opening, and spikes stand outside', () => {
    const { kit } = testKit('medium');
    buildVirusScene(kit, { enveloped: true, names: null });
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const open = new THREE.Vector3(...VIRUS_OPENING.towards).normalize();
    const units: V3[] = [];
    let spikes = 0;
    kit.scene.updateMatrixWorld(true);
    kit.scene.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        at.setFromMatrixPosition(m.premultiply(o.matrixWorld));
        const r = at.length();
        if (r <= VIRUS_SIZE.capsid + 1e-6 && o.count < 92) units.push(at.toArray());
        else if (o.count === VIRUS_SIZE.spikes) {
          expect(r).toBeCloseTo(VIRUS_SIZE.envelope, 5);
          expect(at.angleTo(open)).toBeGreaterThan(VIRUS_OPENING.envelope);
          spikes++;
        }
      }
    });
    expect(units.length).toBeGreaterThan(60);
    const angle = (c: V3) => at.set(...c).angleTo(open);
    for (const u of units) expect(angle(u)).toBeGreaterThan(VIRUS_OPENING.capsid);
    // Every other place of the shell carries its unit (the rim of the hole cuts through some).
    for (const c of capsomereCentres(VIRUS_SIZE.capsid, VIRUS_SIZE.facets))
      if (angle(c) > VIRUS_OPENING.capsid + 0.08)
        expect(Math.min(...units.map((u) => dist(u, c)))).toBeLessThan(1e-6);
    expect(spikes).toBe(VIRUS_SIZE.spikes);
    kit.dispose();
  });

  it('spikes sway on their feet; the name of a spike keeps to one that stands out, also behind', () => {
    const { kit } = testKit('medium');
    const names = Object.fromEntries(partsShown(true).map((p) => [p, p]));
    const sc = buildVirusScene(kit, { enveloped: true, names });
    const spikes: THREE.InstancedMesh[] = [];
    kit.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh && o.count === VIRUS_SIZE.spikes)
        spikes.push(o as THREE.InstancedMesh);
    });
    const [mesh] = spikes;
    if (!mesh) throw new Error('no spikes');
    const still = [...mesh.instanceMatrix.array];
    for (let i = 0; i < 40; i++) sc.tick?.(0.2);
    const moved = [...mesh.instanceMatrix.array].map((v, i) => Math.abs(v - (still[i] ?? 0)));
    expect(Math.max(...moved)).toBeGreaterThan(0.01);
    moved.forEach((v, i) => {
      if (i % 16 > 11) expect(v).toBe(0);
    });
    const camera = new THREE.PerspectiveCamera();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 2 * Math.PI;
      camera.position.set(12 * Math.sin(a), 5, 12 * Math.cos(a));
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      const spike = sc.callouts?.(camera).find((c) => c.id === 'spikes');
      if (!spike) throw new Error('no name');
      const v = new THREE.Vector3(...spike.point);
      // On the names' side of the virus: its line never crosses the whole picture …
      expect(rightOf(camera).dot(v)).toBeGreaterThan(0.6);
      // … and not hidden behind the ball.
      const front = camera.position.clone().normalize().dot(v);
      if (front < 0)
        expect(Math.sqrt(v.lengthSq() - front * front)).toBeGreaterThan(VIRUS_SIZE.envelope);
    }
    kit.dispose();
  });

  it.each([true, false])(
    'enveloped %s: from every side a name ends on what is seen',
    (enveloped) => {
      const { kit } = testKit('medium');
      const names = Object.fromEntries(partsShown(enveloped).map((p) => [p, p]));
      const sc = buildVirusScene(kit, { enveloped, names });
      kit.scene.updateMatrixWorld(true);
      const open = new THREE.Vector3(...VIRUS_OPENING.towards).normalize();
      const camera = new THREE.PerspectiveCamera();
      const look = (x: number, y: number, z: number) => {
        camera.position.set(x, y, z).setLength(13);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        return sc.callouts?.(camera) ?? [];
      };
      expect(look(...DEFAULT_VIEW).map((c) => c.id)).toEqual(partsShown(enveloped));
      const ray = new THREE.Raycaster();
      const wrong: string[] = [];
      for (const y of [-8, 0, 2, 5, 8, 12, 17, 24])
        for (let k = 0; k < 48; k++) {
          const a = (k / 48) * 2 * Math.PI;
          for (const c of look(12 * Math.sin(a), y, 12 * Math.cos(a))) {
            const v = new THREE.Vector3(...c.point);
            if (c.id === 'envelope' && v.angleTo(open) < VIRUS_OPENING.envelope - 0.01)
              wrong.push(`${k}/${y}: no envelope there`);
            if (c.id !== 'core' && c.id !== 'capsid') continue;
            ray.set(camera.position, v.clone().sub(camera.position).normalize());
            const hit = sc.pick?.(ray);
            // A thin spike in front hides next to nothing.
            if (hit !== c.id && hit !== 'spikes') wrong.push(`${k}/${y}: ${c.id} behind ${hit}`);
          }
        }
      // Only the cut edge of the envelope is in the way here.
      if (enveloped) expect(look(-5, 2, 11).map((c) => c.id)).not.toContain('capsid');
      expect(wrong).toEqual([]);
      kit.dispose();
    },
  );

  it('the wall under the units is the same rounded icosahedron', () => {
    for (const c of capsomereCentres(VIRUS_SIZE.capsid, VIRUS_SIZE.facets)) {
      const l = len(c);
      const d: V3 = [c[0] / l, c[1] / l, c[2] / l];
      expect(capsidRadius(VIRUS_SIZE.capsid, d)).toBeCloseTo(l, 9);
    }
  });

  it('a tap reaches the capsid through the opening of the envelope; select marks a part', () => {
    const { kit } = testKit('medium');
    const sc = buildVirusScene(kit, { enveloped: true, names: null });
    kit.scene.updateMatrixWorld(true);
    const ray = (x: number, y: number) =>
      new THREE.Raycaster(new THREE.Vector3(x, y, 40), new THREE.Vector3(0, 0, -1));
    const front = capsomereCentres(VIRUS_SIZE.capsid, VIRUS_SIZE.facets).reduce((a, b) =>
      b[2] > a[2] ? b : a,
    );
    expect(sc.pick?.(ray(front[0], front[1]))).toBe('capsid');
    // Never the envelope: it is open there.
    expect(['core', 'capsid']).toContain(sc.pick?.(ray(0, 0)));
    expect(sc.pick?.(ray(30, 30))).toBeNull();
    sc.select?.('capsid');
    expect(sc.state?.()).toMatchObject({ selected: 'capsid' });
    sc.select?.('capsomere');
    expect(sc.state?.()).toMatchObject({ selected: null });
    kit.dispose();
    const naked = testKit('medium');
    const sc2 = buildVirusScene(naked.kit, { enveloped: false, names: null });
    sc2.select?.('spikes');
    expect(sc2.state?.()).toMatchObject({ selected: null });
    naked.kit.dispose();
  });
});

describe('the small picture of the five stages', () => {
  const inHost = ([x, y]: readonly [number, number]) =>
    x > HOST.x && x < HOST.x + HOST.w && y > HOST.y && y < HOST.y + HOST.h;

  it('does what the text says: attaches, injects its DNA, is copied, packed, and leaves', () => {
    expect(cycleAt(0).cores).toEqual([cycleAt(0).coat]);
    const attached = cycleAt(1);
    expect(attached.coat[1] + R).toBe(HOST.y);
    expect(attached.cores).toEqual([attached.coat]);
    const injected = cycleAt(2);
    expect(injected.cores.map(inHost)).toEqual([true]);
    // The coat stays outside, to the end.
    for (const at of [2, 3, 4, 5]) expect(cycleAt(at).coat).toEqual(attached.coat);
    const copied = cycleAt(3);
    expect(copied.coats.map((c) => c.built)).toEqual(copied.cores.map(() => 1));
    expect([...copied.cores, ...copied.coats.map((c) => c.at)].every(inHost)).toBe(true);
    expect(injected.coats.every((c) => c.built === 0)).toBe(true);
    for (const at of [4, 5]) {
      const whole = cycleAt(at);
      expect(whole.cores).toEqual(whole.coats.map((c) => c.at));
      expect(whole.cores.every(inHost)).toBe(at === 4);
    }
  });
});
