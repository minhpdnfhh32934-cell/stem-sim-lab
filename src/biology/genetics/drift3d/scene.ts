/**
 * The genetic drift archipelago in 3D: one island per Wright–Fisher run of the lesson, on a calm
 * sea under the outdoor light. Each island holds its population (N / k figures, two allele beads
 * each on their antennae: A a cube, a a sphere), a band round its coast split exactly p : q, and a
 * numbered tag on the water in front. When the model fixes or loses A on an island, a flag in the
 * colour of the allele left stands on its shore (its pole topped by that allele's bead shape) and
 * the tag shows it (■ A, ● a); the grass is the same on every island.
 *
 * `setTime` moves to another generation of the model's runs without rebuilding; `tick` plays the
 * illustrative idle hops. Besides the whole archipelago, the scene frames a close-up of each
 * island (`frames['island:<i>']`) and names its parts with callouts.
 */
import * as THREE from 'three';
import { screenRect } from '@/ui/three/labelLayer';
import type { Rect } from '@/ui/three/labels';
import type { Bio3DScene, Callout, SceneKit, Vec3 } from '../../view3d/kit';
import { alleleToken } from '../hw3d/binding';
import { FIGURE_CLEARANCE, balancedCenter } from '../hw3d/layout';
import { herd } from '../hw3d/organisms';
import { plants } from '../hw3d/vegetation';
import {
  beadKeys,
  generationAt,
  islandAt,
  pairing,
  parseSelection,
  type DriftModel3D,
  type Fate,
} from './binding';
import type { DriftCallout } from './facts';
import { fateFlags } from './flags';
import { islandGround, pqBands, sea } from './island';
import {
  BAND_GAP,
  BAND_WIDTH,
  DRIFT_CLOSE_VIEW,
  DRIFT_VIEW,
  coastAt,
  coastMax,
  driftLayout,
  islandPlantCounts,
  islandPlants,
  islandPoints,
  subjectPoints,
  tagPoint,
} from './layout';

export interface DriftSceneInput {
  model: DriftModel3D;
}

/** Glyphs of the allele left on a fixed island (the beads' shapes: A a cube, a a sphere). */
export const FATE_GLYPH: Record<Fate, string> = { fixed: '■', lost: '●', polymorphic: '' };

/** What the scene draws now (read back from its meshes: tests compare it with the model). */
export interface DriftSceneState {
  generation: number;
  islands: number;
  /** Figures drawn on each island (the same on every island). */
  figures: number;
  per: number;
  /** Per island: A beads on its figures' antennae (read back from the figures shown). */
  beadsA: number[];
  /** Allele beads drawn in all (the two instanced bead meshes). */
  tips: { A: number; a: number };
  /** Per island: the p its band is split at, and the fate its flag shows. */
  bands: number[];
  fates: Fate[];
  /** Per island: its tag's text. */
  tags: string[];
  /** A figure of the first island, each island's centre and the front of each band (world). */
  figurePoint: Vec3 | null;
  islandPoints: Vec3[];
  bandPoints: Vec3[];
}

type DriftAnchor = { id: DriftCallout; point: Vec3; color?: string };

export interface DriftScene extends Bio3DScene {
  state(): DriftSceneState;
}

/**
 * Share of the picture's height between an animal's middle and its beads from which on a name can
 * tell one from the other; below it (the whole archipelago) only islands and bands are named.
 */
const TELL_APART = 0.02;

/** Open water kept right of the front row for the names (share of the archipelago's width). */
const NAMES_ROOM = 0.24;

/** The framing id of an island's close-up. */
export const islandFrame = (i: number) => `island:${String(i)}`;

export function buildDriftArchipelago(kit: SceneKit, input: DriftSceneInput): DriftScene {
  const { model } = input;
  const runs = model.runs.length;
  const L = driftLayout(runs, model.figures);
  const colors = { A: kit.color(alleleToken('A')), a: kit.color(alleleToken('a')) };
  const ground = islandGround(kit, L);
  sea(kit, L.extent * 4 + 60, L);
  const bands = pqBands(kit, L, colors);
  const heightAt = (x: number, z: number) => ground.heightAt(x, z);
  plants(kit, islandPlants(L, islandPlantCounts(kit.tier)), heightAt, '--bio3d-island-grass');
  const flags = fateFlags(kit, L, colors, heightAt);
  // One body colour for all: the model counts gene copies, not genotypes (data on the beads).
  const figures = herd(kit, L.slots, heightAt, [0, 0], kit.color('--bio3d-creature'));
  figures.body.name = 'drift-figures';

  // The sun's shadow camera over the whole archipelago (High tier on a discrete GPU).
  kit.groundShadows([0, 0, 0], L.extent);

  const tags = L.islands.map((is) => {
    const t = kit.label(String(is.index + 1), tagPoint(is), 'muted');
    t.element.classList.add('drift3d__tag');
    t.element.dataset.island = String(is.index + 1);
    return t;
  });
  const tagText = L.islands.map(() => '');

  // The picked island's ring on the water (the picked figure has the herd's own ring).
  const ringMat = kit.own(
    new THREE.MeshStandardMaterial({ color: kit.color('--m3d-highlight'), roughness: 0.4 }),
  );
  ringMat.emissive.set(kit.color('--m3d-highlight'));
  ringMat.emissiveIntensity = kit.hdr ? 3 : 1;
  ringMat.userData.bloom = kit.hdr;
  const pickRing = kit.mesh(
    kit.geometry(new THREE.RingGeometry(1, 1.06, Math.max(48, kit.seg * 4)).rotateX(-Math.PI / 2)),
    ringMat,
  );
  pickRing.name = 'drift-pick-island';
  pickRing.visible = false;
  pickRing.raycast = () => undefined;
  // The picked animal: a glowing pointer over its antennae (besides the herd's ring at its feet).
  const pickMark = kit.mesh(
    kit.geometry(new THREE.ConeGeometry(0.26, 0.55, Math.max(8, kit.seg)).rotateX(Math.PI)),
    ringMat,
  );
  pickMark.name = 'drift-pick-figure';
  pickMark.visible = false;
  pickMark.raycast = () => undefined;

  const keys = L.islands.map((is) => beadKeys(is.index, 2 * model.figures));
  const classes = new Uint8Array(runs * model.figures);
  const fatesNow: Fate[] = L.islands.map(() => 'polymorphic');
  const G = model.generations;
  let shown = -1;

  const show = (g: number) => {
    if (g === shown) return;
    for (let i = 0; i < runs; i++) {
      const x = islandAt(model, i, g);
      if (!x) continue;
      bands.set(i, x.p);
      fatesNow[i] = x.fate;
      classes.set(pairing(x.beads.A, model.figures, keys[i] ?? []), i * model.figures);
      const text = `${String(i + 1)}${FATE_GLYPH[x.fate] ? ` ${FATE_GLYPH[x.fate]}` : ''}`;
      const tag = tags[i];
      if (tag && tagText[i] !== text) {
        tagText[i] = text;
        tag.element.textContent = text;
        tag.element.dataset.fate = x.fate;
      }
    }
    flags.show(fatesNow);
    figures.show(classes, false);
    shown = g;
  };
  show(0);

  const pts = subjectPoints(L);
  // One or two islands fill the stage: their names stand on both sides.
  if (runs > 2) {
    const xs = pts.map((p) => p[0]);
    const z = Math.max(...L.islands.map((is) => is.z));
    const row = L.islands.filter((is) => is.z > z - L.pitch / 2);
    const end = Math.max(...row.map((is) => is.x)) + L.pitch / 2;
    pts.push([end + NAMES_ROOM * (Math.max(...xs) - Math.min(...xs)), 0, z]);
  }
  const center = balancedCenter(pts, DRIFT_VIEW);
  const radius = Math.max(
    1,
    ...pts.map((p) => Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2])),
  );
  // Haze only beyond the archipelago: the sea's far edge melts into the horizon colour.
  const horizon = kit.color('--bio3d-sky-horizon');
  if (/^#[0-9a-f]{3,6}$/i.test(horizon)) {
    const camera = radius * 2.6;
    kit.scene.fog = new THREE.Fog(horizon, camera + radius * 0.5, camera + radius * 3.5);
  }

  const frames = Object.fromEntries(
    L.islands.map((is) => {
      // The island and its flag's top (the flag stands only when A is fixed or lost, but the
      // framing stays the same whatever the generation).
      const p = [...islandPoints(is), flags.top(is.index)];
      const c = balancedCenter(p, DRIFT_CLOSE_VIEW);
      const r = Math.max(1, ...p.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2])));
      return [
        islandFrame(is.index),
        { bounds: { center: c, radius: r, points: p }, dir: DRIFT_CLOSE_VIEW },
      ];
    }),
  );

  // Name callouts: the island nearest the camera (or the picked one) and its parts; one island
  // where A is fixed and one where it is lost, when the generation shown has them. Over the whole
  // archipelago only one island and its band (the tags carry the fates' glyphs), the names on
  // open water: an island with no other beside it.
  const proj = new THREE.Vector3();
  const at = new THREE.Vector3();
  let picked: number | null = null;
  let pickedSlot: number | null = null;
  let named = -1;
  let namedFigure = -1;
  let far = false;
  let farRegions: readonly Vec3[][] = [];
  const inView = (camera: THREE.Camera, p: Vec3) => {
    proj.set(p[0], p[1], p[2]).project(camera);
    return proj.z < 1 && Math.abs(proj.x) < 0.85 && Math.abs(proj.y) < 0.8;
  };
  const distance = (camera: THREE.Camera, p: Vec3) =>
    camera.position.distanceTo(at.set(p[0], p[1], p[2]));
  const islandTop = (i: number): Vec3 => {
    const is = L.islands[i];
    return is ? [is.x, ground.heightAt(is.x, is.z) + 0.2, is.z] : [0, 0, 0];
  };
  const onCoast = (i: number, angle: number, u: number, lift = 0.1): Vec3 => {
    const is = L.islands[i];
    if (!is) return [0, 0, 0];
    const r = u * coastAt(is, angle);
    const x = is.x + Math.cos(angle) * r;
    const z = is.z + Math.sin(angle) * r;
    return [x, ground.heightAt(x, z) + lift, z];
  };
  const onBand = (i: number, angle: number): Vec3 => {
    const is = L.islands[i];
    if (!is) return [0, 0, 0];
    const r = coastMax(is) + BAND_GAP + BAND_WIDTH / 2;
    return [is.x + Math.cos(angle) * r, 0.1, is.z + Math.sin(angle) * r];
  };
  const nearest = (camera: THREE.Camera, ok: (i: number) => boolean): number => {
    let best = -1;
    let d = Infinity;
    for (let i = 0; i < runs; i++) {
      if (!ok(i)) continue;
      const p = islandTop(i);
      if (!inView(camera, p)) continue;
      const e = distance(camera, p);
      if (e < d) {
        d = e;
        best = i;
      }
    }
    return best;
  };
  const meadowHull = (i: number): Vec3[] => {
    const is = L.islands[i];
    if (!is) return [];
    const out: Vec3[] = [];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const x = is.x + Math.cos(a) * is.meadow;
      const z = is.z + Math.sin(a) * is.meadow;
      out.push([x, 0.3, z], [x, 1.45, z]);
    }
    return out;
  };

  /** Each island with its band, animals and tag. */
  const hulls = L.islands.map((is) => islandPoints(is));
  /** Animals too small to point at one: the whole archipelago is in view. */
  const fromAfar = (camera: THREE.Camera): boolean => {
    const p = figures.point(0);
    const tip = figures.tipPoint(0);
    if (!p || !tip) return true;
    const i = nearest(camera, () => true);
    const d = distance(camera, i >= 0 ? islandTop(i) : p);
    const scale = camera.projectionMatrix.elements[5];
    return (scale * (tip[1] - p[1])) / d / 2 < TELL_APART;
  };
  /** The callouts over the whole archipelago. */
  const farCallouts = (camera: THREE.Camera): DriftAnchor[] => {
    const boxes = hulls.map((h) => screenRect(h, camera, 1, 1));
    /** No other island beside `points` of island i on that side of the picture. */
    const open = (i: number, points: readonly Vec3[], side: 1 | -1) =>
      points.every((p) => {
        proj.set(p[0], p[1], p[2]).project(camera);
        const x = (proj.x + 1) / 2;
        const y = (1 - proj.y) / 2;
        return !boxes.some(
          (b: Rect | null, k) =>
            k !== i &&
            b !== null &&
            y >= b.top &&
            y <= b.bottom &&
            (side > 0 ? b.right > x : b.left < x),
        );
      });
    /** Angle round an island of the side of the picture the names stand on. */
    const sideAngle = (i: number, side: 1 | -1) => {
      const is = L.islands[i];
      const { x, z } = camera.position;
      return (is ? Math.atan2(z - is.z, x - is.x) : 0) - (side * Math.PI) / 2;
    };
    // The band at that side and the beach towards the camera: the long name stands lower, clear of
    // the row behind.
    const parts = (i: number, side: 1 | -1): [Vec3, Vec3] => {
      const angle = sideAngle(i, side);
      return [onCoast(i, angle + (side * Math.PI) / 4, 0.9), onBand(i, angle)];
    };
    const sideOf = (i: number): 1 | -1 | 0 =>
      open(i, parts(i, 1), 1) ? 1 : open(i, parts(i, -1), -1) ? -1 : 0;
    const out: DriftAnchor[] = [];
    // Whatever its fate: the names stay on one island while the generations play.
    let i = nearest(camera, (k) => sideOf(k) !== 0);
    if (i < 0) i = nearest(camera, () => true);
    farRegions = hulls;
    const is = L.islands[i];
    if (is) {
      const side = sideOf(i) || 1;
      const [island, band] = parts(i, side);
      out.push({ id: 'island', point: island }, { id: 'band', point: band });
      // Its other half stands in the way of a leader too: both names go to that side.
      const angle = sideAngle(i, side);
      const [ux, uz] = [Math.cos(angle), Math.sin(angle)];
      const half = (hulls[i] ?? []).map((p): Vec3 => {
        const past = Math.max(0, (p[0] - is.x) * ux + (p[2] - is.z) * uz);
        return [p[0] - past * ux, p[1], p[2] - past * uz];
      });
      farRegions = [...hulls, half];
    }
    return out;
  };

  const callouts = (camera: THREE.Camera): Callout[] => {
    const fates = flags.shown();
    far = fromAfar(camera);
    if (far) return farCallouts(camera);
    const i =
      picked !== null && inView(camera, islandTop(picked))
        ? picked
        : nearest(camera, (k) => fates[k] === 'polymorphic') >= 0
          ? nearest(camera, (k) => fates[k] === 'polymorphic')
          : nearest(camera, () => true);
    named = i;
    namedFigure = -1;
    const out: DriftAnchor[] = [];
    if (i >= 0) {
      out.push({ id: 'island', point: onCoast(i, (3 * Math.PI) / 4, 0.9) });
      out.push({ id: 'band', point: onBand(i, Math.PI / 4) });
      // The picked figure, else the figure of that island nearest the camera: its antennae carry
      // its two gene copies.
      const mine = (s: number) => s >= i * model.figures && s < (i + 1) * model.figures;
      const pp = pickedSlot !== null && mine(pickedSlot) ? figures.point(pickedSlot) : null;
      let best = pp && inView(camera, pp) ? (pickedSlot ?? -1) : -1;
      let d = best >= 0 ? -Infinity : Infinity;
      for (let s = i * model.figures; s < (i + 1) * model.figures; s++) {
        const p = figures.point(s);
        if (!p || !inView(camera, p)) continue;
        const e = distance(camera, p);
        if (e < d) {
          d = e;
          best = s;
        }
      }
      namedFigure = best;
      const tips = best >= 0 ? figures.tipPoint(best) : null;
      if (tips) out.push({ id: 'genes', point: tips });
      const body = best >= 0 ? figures.point(best) : null;
      if (body) out.push({ id: 'figure', point: body });
    }
    // A fixed / lost island's name points at its flag (the named island's own flag first).
    const fate = (want: Fate) =>
      i >= 0 && fates[i] === want ? i : nearest(camera, (k) => k !== i && fates[k] === want);
    const fixed = fate('fixed');
    if (fixed >= 0) out.push({ id: 'fixed', point: flags.top(fixed), color: colors.A });
    const lost = fate('lost');
    if (lost >= 0) out.push({ id: 'lost', point: flags.top(lost), color: colors.a });
    return out;
  };

  return {
    kit,
    bounds: { center, radius, points: pts },
    frames,
    callouts,
    // From afar a name covers no island and its leader crosses none but its own; close up it
    // never covers the named island's figures nor the named figure.
    calloutObstacles: () => {
      if (far) return { avoid: hulls, regions: farRegions };
      const avoid: Vec3[][] = [];
      if (named >= 0) avoid.push(meadowHull(named));
      const p = namedFigure >= 0 ? figures.point(namedFigure) : null;
      if (p) {
        const r = FIGURE_CLEARANCE / 2;
        avoid.push([
          [p[0] - r, p[1] - 0.4, p[2]],
          [p[0] + r, p[1] - 0.4, p[2]],
          [p[0], p[1] + 0.9, p[2]],
        ]);
      }
      return { avoid };
    },
    // A generation is all the picture shows of the time: the page's.
    setTime(t, said = t) {
      show(generationAt(said, G));
    },
    tick(dt) {
      figures.tick(dt);
    },
    rest() {
      figures.rest();
    },
    pick(ray: THREE.Raycaster) {
      const f = figures.pick(ray);
      const g = ray.intersectObject(ground.mesh, false)[0];
      const b = ray.intersectObject(bands.mesh, false)[0];
      const land = [
        g ? { d: g.distance, i: ground.islandOfFace(g.faceIndex ?? -1) } : null,
        b ? { d: b.distance, i: bands.islandOfFace(b.faceIndex ?? -1) } : null,
      ]
        .filter((x): x is { d: number; i: number | null } => x !== null && x.i !== null)
        .sort((x, y) => x.d - y.d)[0];
      if (f && (!land || f.distance <= land.d + 1e-6)) return `figure:${String(f.slot)}`;
      return land && land.i !== null ? `island:${String(land.i)}` : null;
    },
    select(id) {
      const s = parseSelection(id);
      pickedSlot = s?.kind === 'figure' ? s.slot : null;
      figures.select(pickedSlot);
      const tip = pickedSlot !== null ? figures.tipPoint(pickedSlot) : null;
      pickMark.visible = !!tip;
      if (tip) pickMark.position.set(tip[0], tip[1] + 0.85, tip[2]);
      picked =
        s?.kind === 'island'
          ? s.island
          : s?.kind === 'figure'
            ? Math.floor(s.slot / Math.max(1, model.figures))
            : null;
      const is = s?.kind === 'island' ? L.islands[s.island] : undefined;
      pickRing.visible = !!is;
      if (is) {
        const r = coastMax(is) + BAND_GAP + BAND_WIDTH + 0.3;
        pickRing.position.set(is.x, 0.04, is.z);
        pickRing.scale.set(r, 1, r);
      }
    },
    state: () => {
      const cls = figures.classes();
      const beadsA = L.islands.map((_, i) => {
        let n = 0;
        for (let s = i * model.figures; s < (i + 1) * model.figures && s < cls.length; s++)
          n += 2 - (cls[s] ?? 0);
        return n;
      });
      const count = (name: string) => {
        const m = kit.scene.getObjectByName(name);
        return m instanceof THREE.InstancedMesh ? m.count : 0;
      };
      return {
        generation: shown,
        islands: runs,
        figures: model.figures,
        per: model.per,
        beadsA,
        tips: { A: count('hw-allele-A'), a: count('hw-allele-a') },
        bands: [...bands.shown()],
        fates: [...flags.shown()],
        tags: [...tagText],
        figurePoint: figures.point(0),
        islandPoints: L.islands.map((_, i) => islandTop(i)),
        bandPoints: L.islands.map((_, i) => onBand(i, Math.PI / 2)),
      };
    },
  };
}
