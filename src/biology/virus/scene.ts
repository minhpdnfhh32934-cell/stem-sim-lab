/**
 * The 3D illustration of "Khái quát về virus" with the biology kit: an icosahedral capsid of
 * protein units (`geometry.ts` places them) that is cut open, so the coiled nucleic acid inside is
 * seen, and, for an enveloped virus, a cut-open envelope with its two layers of lipids and its
 * glycoprotein spikes. The units of the opening are left as thin rings: none is missing from the
 * count. A tap picks the part in front. Static; the kit frees it all.
 */
import * as THREE from 'three';
import { deepen } from '@/ui/three/color';
import { DEFAULT_VIEW } from '@/ui/three/frame';
import { visibleHits } from '@/ui/three/pick';
import type { Bio3DScene, SceneKit } from '../view3d/kit';
import { coat, mark, tint } from '../view3d/primitives/coat';
import { Patches, cutShell } from '../view3d/primitives/cutaway';
import { clearestSpot, onScreen } from '../view3d/sideAnchors';
import {
  VIRUS_OPENING,
  VIRUS_SIZE,
  capsidRadius,
  capsomereCentres,
  coreCoil,
  icosahedronVertices,
  openDirections,
  type V3,
} from './geometry';
import { partsShown, type VirusPart } from './parts';

export interface VirusSceneOptions {
  enveloped: boolean;
  /** Part names to write ("Hiện tên"), or null: none. */
  names: Readonly<Partial<Record<VirusPart, string>>> | null;
}

/** Room kept beside the virus for its names (px). */
export const NAME_ROOM = { left: 140, right: 140 };

/** Thickness of the capsid's wall under its units, and of the envelope. */
const CAPSID_WALL = 0.16;
const ENVELOPE_WALL = 0.26;

/**
 * A protein unit of the capsid: `lobes` lumps around a small hollow (radius 1, standing on z = 0
 * and rising along z). `droop` lets the lumps down where the wall falls away around a corner.
 */
function unitGeometry(lobes: number, droop: number, detail: number): THREE.BufferGeometry {
  const p = new Patches();
  for (let k = 0; k < lobes; k++) {
    const a = (k / lobes) * 2 * Math.PI;
    p.add(
      new THREE.SphereGeometry(0.44, detail, Math.round(detail * 0.7))
        .rotateX(Math.PI / 2)
        .translate(0.58 * Math.cos(a), 0.58 * Math.sin(a), 0.06 - droop),
      (_x, _y, z) => 0.62 + 0.38 * Math.min(1, Math.max(0, (z + droop) / 0.45)),
    );
  }
  p.add(new THREE.CircleGeometry(0.45, 10).translate(0, 0, 0.18 - droop / 2), 0.55);
  return p.build();
}

/** A spike: a stalk out of the membrane and a head of three lobes (along +z, 1 long). */
function spikeGeometry(detail: number): THREE.BufferGeometry {
  const p = new Patches().add(
    new THREE.CylinderGeometry(0.1, 0.075, 0.8, 8).rotateX(Math.PI / 2).translate(0, 0, 0.36),
    0.82,
  );
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * 2 * Math.PI;
    p.add(
      new THREE.SphereGeometry(0.17, detail, Math.round(detail * 0.75))
        .scale(1, 1, 1.35)
        .translate(0.125 * Math.cos(a), 0.125 * Math.sin(a), 0.82),
    );
  }
  return p.build();
}

/** The capsid's wall without its opening (opening towards +z of `frame`). */
function capsidWall(frame: THREE.Quaternion, cols: number, rows: number): THREE.BufferGeometry {
  const { capsid: r } = VIRUS_SIZE;
  const d = new THREE.Vector3();
  const at = (theta: number, j: number, under: number, shade: number) => {
    const a = (j / cols) * 2 * Math.PI;
    d.set(Math.sin(theta) * Math.cos(a), Math.sin(theta) * Math.sin(a), Math.cos(theta));
    const out = capsidRadius(r, d.clone().applyQuaternion(frame).toArray()) - under;
    return [d.x * out, d.y * out, d.z * out, shade] as const;
  };
  const from = VIRUS_OPENING.capsid;
  const theta = (i: number) => from + ((Math.PI - from) * i) / rows;
  return new Patches()
    .grid(rows, cols, (i, j) => at(theta(i), j, 0, 0.8), { wrap: true, flip: true })
    .grid(1, cols, (i, j) => at(from, j, i * CAPSID_WALL, 1), { wrap: true })
    .grid(rows, cols, (i, j) => at(theta(i), j, CAPSID_WALL, 0.72 - 0.2 * (i / rows)), {
      wrap: true,
    })
    .build();
}

export function buildVirusScene(kit: SceneKit, o: VirusSceneOptions): Bio3DScene {
  const S = VIRUS_SIZE;
  const high = kit.tier === 'high';
  const partOf = new Map<THREE.Object3D, VirusPart>();
  const mats = new Map<VirusPart, THREE.MeshStandardMaterial[]>();
  const pickables: THREE.Object3D[] = [];
  const own = (part: VirusPart, obj: THREE.Object3D, mat: THREE.MeshStandardMaterial) => {
    partOf.set(obj, part);
    pickables.push(obj);
    mats.set(part, [...(mats.get(part) ?? []), mat]);
  };
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const z = new THREE.Vector3(0, 0, 1);
  const spin = new THREE.Quaternion();
  /** What is laid out around +z, turned to the opening. */
  const open = new THREE.Vector3(...VIRUS_OPENING.towards).normalize();
  const cut = new THREE.Group();
  cut.quaternion.setFromUnitVectors(z, open);
  kit.scene.add(cut);

  // Core: a coiled thread (the nucleic acid), inside the capsid.
  const coil = new THREE.CatmullRomCurve3(coreCoil(S.core).map((v) => new THREE.Vector3(...v)));
  const coreMat = coat(kit, kit.color('--chart-5'), { roughness: 0.4 });
  const steps = high ? 420 : 240;
  const thread = kit.geometry(new THREE.TubeGeometry(coil, steps, 0.105, high ? 10 : 7, false));
  own('core', kit.mesh(thread, coreMat), coreMat);

  // Capsid: its wall, and a protein unit on every place of the icosahedron.
  const capColor = tint(kit, '--chart-1', 0.24, 0.62);
  const wallMat = coat(kit, capColor, { shaded: true, roughness: 0.6 });
  const wall = capsidWall(cut.quaternion, high ? 96 : 56, high ? 34 : 18);
  own('capsid', kit.mesh(kit.geometry(wall), wallMat, cut), wallMat);
  const centres = capsomereCentres(S.capsid, S.facets);
  const corners = icosahedronVertices(S.capsid);
  const near = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const inOpening = (c: V3) =>
    p
      .set(...c)
      .normalize()
      .angleTo(open) <
    VIRUS_OPENING.capsid + 0.08;
  /** Turns a unit to stand on the shell at c. */
  const stand = (c: V3, k: number) => {
    p.set(...c);
    q.setFromUnitVectors(z, s.copy(p).normalize()).multiply(spin.setFromAxisAngle(z, 0.4 * k));
  };
  const size = 0.35;
  const unitMat = coat(kit, capColor, { shaded: true, roughness: 0.5 });
  // Five lumps on the twelve corners, six everywhere else.
  for (const lobes of [5, 6]) {
    const places = centres.filter(
      (c) => corners.some((v) => near(v, c) < 0.01) === (lobes === 5) && !inOpening(c),
    );
    const units = kit.instanced(
      kit.geometry(unitGeometry(lobes, lobes === 5 ? 0.24 : 0, high ? 12 : 7)),
      unitMat,
      places.length,
    );
    places.forEach((c, k) => {
      stand(c, k);
      units.setMatrixAt(k, m4.compose(p, q, s.setScalar(size)));
    });
    units.instanceMatrix.needsUpdate = true;
    own('capsid', units, unitMat);
  }
  // The units of the opening: only their outlines.
  const taken = centres.filter(inOpening);
  const ringMat = coat(kit, capColor);
  const rings = kit.instanced(
    kit.geometry(new THREE.TorusGeometry(0.8, 0.035, 4, 24)),
    ringMat,
    taken.length,
  );
  taken.forEach((c, k) => {
    stand(c, 0);
    rings.setMatrixAt(k, m4.compose(p, q, s.setScalar(size)));
  });
  rings.instanceMatrix.needsUpdate = true;
  own('capsid', rings, ringMat);

  // Envelope: a cut-open bubble of two layers of lipids, and its spikes.
  const top = Math.cos(VIRUS_OPENING.envelope);
  const spikes = o.enveloped ? openDirections(S.spikes, top - 0.1) : [];
  if (o.enveloped) {
    const color = tint(kit, '--subject-biology', 0.32, 0.75);
    const R = S.envelope;
    const skin = coat(kit, color, {
      shaded: true,
      roughness: 0.55,
      relief: { frequency: 7, height: 0.02 },
    });
    const shell = cutShell(
      { shape: 'sphere', half: [R, R, R] },
      {
        outer: 0,
        inner: -ENVELOPE_WALL,
        cut: R * top,
        lip: R * (top + 0.7),
        cols: high ? 112 : 72,
        rows: high ? 26 : 16,
        bilayer: true,
      },
    );
    own('envelope', kit.mesh(kit.geometry(shell), skin, cut), skin);
    // Heads of the lipids along the two sides of the cut.
    const head = 0.062;
    const heads: V3[] = [];
    for (const r of [R - 0.7 * head, R - ENVELOPE_WALL + 0.7 * head]) {
      const wide = Math.sqrt(r * r - (R * top) ** 2);
      const n = Math.floor((2 * Math.PI * wide) / ((high ? 2.05 : 2.3) * head));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI;
        heads.push([wide * Math.cos(a), wide * Math.sin(a), R * top + 0.02]);
      }
    }
    const headMat = coat(kit, deepen(color, 0.06, 1, 1), { roughness: 0.4 });
    const lipids = kit.instanced(
      kit.geometry(new THREE.SphereGeometry(1, high ? 10 : 7, high ? 7 : 4)),
      headMat,
      heads.length,
      cut,
    );
    heads.forEach((c, k) => {
      lipids.setMatrixAt(k, m4.compose(p.set(...c), q.identity(), s.setScalar(head)));
    });
    lipids.instanceMatrix.needsUpdate = true;
    own('envelope', lipids, headMat);

    const spikeMat = coat(kit, kit.color('--chart-2'), { shaded: true, roughness: 0.42 });
    const mesh = kit.instanced(
      kit.geometry(spikeGeometry(high ? 12 : 7)),
      spikeMat,
      spikes.length,
      cut,
    );
    spikes.forEach((d, k) => {
      q.setFromUnitVectors(z, p.set(...d)).multiply(spin.setFromAxisAngle(z, 1.7 * k));
      mesh.setMatrixAt(k, m4.compose(p.multiplyScalar(R), q, s.setScalar(S.spikeLength * 1.15)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    own('spikes', mesh, spikeMat);
  }

  // Names ("Hiện tên"): beside the virus, each with a line to its part (the page draws them).
  const reach = o.enveloped ? S.envelope + S.spikeLength + 0.1 : S.capsid + 0.3;
  const inScene = (v: V3): V3 =>
    p
      .set(...v)
      .applyQuaternion(cut.quaternion)
      .toArray();
  /** Of these points, the one farthest towards (right, up, view) on the opening screen. */
  const view = new THREE.Vector3(...DEFAULT_VIEW).normalize();
  const towards = (points: readonly V3[], right: number, up: number, front: number): V3 => {
    const d = new THREE.Vector3(...onScreen([0, 0, 0], right, up)).addScaledVector(view, front);
    const far = (v: V3) => v[0] * d.x + v[1] * d.y + v[2] * d.z;
    return points.reduce((a, b) => (far(b) > far(a) ? b : a));
  };
  const kept = centres.filter((c) => !inOpening(c));
  // The core through the opening, clear of the rings' lines.
  const seen = coreCoil(S.core).filter(
    (c) =>
      p
        .set(...c)
        .normalize()
        .angleTo(open) < 0.6,
  );
  const rim = Array.from({ length: 48 }, (_, i): V3 => {
    const a = (i / 48) * 2 * Math.PI;
    const r = S.envelope - ENVELOPE_WALL / 2;
    const wide = Math.sqrt(1 - top * top);
    return inScene([r * wide * Math.cos(a), r * wide * Math.sin(a), r * top]);
  });
  const at: Record<VirusPart, V3> = {
    core: clearestSpot(
      seen,
      kept.map((c) => ({ at: c, r: size })),
    ) ?? [0, 0, 0],
    capsid: o.enveloped ? towards(kept, -0.25, -0.35, 1) : towards(kept, 0.45, -0.6, 0.8),
    envelope: towards(rim, -1, 0.35, 0),
    spikes: spikes.length
      ? towards(
          spikes.map((d) => inScene([d[0] * reach, d[1] * reach, d[2] * reach])),
          1,
          -0.45,
          0.2,
        )
      : [0, 0, 0],
  };
  const callouts = o.names
    ? partsShown(o.enveloped).flatMap((part) =>
        o.names?.[part] ? [{ id: part, point: at[part] }] : [],
      )
    : [];
  const outline = icosahedronVertices(reach);
  // From behind, the closed side hides what is inside: only the outermost parts are named then.
  const outside: readonly VirusPart[] = o.enveloped ? ['envelope', 'spikes'] : ['capsid'];
  const isOutside = (c: { id: VirusPart }) => outside.includes(c.id);

  let selected: VirusPart | null = null;
  const select = (id: string | null) => {
    selected = partsShown(o.enveloped).find((x) => x === id) ?? null;
    for (const [part, list] of mats)
      for (const mat of list) mark(kit, mat, part === selected ? 0.35 : 0);
  };

  return {
    kit,
    bounds: {
      center: [0, 0, 0],
      radius: reach * 1.12,
      ...(o.names ? { labelInsets: NAME_ROOM } : {}),
    },
    ...(o.names
      ? {
          callouts: (camera) =>
            camera.position.dot(open) > 0 ? callouts : callouts.filter(isOutside),
          calloutObstacles: () => ({ avoid: [outline] }),
        }
      : {}),
    pick: (ray) => {
      const hit = visibleHits(ray, pickables)[0];
      return hit ? (partOf.get(hit.object) ?? null) : null;
    },
    select,
    state: () => ({
      enveloped: o.enveloped,
      capsomeres: kept.length + taken.length,
      spikes: spikes.length,
      parts: partsShown(o.enveloped),
      named: callouts.map((c) => c.id),
      selected,
    }),
  };
}
