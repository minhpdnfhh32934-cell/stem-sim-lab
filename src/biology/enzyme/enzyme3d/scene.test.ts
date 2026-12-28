import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TagLayer } from '@/ui/three/tagLayer';
import { expectDisposes } from '@/ui/three/testing';
import type { Inhibition } from '../enzyme';
import {
  ENZYMES_DRAWN,
  enzymeModel3d,
  formsOf,
  frameAt,
  type EnzymeInputs,
  type EnzymeModel3D,
} from './binding';
import { DOT_GAP, FOV, VIEW_DIR, enzymeFrame, lengthOf, placeEnzymeCamera } from './camera';
import { ALLO_DIR, ENZYME_PLACES, I_PLACES, LAYOUT, SP_PLACES } from './layout';
import { ROLES } from '../../view3d/palette';
import {
  CYCLE,
  ENZYME_RELIEF,
  ENZYME_SEEDS,
  PRODUCT_EASE_S,
  buildEnzymeScene,
  enzymeGeometry,
  enzymeRadiusAt,
  enzymeReliefMask,
  type EnzymeScene,
} from './scene';

const KINDS: Inhibition[] = ['none', 'competitive', 'noncompetitive', 'uncompetitive'];
const token = () => '#808080';
const inputs = (over: Partial<EnzymeInputs> = {}): EnzymeInputs => ({
  vmax: 10,
  km: 2,
  kind: 'competitive',
  inhibitor: 2,
  ki: 1,
  s0: 10,
  view: 'rate',
  ...over,
});
const build = (m: EnzymeModel3D, tier: 'medium' | 'high' = 'medium'): EnzymeScene =>
  buildEnzymeScene({ tier, segments: tier === 'high' ? 24 : 16, kind: m.p.kind, token });

/** A ray from the front (+z) straight onto a point. */
const frontRay = (p: readonly number[]) =>
  new THREE.Raycaster(new THREE.Vector3(p[0], p[1], 40), new THREE.Vector3(0, 0, -1));

describe('3D enzyme scene', () => {
  it('draws each enzyme in the model’s form: substrate in ES/ESI pockets, inhibitor where its type binds', () => {
    for (const kind of KINDS) {
      const m = enzymeModel3d(inputs({ kind }));
      const sc = build(m);
      for (const S of [0, 0.4, 2, 6, 13, m.sTop]) {
        const f = frameAt(m, S);
        sc.setFrame(f);
        const d = sc.drawn();
        const tag = `${kind} S=${String(S)}`;
        expect(d.forms, tag).toEqual(formsOf(f.counts));
        expect(d.boundSubstrate, tag).toBe(f.counts.ES + f.counts.ESI);
        expect(d.inhibitorInSite, tag).toBe(kind === 'competitive' ? f.counts.EI : 0);
        expect(d.inhibitorElsewhere, tag).toBe(
          kind === 'noncompetitive' || kind === 'uncompetitive' ? f.counts.EI + f.counts.ESI : 0,
        );
        expect(d.otherSites, tag).toBe(
          kind === 'noncompetitive'
            ? ENZYMES_DRAWN
            : kind === 'uncompetitive'
              ? f.counts.ES + f.counts.ESI
              : 0,
        );
        expect(d.particles, tag).toEqual(f.particles);
      }
      sc.dispose();
    }
  });

  it('time view: the substrate and product particles drawn always add up to [S]₀’s', () => {
    for (const kind of KINDS) {
      const m = enzymeModel3d(inputs({ kind, view: 'time', s0: 7.5 }));
      const sc = build(m);
      for (let i = 0; i <= 20; i++) {
        const f = frameAt(m, (i / 20) * m.tEnd);
        sc.setFrame(f);
        const p = sc.drawn().particles;
        expect(p.S + p.P, `${kind} step ${String(i)}`).toBe(m.pool0);
        expect(p).toEqual(f.particles);
      }
      sc.dispose();
    }
  });

  it('competitive inhibition at high [S]: almost every enzyme holds substrate in its pocket', () => {
    const m = enzymeModel3d(inputs({ kind: 'competitive', inhibitor: 20, km: 0.1 }));
    const sc = build(m);
    sc.setFrame(frameAt(m, m.sTop));
    expect(m.sTop / m.app.km).toBeGreaterThan(9);
    // [S] = 20 mM, Km_app = 2,1 mM: v/Vmax = 0,905 → 22 of 24.
    expect(sc.drawn().boundSubstrate).toBe(Math.round(24 * (20 / (2.1 + 20))));
    const hi = enzymeModel3d(inputs({ kind: 'competitive', inhibitor: 2, km: 0.1 }));
    sc.setFrame(frameAt(hi, hi.sTop));
    expect(sc.drawn().boundSubstrate).toBeGreaterThanOrEqual(ENZYMES_DRAWN - 1);
    expect(sc.drawn().inhibitorInSite).toBeLessThanOrEqual(1);
    sc.dispose();
  });

  it('the enzyme has an active-site pocket (cartoon) and, when asked, a second site', () => {
    expect(enzymeRadiusAt(0, 1, 0, false)).toBeLessThan(0.7);
    expect(enzymeRadiusAt(1, 0, 0, false)).toBeGreaterThan(0.9);
    const at = (other: boolean) => enzymeRadiusAt(ALLO_DIR[0], ALLO_DIR[1], ALLO_DIR[2], other);
    expect(at(true)).toBeLessThan(at(false));
  });

  it('the surface lumps never reach the pocket or the second site (bound particles keep seats)', () => {
    const allo = ALLO_DIR;
    expect(enzymeReliefMask(0, 1, 0, true)).toBe(0);
    expect(enzymeReliefMask(allo[0], allo[1], allo[2], true)).toBe(0);
    expect(enzymeReliefMask(0, -1, 0, false)).toBe(1);
    for (const other of [false, true]) {
      const g = enzymeGeometry(16, other);
      const pos = g.getAttribute('position');
      const col = g.getAttribute('color');
      const v = new THREE.Vector3();
      let lumpy = 0;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const r = v.length();
        v.normalize();
        const plain = enzymeRadiusAt(v.x, v.y, v.z, other);
        const mask = enzymeReliefMask(v.x, v.y, v.z, other);
        // Lumps at most ±12 % of the radius, and only where the mask allows them.
        expect(Math.abs(r / plain - 1)).toBeLessThanOrEqual(ENZYME_RELIEF.amplitude * mask + 1e-6);
        if (Math.abs(r / plain - 1) > 0.005) lumpy++;
        // Valleys and hollows are shaded darker, never lighter than the plain colour.
        expect(col.getX(i)).toBeLessThanOrEqual(1);
      }
      expect(lumpy).toBeGreaterThan(pos.count / 4);
      g.dispose();
    }
  });

  it('picking: an enzyme (or what it holds) names the enzyme; a particle names its pool place', () => {
    const m = enzymeModel3d(inputs({ kind: 'none', view: 'rate' }));
    const sc = build(m);
    sc.setFrame(frameAt(m, 0));
    // Front-row enzymes, nothing in front of them without particles.
    const front = ENZYME_PLACES.map((e, k) => ({ e, k })).filter(({ e }) => e.center[2] > 0);
    for (const { e, k } of front)
      expect(sc.pick(frontRay(e.center))).toEqual({ kind: 'enzyme', index: k });
    // A substrate particle of the pool.
    sc.setFrame(frameAt(m, m.sTop));
    const n = sc.drawn().particles.S;
    expect(n).toBeGreaterThan(0);
    const hit = SP_PLACES.slice(0, n).findIndex((p) => {
      const got = sc.pick(frontRay(p));
      return got?.kind === 'particle';
    });
    expect(hit).toBeGreaterThanOrEqual(0);
    const p = SP_PLACES[hit] ?? [0, 0, 0];
    const sel = sc.pick(frontRay(p));
    expect(sel?.kind).toBe('particle');
    expect(sel && sel.kind === 'particle' ? sel.pool : null).toBe('sp');
    expect(sc.focusPoint({ kind: 'particle', pool: 'sp', index: n + 5 })).toBeNull();
    expect(sc.focusPoint({ kind: 'particle', pool: 'i', index: 0 })).toBeNull();
    sc.dispose();
    // Inhibitor pool.
    const mi = enzymeModel3d(inputs({ kind: 'competitive' }));
    const si = build(mi);
    si.setFrame(frameAt(mi, 0));
    expect(si.focusPoint({ kind: 'particle', pool: 'i', index: 0 })).toEqual(I_PLACES[0]);
    si.dispose();
  });

  it('only the picked enzyme names its form (the chip and legend give the rest); labels anchor the parts shown', () => {
    const m = enzymeModel3d(inputs({ kind: 'uncompetitive' }));
    const sc = build(m);
    const f = frameAt(m, 6);
    sc.setFrame(f);
    const host = document.createElement('div');
    const layer = new TagLayer(host);
    const seen: string[] = [];
    const add = layer.add.bind(layer);
    layer.add = (text, ...rest) => {
      seen.push(text);
      return add(text, ...rest);
    };
    const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    cam.position.set(0, 0, 40);
    const frameTags = () => {
      seen.length = 0;
      layer.begin(cam, 800, 600, { left: 0, top: 0, right: 800, bottom: 600 });
      sc.tags(layer, (form) => form);
      layer.end();
      return [...seen];
    };
    expect(frameTags()).toEqual([]);
    const forms = formsOf(f.counts);
    for (const index of [0, 5, 17]) {
      sc.setSelection({ kind: 'enzyme', index });
      expect(frameTags()).toEqual([forms[index]]);
    }
    sc.setSelection({ kind: 'particle', pool: 'sp', index: 0 });
    expect(frameTags()).toEqual([]);
    const ids = sc.labelAnchors().map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['complex', 'substrate', 'inhibitor', 'otherSite']));
    layer.dispose();
    sc.dispose();
  });

  it('every name’s dot lies on a thing of its kind that is seen, clear of the other dots, all along', () => {
    // The picture of a 1366 × 768 window as it opens.
    const [w, h] = [808, 471];
    const p = placeEnzymeCamera(enzymeFrame('overview', 0), w, h, VIEW_DIR, {
      top: 60,
      right: 0,
      bottom: 175,
      left: 0,
    });
    const camera = new THREE.PerspectiveCamera(FOV, w / h, 0.05, 600);
    camera.position.set(...p.position);
    camera.lookAt(...p.target);
    camera.updateMatrixWorld();
    const look = {
      eye: camera.position,
      gap: lengthOf(DOT_GAP, camera.position.length(), h),
    };
    for (const view of ['rate', 'time'] as const)
      for (const kind of KINDS) {
        const m = enzymeModel3d(inputs({ kind, view }));
        const sc = build(m);
        for (let i = 0; i <= 40; i++) {
          const f = frameAt(m, (i / 40) * (view === 'time' ? m.tEnd : m.sTop));
          const tag = `${view} ${kind} ${String(i)}`;
          sc.setFrame(f);
          sc.setPhase(i / 4);
          sc.scene.updateMatrixWorld(true);
          const forms = sc.forms();
          const names = sc.labelAnchors(undefined, look);
          const dots = names.map((n) => {
            const v = new THREE.Vector3(...n.point).project(camera);
            const ray = new THREE.Raycaster();
            ray.setFromCamera(new THREE.Vector2(v.x, v.y), camera);
            const hit = sc.pick(ray);
            const form = hit?.kind === 'enzyme' ? (forms[hit.index] ?? '') : '';
            const seen: Record<typeof n.id, boolean> = {
              complex: form === 'ES',
              enzyme: form === 'E',
              activeSite: form === 'E',
              otherSite: kind === 'noncompetitive' ? form !== '' : /ES/.test(form),
              substrate: hit?.kind === 'particle' && hit.pool === 'sp' && hit.index < f.particles.S,
              product: hit?.kind === 'particle' && hit.pool === 'sp' && hit.index >= f.particles.S,
              inhibitor: hit?.kind === 'particle' && hit.pool === 'i',
              volume: true,
            };
            expect(seen[n.id], `${tag} ${n.id}`).toBe(true);
            return { id: n.id, x: (v.x * w) / 2, y: (v.y * h) / 2 };
          });
          const has = (id: string) => dots.some((d) => d.id === id);
          expect(has('complex'), tag).toBe(f.counts.ES > 0);
          expect(has('enzyme') && has('activeSite'), tag).toBe(f.counts.E > 0);
          expect(has('substrate'), tag).toBe(f.particles.S > 0);
          expect(has('product'), tag).toBe(f.particles.P > 0);
          expect(has('inhibitor'), tag).toBe(f.particles.I > 0);
          for (const [j, d] of dots.entries())
            for (const o of dots.slice(j + 1)) {
              // One free enzyme left wears both its names; one or two products leave no choice.
              const forced =
                (d.id === 'activeSite' && o.id === 'enzyme' && f.counts.E === 1) ||
                (o.id === 'product' && f.particles.P < 3);
              expect(Math.hypot(d.x - o.x, d.y - o.y), `${tag} ${d.id} ${o.id}`).toBeGreaterThan(
                forced ? 10 : 20,
              );
            }
        }
        sc.dispose();
      }
  });

  it('"Thể tích phản ứng" points at the drawn glass, not beside its rounded edge (finding 546)', () => {
    const sc = build(enzymeModel3d(inputs()));
    const p = sc.labelAnchors().find((a) => a.id === 'volume')?.point;
    if (!p) throw new Error('no name');
    sc.scene.updateMatrixWorld();
    const out = new THREE.Vector3(-1, 0, 1).normalize();
    const from = new THREE.Vector3(...p).addScaledVector(out, 40);
    const ray = new THREE.Raycaster(from, out.negate());
    // (Picking goes through the glass: its own `raycast` is off.)
    const hits: THREE.Intersection[] = [];
    sc.scene.traverse((o) => {
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh))
        THREE.Mesh.prototype.raycast.call(o, ray, hits);
    });
    const nearest = Math.min(...hits.map((h) => h.distance));
    expect(Math.abs(nearest - 40)).toBeLessThan(0.1);
    sc.dispose();
  });

  it('the quality tier changes only how things are drawn, never a count', () => {
    for (const kind of KINDS) {
      const m = enzymeModel3d(inputs({ kind }));
      const f = frameAt(m, 3);
      const a = build(m, 'medium');
      const b = build(m, 'high');
      a.setFrame(f);
      b.setFrame(f);
      expect(b.drawn()).toEqual(a.drawn());
      a.dispose();
      b.dispose();
    }
  });

  it('frees every geometry and material on dispose', () => {
    for (const kind of KINDS)
      expectDisposes(
        () => {
          const m = enzymeModel3d(inputs({ kind, view: 'time' }));
          const sc = build(m);
          sc.setFrame(frameAt(m, m.tEnd / 3));
          sc.setPhase(2.5);
          sc.setSelection({ kind: 'enzyme', index: 3 });
          return sc;
        },
        (sc) => {
          sc.dispose();
          expect(sc.scene.children).toHaveLength(0);
        },
      );
  });

  it('draw budget: one call per instanced set, never one per enzyme or particle', () => {
    const m = enzymeModel3d(inputs({ kind: 'noncompetitive', view: 'time', s0: 100 }));
    const sc = build(m);
    sc.setFrame(frameAt(m, m.tEnd / 2));
    sc.setSelection({ kind: 'enzyme', index: 0 });
    const stats = sc.drawStats();
    // Measured 2026-12-25 (CPU count, no GPU) after the cuvette pass (glass walls and rim, the
    // liquid's far sides, its surface and water line, tray, block and feet): 20 calls, about
    // 43 000 triangles on Medium. A bigger
    // change must update this budget on purpose (at most 60 calls and 60 000 triangles on Medium).
    expect(stats.calls).toBeLessThanOrEqual(20);
    expect(stats.triangles).toBeLessThan(60_000);
    // The open close-up adds one call: the product on its way out of the pocket.
    sc.setCycle(sc.forms().indexOf('ES'));
    sc.setPhase(((CYCLE.product + CYCLE.gone) / 2) * CYCLE.seconds);
    const close = sc.drawStats();
    expect(close.calls).toBe(stats.calls + 1);
    expect(close.triangles).toBeGreaterThan(stats.triangles);
    expect(close.triangles).toBeLessThan(60_000);
    let instances = 0;
    sc.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh && o.visible) instances += o.count;
    });
    // Medium's 3D instance budget is 600 (quality3d: 4000 × 15 %).
    expect(instances).toBeLessThanOrEqual(600);
    sc.dispose();
    // The most particles the sliders give at once: 140 substrate, 100 inhibitor.
    const most = enzymeModel3d(
      inputs({ kind: 'noncompetitive', view: 'time', s0: 1.4, inhibitor: 1 }),
    );
    const full = build(most);
    full.setFrame(frameAt(most, 0));
    expect(full.drawn().particles).toMatchObject({ S: 140, I: 100 });
    expect(full.drawStats().triangles).toBeLessThan(60_000);
    full.dispose();
  });

  it('an occupied active site wears a thin ring in its ligand’s role colour; free sites none', () => {
    const tokens: Record<string, string> = {
      [ROLES.substrate.token]: '#00ff00',
      [ROLES.inhibitor.token]: '#ff0000',
      '--text-muted': '#777777',
    };
    for (const kind of KINDS) {
      const m = enzymeModel3d(inputs({ kind }));
      const sc = buildEnzymeScene({
        tier: 'medium',
        segments: 16,
        kind,
        token: (n) => tokens[n] ?? '#808080',
      });
      const f = frameAt(m, 4);
      sc.setFrame(f);
      const thin = (o: THREE.Object3D): o is THREE.InstancedMesh =>
        o instanceof THREE.InstancedMesh &&
        o.geometry instanceof THREE.TorusGeometry &&
        o.geometry.parameters.tube < 0.1;
      let lips: THREE.InstancedMesh | null = null;
      sc.scene.traverse((o) => {
        if (thin(o)) lips = o;
      });
      const mesh = lips as unknown as THREE.InstancedMesh;
      const occupied = f.counts.ES + f.counts.ESI + (kind === 'competitive' ? f.counts.EI : 0);
      expect(mesh.visible ? mesh.count : 0, kind).toBe(occupied);
      const c = new THREE.Color();
      const colours = new Set<string>();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getColorAt(i, c);
        colours.add(`#${c.getHexString()}`);
      }
      const want = new Set<string>();
      if (f.counts.ES + f.counts.ESI > 0) want.add('#00ff00');
      if (kind === 'competitive' && f.counts.EI > 0) want.add('#ff0000');
      expect(colours, kind).toEqual(want);
      sc.dispose();
    }
  });

  it('three seeded enzyme shapes, every pocket at the same place (bound particles keep seats)', () => {
    const shapes = ENZYME_SEEDS.map((seed) => enzymeGeometry(16, false, seed));
    const top = (g: THREE.BufferGeometry) => {
      const p = g.getAttribute('position');
      let best = -Infinity;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        if (Math.hypot(x, z) < 1e-6) best = Math.max(best, p.getY(i));
      }
      return best;
    };
    const signature = (g: THREE.BufferGeometry) => {
      const p = g.getAttribute('position');
      let sum = 0;
      for (let i = 0; i < p.count; i++) sum += Math.hypot(p.getX(i), p.getY(i), p.getZ(i));
      return sum.toFixed(4);
    };
    expect(new Set(shapes.map(signature)).size).toBe(3);
    for (const g of shapes) expect(top(g)).toBeCloseTo(enzymeRadiusAt(0, 1, 0, false), 6);
    for (const g of shapes) g.dispose();
    const m = enzymeModel3d(inputs({ kind: 'none' }));
    const sc = build(m);
    sc.setFrame(frameAt(m, 0));
    let drawn = 0;
    let sets = 0;
    sc.scene.traverse((o) => {
      const g = o instanceof THREE.InstancedMesh ? (o.geometry as THREE.BufferGeometry) : null;
      if (o instanceof THREE.InstancedMesh && g?.getAttribute('color') && o.visible) {
        drawn += o.count;
        sets++;
      }
    });
    expect(sets).toBe(3);
    expect(drawn).toBe(ENZYMES_DRAWN);
    sc.dispose();
  });

  it('a new product leaves an ES pocket while playing; never when scrubbed', () => {
    const m = enzymeModel3d(inputs({ kind: 'none', view: 'time' }));
    const sc = build(m);
    const f1 = frameAt(m, m.tEnd / 4);
    const f2 = frameAt(m, m.tEnd / 3);
    expect(f2.particles.P).toBeGreaterThan(f1.particles.P);
    const productAt = (j: number) => {
      let mesh: THREE.InstancedMesh | null = null;
      sc.scene.traverse((o) => {
        if (o instanceof THREE.InstancedMesh && o.count === f2.particles.P && o.visible) mesh = o;
      });
      const mat = new THREE.Matrix4();
      (mesh as unknown as THREE.InstancedMesh).getMatrixAt(j, mat);
      return new THREE.Vector3().setFromMatrixPosition(mat);
    };
    const place = (k: number) => new THREE.Vector3(...(SP_PLACES[k] ?? [0, 0, 0]));
    // Scrubbed: every product at its own place.
    sc.setFrame(f1);
    sc.setFrame(f2);
    expect(productAt(0).distanceTo(place(f2.particles.S))).toBeLessThan(1e-6);
    // Playing: the newest product starts in a pocket, away from its place, and gets there.
    sc.setFrame(f1);
    sc.setFrame(f2, true);
    const start = productAt(0);
    expect(start.distanceTo(place(f2.particles.S))).toBeGreaterThan(0.5);
    const nearest = Math.min(
      ...ENZYME_PLACES.map((e) => start.distanceTo(new THREE.Vector3(...e.center))),
    );
    expect(nearest).toBeLessThan(1.2);
    sc.setPhase(PRODUCT_EASE_S + 0.01);
    expect(productAt(0).distanceTo(place(f2.particles.S))).toBeLessThan(0.3);
    // The oldest products never moved.
    const last = f2.particles.P - 1;
    expect(productAt(last).distanceTo(place(f2.particles.S + last))).toBeLessThan(0.3);
    sc.dispose();
  });

  it('the close-up’s turn moves only what one ES enzyme holds: no count changes, and it ends in its seat', () => {
    const m = enzymeModel3d(inputs({ kind: 'noncompetitive' }));
    const sc = build(m);
    const f = frameAt(m, 6);
    sc.setFrame(f);
    // The same picture without a turn: the enzymes sway alike in both.
    const still = build(m);
    still.setFrame(f);
    const before = sc.drawn();
    const matrices = (of: EnzymeScene) => {
      const out: number[][] = [];
      of.scene.traverse((o) => {
        if (o instanceof THREE.InstancedMesh && o.count === before.boundSubstrate && o.visible)
          out.push(Array.from(o.instanceMatrix.array.slice(0, 16 * o.count)));
      });
      return out;
    };
    const es = before.forms.indexOf('ES');
    sc.setCycle(es);
    let moved = 0;
    for (let k = 1; k <= 20; k++) {
      sc.setPhase((k / 20) * CYCLE.seconds);
      still.setPhase((k / 20) * CYCLE.seconds);
      expect(sc.drawn()).toEqual(before);
      if (JSON.stringify(matrices(sc)) !== JSON.stringify(matrices(still))) moved++;
    }
    expect(moved).toBeGreaterThan(8);
    sc.setCycle(null);
    expect(matrices(sc)).toEqual(matrices(still));
    // An enzyme that makes no product has no turn to show.
    const esi = before.forms.indexOf('ESI');
    expect(esi).toBeGreaterThanOrEqual(0);
    sc.setCycle(esi);
    sc.setPhase(1);
    still.setPhase(1);
    expect(matrices(sc)).toEqual(matrices(still));
    sc.dispose();
    still.dispose();
  });

  it('an enzyme that becomes ES during the close-up starts its turn with the binding', () => {
    const m = enzymeModel3d(inputs());
    const sc = build(m);
    const bound = frameAt(m, 6);
    sc.setFrame(frameAt(m, 0));
    const to = formsOf(bound.counts);
    const k = sc.forms().findIndex((f, i) => f === 'EI' && to[i] === 'ES');
    expect(k).toBeGreaterThanOrEqual(0);
    const product = sc.scene.getObjectByName('enzyme-turn-product');
    const at = (seconds: number) => {
      sc.setPhase(seconds);
      return {
        product: product?.visible,
        taken: sc.labelAnchors(k).some((a) => a.id === 'complex'),
      };
    };
    const leaving = ((CYCLE.product + CYCLE.gone) / 2) * CYCLE.seconds;
    sc.setCycle(k);
    // While it is inhibited nothing happens, however long; then it takes a substrate.
    expect(at(leaving)).toEqual({ product: false, taken: false });
    sc.setFrame(bound);
    expect(at(leaving + 0.01)).toEqual({ product: false, taken: false });
    expect(at(leaving + ((CYCLE.seated + CYCLE.change) / 2) * CYCLE.seconds)).toEqual({
      product: false,
      taken: true,
    });
    // More enzymes in ES: its own turn goes on.
    sc.setFrame(frameAt(m, 7));
    expect(at(2 * leaving)).toEqual({ product: true, taken: false });
    sc.dispose();
  });

  it('an ESI enzyme that loses its inhibitor keeps its substrate: the turn goes on from the seat', () => {
    for (const kind of ['noncompetitive', 'uncompetitive'] as const) {
      const m = enzymeModel3d(inputs({ kind }));
      const sc = build(m);
      const later = frameAt(m, 6);
      sc.setFrame(frameAt(m, 2));
      const to = formsOf(later.counts);
      const k = sc.forms().findIndex((f, i) => f === 'ESI' && to[i] === 'ES');
      expect(k, kind).toBeGreaterThanOrEqual(0);
      const product = sc.scene.getObjectByName('enzyme-turn-product');
      const taken = () => sc.labelAnchors(k).some((a) => a.id === 'complex');
      sc.setCycle(k);
      sc.setPhase(5);
      sc.setFrame(later);
      expect(taken(), kind).toBe(true);
      sc.setPhase(5.1);
      expect(taken(), kind).toBe(true);
      expect(product?.visible).toBe(false);
      // Then it changes and leaves, as in every turn.
      sc.setPhase(5 + ((CYCLE.product + CYCLE.gone) / 2 - CYCLE.seated) * CYCLE.seconds);
      expect(taken(), kind).toBe(false);
      expect(product?.visible).toBe(true);
      sc.dispose();
    }
  });

  it('during the turn "ES", its name and its ring show only while the pocket is taken', () => {
    const m = enzymeModel3d(inputs({ kind: 'noncompetitive' }));
    const f = frameAt(m, 4);
    const sc = build(m);
    sc.setFrame(f);
    const es = sc.drawn().forms.indexOf('ES');
    /** Rings of visible size around occupied active sites (the substrate has its own set). */
    const rings = () => {
      let n = 0;
      sc.scene.traverse((o) => {
        if (
          !(o instanceof THREE.InstancedMesh) ||
          (o.geometry as THREE.BufferGeometry).type !== 'TorusGeometry'
        )
          return;
        const at = new THREE.Matrix4();
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, at);
          if (at.getMaxScaleOnAxis() > 0.01) n++;
        }
      });
      return n;
    };
    const words = () => {
      const said: string[] = [];
      sc.tags({ add: (text: string) => said.push(text) } as unknown as TagLayer, (form) => form);
      return said;
    };
    const name = () => sc.labelAnchors(es).map((a) => a.id);
    sc.setSelection({ kind: 'enzyme', index: es });
    const all = rings();
    expect(words()).toEqual(['ES']);
    sc.setCycle(es);
    for (const [u, taken] of [
      [CYCLE.seated / 2, false],
      [(CYCLE.seated + CYCLE.change) / 2, true],
      [(CYCLE.product + CYCLE.gone) / 2, false],
    ] as const) {
      sc.setPhase(u * CYCLE.seconds);
      expect(rings(), String(u)).toBe(taken ? all : all - 1);
      expect(words(), String(u)).toEqual(taken ? ['ES'] : []);
      expect(name().includes('complex'), String(u)).toBe(taken);
      expect(name().includes('enzyme'), String(u)).toBe(!taken);
    }
    sc.setCycle(null);
    expect(rings()).toBe(all);
    sc.dispose();
  });

  it('the second site faces the viewer on every enzyme, so its name never points at a hidden place', () => {
    const m = enzymeModel3d(inputs({ kind: 'noncompetitive', inhibitor: 100 }));
    const sc = build(m);
    sc.setFrame(frameAt(m, 0));
    const d = sc.drawn();
    expect(d.inhibitorElsewhere).toBeGreaterThan(20);
    const view = new THREE.Vector3(...VIEW_DIR);
    for (let k = 0; k < ENZYMES_DRAWN; k++) {
      const other = sc.labelAnchors(k).find((a) => a.id === 'otherSite');
      expect(other, String(k)).toBeDefined();
      const out = new THREE.Vector3(...(other?.point ?? [0, 0, 0]))
        .sub(new THREE.Vector3(...(ENZYME_PLACES[k]?.center ?? [0, 0, 0])))
        .normalize();
      expect(out.dot(view), String(k)).toBeGreaterThan(0.4);
    }
    sc.dispose();
  });

  it('the substrate fits its socket: inside the pocket’s walls, never through them', () => {
    // The enzyme is squashed by 0.94 along its z axis at most (illustration).
    const r = LAYOUT.particleR / LAYOUT.enzymeR / 0.94;
    for (let i = 0; i <= 30; i++) {
      const theta = (i / 30) * LAYOUT.notchHalf;
      const wall = enzymeRadiusAt(0, Math.cos(theta), Math.sin(theta), false);
      const d = Math.hypot(wall * Math.cos(theta) - LAYOUT.socketAt, wall * Math.sin(theta));
      expect(d, String(theta)).toBeGreaterThanOrEqual(r);
    }
  });

  it('under non-competitive and uncompetitive inhibition a new product only leaves an ES pocket', () => {
    for (const kind of ['noncompetitive', 'uncompetitive'] as const) {
      // A high [I]: the inhibited complex ESI is common and can outnumber ES.
      const m = enzymeModel3d(inputs({ kind, view: 'time', inhibitor: 6, ki: 0.5 }));
      let checked = 0;
      for (let i = 1; i <= 24; i++) {
        const f1 = frameAt(m, (m.tEnd * (i - 1)) / 24);
        const f2 = frameAt(m, (m.tEnd * i) / 24);
        const born = f1.particles.S - f2.particles.S;
        if (born <= 0 || f2.particles.P <= f1.particles.P) continue;
        const forms = formsOf(f2.counts);
        if (!forms.includes('ESI')) continue;
        const sc = build(m);
        sc.setFrame(f1);
        sc.setFrame(f2, true);
        let mesh: THREE.InstancedMesh | null = null;
        sc.scene.traverse((o) => {
          if (o instanceof THREE.InstancedMesh && o.count === f2.particles.P && o.visible) mesh = o;
        });
        const mat = new THREE.Matrix4();
        for (let j = 0; j < born; j++) {
          (mesh as unknown as THREE.InstancedMesh).getMatrixAt(j, mat);
          const start = new THREE.Vector3().setFromMatrixPosition(mat);
          const place = new THREE.Vector3(...(SP_PLACES[f2.particles.S + j] ?? [0, 0, 0]));
          if (start.distanceTo(place) < 1e-6) {
            // No ES complex: the product appears in place (never from an ESI pocket).
            expect(forms.includes('ES'), `${kind} i=${String(i)}`).toBe(false);
            continue;
          }
          const dist = ENZYME_PLACES.map((e) => start.distanceTo(new THREE.Vector3(...e.center)));
          const near = dist.indexOf(Math.min(...dist));
          expect(forms[near], `${kind} i=${String(i)} product ${String(j)}`).toBe('ES');
          checked++;
        }
        sc.dispose();
      }
      expect(checked, kind).toBeGreaterThan(0);
    }
  });
});
