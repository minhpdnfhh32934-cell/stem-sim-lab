import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { Assembly, slab } from '../assembly';
import { LOOKS } from '../looks';
import { FINISHES, type Finish } from '../palette';
import { slottedMassPieces } from '../props/mech-a';
import {
  HANGER_LAYOUT,
  leverBarPieces,
  leverFramePieces,
  leverHangerPieces,
  leverNutPieces,
  MASS_SIZE,
  NUT_PITCH,
} from '../props/moment-of-force';
import { part } from '../props/parts';
import { type Pieces, shift } from '../props/pilot';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

/** A material in a palette finish's colour and look (the props' own). */
function finishOf(kit: Assembly, finish: Finish): THREE.MeshStandardMaterial {
  const spec: { color: string; look: keyof typeof LOOKS } = FINISHES[finish];
  return kit.own(new THREE.MeshStandardMaterial({ color: spec.color, ...LOOKS[spec.look] }));
}

/** A prop's pieces drawn as the rig's: one mesh per finish under `parent`, the body in `body`. */
function draw(
  kit: Assembly,
  pieces: Pieces,
  body: THREE.Material,
  parent: THREE.Object3D,
): THREE.Mesh[] {
  return Object.entries(pieces).map(([finish, list]) =>
    kit.mesh(
      kit.keep(part(finish as Finish | 'body', true, list).geometry),
      finish === 'body' ? body : finishOf(kit, finish as Finish),
      parent,
    ),
  );
}

// Moment of a force: a lever balance. On a base, a post carries the pivot; a bar 0.62 m long with
// a hole every 5 cm turns on it, a pointer below the pivot against a scale, and two rubber stops
// under the bar's ends. The rig: the bar at the run's `tilt`; two hangers on it at the dialled
// distances, each with its stack of 50 g slotted masses (its own 50 g the first), hanging plumb as
// the bar turns. Assembled by hand (Phase N3, `pose.piece`), the bar, its balancing nut, each
// hanger and the rotary sensor are drawn only once fitted; at a desk (no `piece`) all of them.

const BASE = 0.02;
const PIVOT = 0.4; // the pivot's height above the base
/** The mass of a hanger, and of each slotted mass on it (kg): 50 g. */
const UNIT = 0.05;
const MAX_SLOTS = 3; // 200 g at most on a hanger: its own 50 g and three slotted masses
const DEG = Math.PI / 180;
/** The bar's middle hangs this far right of the pivot when it is hung by the wrong hole (m). */
const OFF_CENTRE = 0.05;
/** The balancing nut's home on the bar's right end (x, from its middle), the hook's depth in a hole. */
const NUT_HOME = 0.3;
const HOOK_IN_HOLE = 0.003;

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };

/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;

function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

/** The base (the entity's mesh), the post and its foot, the scale behind the pointer, the stops. */
function frame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  const steel = own(new THREE.MeshStandardMaterial({ color: '#b4bcc4', ...LOOKS.metal }));
  const white = own(new THREE.MeshStandardMaterial({ color: '#f2f2ee', ...LOOKS.matte }));
  const rubber = own(new THREE.MeshStandardMaterial({ color: '#2b2e32', ...LOOKS.rubber }));
  const body = keep(slab(w, d, BASE, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  const y0 = -h / 2 + BASE;
  mesh(keep(new THREE.BoxGeometry(0.03, PIVOT + 0.02, 0.03)), painted).position.set(
    0,
    y0 + (PIVOT + 0.02) / 2,
    -0.03,
  );
  // The pivot's shoulder and slotted cap, the bearing plate, the base's screws, the scale's ticks.
  draw(kit, shift(leverFramePieces(PIVOT, w, d), 0, y0, 0), painted, kit.group);
  mesh(
    keep(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 12).rotateX(Math.PI / 2)),
    steel,
  ).position.set(0, y0 + PIVOT, -0.005);
  // The scale: a white arc plate behind the pointer's tip, below the pivot.
  const scale = mesh(
    keep(new THREE.RingGeometry(0.1, 0.13, 24, 1, -Math.PI / 2 - 0.3, 0.6)),
    white,
  );
  scale.position.set(0, y0 + PIVOT, -0.0145);
  scale.castShadow = false;
  // Stops under the bar's ends, where a 10° tilt brings them down.
  for (const s of [-1, 1]) {
    const x = s * 0.27;
    const y = y0 + PIVOT - Math.tan(10 * DEG) * 0.27 - 0.025 / 2 - 0.015;
    mesh(keep(new THREE.BoxGeometry(0.03, 0.03, 0.03)), rubber).position.set(x, y, -0.03);
    mesh(keep(new THREE.BoxGeometry(0.02, y - y0, 0.02)), painted).position.set(
      x,
      y0 + (y - y0) / 2 - 0.015,
      -0.03,
    );
  }
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

/** The bar with its holes and pointer, the two hangers and their slotted masses. */
function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const y0 = BASE;
  const wood = own(new THREE.MeshStandardMaterial({ color: '#c9a36a', ...LOOKS.matte }));
  const dark = own(new THREE.MeshStandardMaterial({ color: '#2b2f36', ...LOOKS.plastic }));
  const brass = own(new THREE.MeshStandardMaterial({ color: '#c9a24a', ...LOOKS.metal }));
  const slotted = own(new THREE.MeshStandardMaterial({ color: '#b8923f', ...LOOKS.metal }));
  const steel = own(new THREE.MeshStandardMaterial({ color: '#c9ced3', ...LOOKS.metal }));
  // A prop's pieces, merged once, drawn again for each copy (the masses, the two hangers).
  const kept = (pieces: Pieces, body: THREE.Material) =>
    Object.entries(pieces).map(([finish, list]) => ({
      geometry: keep(part(finish as Finish | 'body', true, list).geometry),
      material: finish === 'body' ? body : finishOf(kit, finish as Finish),
    }));
  const copyOf = (parts: ReturnType<typeof kept>, parent: THREE.Object3D) =>
    parts.map(({ geometry, material }) => mesh(geometry, material, parent));
  // The swing turns about the pivot; the bar hangs in it by its middle hole, centred on the pivot —
  // or, hung by another hole (`PieceState.mistaken`), off to the right by `OFF_CENTRE`.
  const bar = new THREE.Group();
  bar.name = 'bar';
  bar.position.set(0, y0 + PIVOT, 0);
  kit.group.add(bar);
  const wooden = new THREE.Group();
  wooden.name = 'bar-wood';
  bar.add(wooden);
  draw(kit, leverBarPieces(), wood, wooden);
  const pointer = mesh(
    keep(new THREE.BoxGeometry(0.003, 0.12, 0.002).translate(0, -0.06, 0)),
    dark,
    wooden,
  );
  pointer.position.z = -0.012;
  pointer.castShadow = false;
  // The balancing nut on the bar's threaded right end (its axis along the bar), as far in or out
  // as it is turned (`NUT_PITCH` per turn).
  const nut = new THREE.Group();
  nut.name = 'nut';
  nut.rotation.z = -Math.PI / 2;
  wooden.add(nut);
  draw(kit, leverNutPieces(), brass, nut);
  nut.position.x = NUT_HOME;
  // The rotary sensor at the pivot, behind the post.
  const sensor = mesh(keep(new THREE.BoxGeometry(0.05, 0.05, 0.04)), dark);
  sensor.name = 'sensor';
  sensor.position.set(0, y0 + PIVOT, -0.07);
  // A hanger (the piece's own model): its hook through a hole of the bar, its 50 g flange at the
  // foot and, on its stem, the slotted masses over its own 50 g — kept plumb as the bar turns.
  const hangerParts = kept(leverHangerPieces(), steel);
  const massParts = kept(slottedMassPieces(MASS_SIZE), slotted);
  const hangers = [0, 1].map((i) => {
    const g = new THREE.Group();
    g.name = `hanger-${i + 1}`;
    kit.group.add(g);
    copyOf(hangerParts, g);
    const slots = Array.from({ length: MAX_SLOTS }, (_, k) => {
      const slot = new THREE.Group();
      slot.name = `slot-${k + 1}`;
      // its slot opens towards the student (+z, as the model has it)
      slot.position.y = HANGER_LAYOUT.firstMass + k * HANGER_LAYOUT.massStep;
      g.add(slot);
      copyOf(massParts, slot);
      return slot;
    });
    return { group: g, slots };
  });

  let tilt = NaN;
  let offset = NaN;
  const drawn = { d1: NaN, d2: NaN, m1: NaN, m2: NaN };
  const place = () => {
    const theta = -tilt * DEG; // + tilt: right end down
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    for (let i = 0; i < hangers.length; i++) {
      // The marks are read from the bar's middle: from the pivot, `offset` further right.
      const x = (i === 0 ? -drawn.d1 : drawn.d2) + (Number.isFinite(offset) ? offset : 0);
      hangers[i]?.group.position.set(
        x * c,
        y0 + PIVOT + x * s + HOOK_IN_HOLE - HANGER_LAYOUT.hookTop,
        0,
      );
    }
  };
  const pose = (p: BenchPose) => {
    const { parameters, sample } = p;
    // Assembled by hand: each part drawn once its piece is fitted.
    const barOn = pieceOf(p, 'bar').fitted;
    bar.visible = barOn;
    nut.visible = barOn && pieceOf(p, 'nut').fitted;
    sensor.visible = p.piece !== undefined && pieceOf(p, 'rotary-sensor').fitted;
    const left = hangers[0];
    const right = hangers[1];
    if (left) left.group.visible = barOn && pieceOf(p, 'hanger-left').fitted;
    if (right) right.group.visible = barOn && pieceOf(p, 'hanger-right').fitted;
    // Hung by another hole, the bar's middle is off the pivot; the nut stands as far out as turned.
    const off = pieceOf(p, 'bar').mistaken ? OFF_CENTRE : 0;
    nut.position.x = NUT_HOME + (pieceOf(p, 'nut').turn * NUT_PITCH) / 360;
    const next = Number.isFinite(sample.tilt) ? (sample.tilt ?? 0) : 0;
    const d1 = parameters.distance1 ?? 0.15;
    const d2 = parameters.distance2 ?? 0.3;
    const m1 = parameters.mass1 ?? 0.1;
    const m2 = parameters.mass2 ?? 0.05;
    let moved = false;
    if (next !== tilt) {
      tilt = next;
      bar.rotation.z = -tilt * DEG;
      moved = true;
    }
    if (off !== offset) {
      offset = off;
      wooden.position.x = off;
      moved = true;
    }
    if (d1 !== drawn.d1 || d2 !== drawn.d2) {
      drawn.d1 = d1;
      drawn.d2 = d2;
      moved = true;
    }
    if (moved) place();
    if (m1 !== drawn.m1 || m2 !== drawn.m2) {
      drawn.m1 = m1;
      drawn.m2 = m2;
      for (let i = 0; i < hangers.length; i++) {
        const n = Math.round((i === 0 ? m1 : m2) / UNIT) - 1; // less the hanger's own 50 g
        const slots = hangers[i]?.slots ?? [];
        for (let k = 0; k < slots.length; k++) {
          const slot = slots[k];
          if (slot) slot.visible = k < n;
        }
      }
    }
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

export const leverBalance: BenchModel = {
  frame,
  rig,
  reads: ['tilt'],
  fullScale: { tilt: 10 },
};
