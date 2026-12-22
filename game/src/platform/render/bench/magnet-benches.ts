import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { Assembly, slab } from '../assembly';
import { LOOKS } from '../looks';
import { FINISHES, type Finish } from '../palette';
import { carriagePieces, magnetPieces as barMagnetPieces } from '../props/induction';
import { LOOP_LAYOUT, loopPieces, magnetPieces } from '../props/magnetic-force';
import { part } from '../props/parts';
import { type Pieces, shift } from '../props/pilot';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// Grade 12 magnetism, assembled by hand (Phase N4, `pose.piece`). The current balance: its base, a
// stand and the arm over the base are the apparatus; the rig draws the U-magnet once it stands on
// the turntable on the balance's pan, turned so its field makes the run's angle α with the wire,
// and the wire loop once hung from the arm, its bottom wire L long across the magnet's gap. The
// balance, the turntable, the supply and the ammeter are pieces drawn as themselves. The induction
// track: a track with a coil saddle at its middle and a centre-zero galvanometer wired to it; the
// rig draws the coil once on its saddle (longer for more turns: a look only), the carriage and the
// bar magnet in its cradle at the run's `magnetPosition` (1:1, the hand's while no run goes), the
// magnet turned by the `polarity`, and the galvanometer's needle with its `current`. At a desk
// station (no `pose.piece`) every part is drawn.

const BASE = 0.02;
const METER = { radius: 0.045, sweep: (100 * Math.PI) / 180 };

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };
/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;

function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

function base(item: ItemDefinition) {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const body = kit.keep(slab(w, d, BASE, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  return { kit, body, y0: -h / 2 + BASE };
}

/** A meter's case and face at (x, y) facing +z, on its back at z. */
function meter(kit: Assembly, x: number, y: number, z: number) {
  const { keep, own, mesh } = kit;
  const dark = own(new THREE.MeshStandardMaterial({ color: '#2b2f36', ...LOOKS.plastic }));
  const white = own(new THREE.MeshStandardMaterial({ color: '#f4f5f2', ...LOOKS.matte }));
  mesh(keep(new THREE.BoxGeometry(0.12, 0.12, 0.05)), dark).position.set(x, y, z);
  const face = mesh(keep(new THREE.CircleGeometry(METER.radius, 28)), white);
  face.position.set(x, y, z + 0.026);
  face.castShadow = false;
}

/** A meter's needle (in the rig) at (x, y, z); returns its pose by share of the scale (0–1). */
function needle(kit: Assembly, x: number, y: number, z: number) {
  const red = kit.own(new THREE.MeshStandardMaterial({ color: '#c8402f', ...LOOKS.painted }));
  const n = kit.mesh(
    kit.keep(
      new THREE.BoxGeometry(0.0015, METER.radius * 0.85, 0.001).translate(0, METER.radius * 0.4, 0),
    ),
    red,
  );
  n.name = 'needle';
  n.castShadow = false;
  n.position.set(x, y - METER.radius * 0.45, z);
  return (share: number) => {
    n.rotation.z = METER.sweep / 2 - Math.min(Math.max(share, 0), 1) * METER.sweep;
  };
}

// ---------------------------------------------------------------------------------------------

/**
 * The balance on the base under the arm (its pan's top over the base's top), the turntable on its
 * pan and the magnet on the turntable: a yoke and two pole plates across a 3 cm gap.
 */
const PAN = { x: -0.06, top: 0.045, table: 0.01 };
const MAGNET = { gap: 0.03, yoke: 0.012, height: 0.07 };
/** The arm's height over the base's top; the wire across the gap, at the poles' middle. */
const ARM_Y = 0.25;
const WIRE_Y = PAN.top + PAN.table + MAGNET.yoke + (MAGNET.height - MAGNET.yoke) / 2;
/** The loops on offer (their bottom wire's length L, m) and the one nearest `length`. */
const LOOP_LENGTHS = [0.02, 0.04, 0.08] as const;
const nearest = (length: number) =>
  LOOP_LENGTHS.reduce((best, l) => (Math.abs(l - length) < Math.abs(best - length) ? l : best));

/** A material in a palette finish's colour and look (the props' own). */
function finishOf(kit: Assembly, finish: Finish): THREE.MeshStandardMaterial {
  const spec: { color: string; look: keyof typeof LOOKS } = FINISHES[finish];
  return kit.own(new THREE.MeshStandardMaterial({ color: spec.color, ...LOOKS[spec.look] }));
}

/** A prop's pieces drawn as the rig's: one mesh per finish under `parent`, the body in `body`. */
function drawPieces(kit: Assembly, pieces: Pieces, body: THREE.Material, parent: THREE.Object3D) {
  for (const [finish, list] of Object.entries(pieces)) {
    kit.mesh(
      kit.keep(part(finish as Finish | 'body', true, list).geometry),
      finish === 'body' ? body : finishOf(kit, finish as Finish),
      parent,
    );
  }
}

function balanceFrame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const { kit, body, y0 } = base(item);
  const { keep, own, mesh } = kit;
  const steel = own(new THREE.MeshStandardMaterial({ color: '#b4bcc4', ...LOOKS.metal }));
  // The stand (the item's colour) at the back and its arm reaching over the balance's place.
  mesh(keep(new THREE.BoxGeometry(0.02, 0.26, 0.02)), painted).position.set(
    PAN.x,
    y0 + 0.13,
    -0.12,
  );
  const arm = mesh(keep(new THREE.BoxGeometry(0.012, 0.012, 0.13)), steel);
  arm.name = 'arm';
  arm.position.set(PAN.x, y0 + ARM_Y, -0.06);
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

function balanceRig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const north = own(new THREE.MeshStandardMaterial({ color: '#c8402f', ...LOOKS.painted }));
  const copper = own(new THREE.MeshStandardMaterial({ color: '#b87333', ...LOOKS.metal }));
  const thread = own(new THREE.MeshStandardMaterial({ color: '#f2efe6', ...LOOKS.matte }));
  // The U-magnet on the turntable (its own model, the N pole at +z), turned about the vertical so
  // the field makes the run's angle α with the wire (the wire runs along x; at α = 90° the field
  // runs along z), and half a turn more when it was stood the other way round (Phase N8d).
  const magnet = new THREE.Group();
  magnet.name = 'magnet';
  magnet.position.set(PAN.x, BASE + PAN.top + PAN.table, 0);
  kit.group.add(magnet);
  drawPieces(kit, shift(magnetPieces(), 0, MAGNET.height / 2, 0), north, magnet);
  // The wire loops, one for each length on offer (2, 4, 8 cm), the one fitted shown: each hung by
  // a thread from the arm, its bottom wire across the gap at the poles' middle.
  const hangs = WIRE_Y - LOOP_LAYOUT.bottom;
  const eyeTop = LOOP_LAYOUT.eye + 0.0072;
  const loops = LOOP_LENGTHS.map((length) => {
    const group = new THREE.Group();
    group.name = `loop-${Math.round(length * 100)}`; // loop-2, loop-4, loop-8 (cm)
    group.position.set(PAN.x, BASE + hangs, 0);
    kit.group.add(group);
    drawPieces(kit, loopPieces([length, 0.12, 0.01]), copper, group);
    const up = ARM_Y - hangs - eyeTop;
    const line = mesh(
      keep(new THREE.CylinderGeometry(0.0006, 0.0006, up, 5).translate(0, eyeTop + up / 2, 0)),
      thread,
      group,
    );
    line.castShadow = false;
    return { length, group };
  });
  let a = NaN;
  let quarter = NaN;
  const pose = (p: BenchPose) => {
    const { parameters } = p;
    const stood = pieceOf(p, 'magnet');
    magnet.visible = stood.fitted;
    const nl = Number.isFinite(parameters.wireLength) ? (parameters.wireLength ?? 0.04) : 0.04;
    const na = Number.isFinite(parameters.angle) ? (parameters.angle ?? 90) : 90;
    const nq = stood.quarter === 2 ? 2 : 0;
    if (na !== a || nq !== quarter) {
      a = na;
      quarter = nq;
      magnet.rotation.y = ((90 - a) * Math.PI) / 180 + (quarter * Math.PI) / 2;
    }
    // The loop on show: the fitted one, of the length nearest the run's L.
    const hung = pieceOf(p, 'loop').fitted;
    for (const l of loops) l.group.visible = hung && l.length === nearest(nl);
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

/** The magnetic force station: a current balance, assembled by hand. */
export const currentBalance: BenchModel = {
  frame: balanceFrame,
  rig: balanceRig,
  reads: [],
};

// ---------------------------------------------------------------------------------------------

/** The coil on its saddle (axis height over the base's top); its length for 400 turns. */
const COIL = { radius: 0.03, length: 0.05, y: 0.06 };
const GALVANOMETER = { x: 0.2, y: 0.08, z: -0.09, full: 0.025 };
/** The carriage's centre over the base's top: on the track (12 mm), 4 cm tall, the magnet on it. */
const CARRIAGE_Y = 0.012 + 0.02;

function coilFrame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const { kit, body, y0 } = base(item);
  const { keep, own, mesh } = kit;
  const plastic = own(new THREE.MeshStandardMaterial({ color: '#2b2f36', ...LOOKS.plastic }));
  // The track along x (the item's colour), the coil's saddle on its middle, the galvanometer.
  mesh(keep(new THREE.BoxGeometry(0.58, 0.012, 0.04)), painted).position.set(0, y0 + 0.006, 0);
  const saddle = mesh(keep(new THREE.BoxGeometry(0.04, COIL.y - COIL.radius, 0.08)), plastic);
  saddle.name = 'saddle';
  saddle.position.set(0, y0 + (COIL.y - COIL.radius) / 2, 0);
  meter(kit, GALVANOMETER.x, y0 + GALVANOMETER.y, GALVANOMETER.z);
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

function coilRig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const north = own(new THREE.MeshStandardMaterial({ color: '#c8402f', ...LOOKS.painted }));
  const copper = own(new THREE.MeshStandardMaterial({ color: '#b87333', ...LOOKS.metal }));
  const plastic = own(new THREE.MeshStandardMaterial({ color: '#2b2f36', ...LOOKS.plastic }));
  // The coil: the winding along x between a former's two cheeks (its length by its turns).
  const coil = new THREE.Group();
  coil.name = 'coil';
  coil.position.set(0, BASE + COIL.y, 0);
  kit.group.add(coil);
  const winding = mesh(
    keep(new THREE.CylinderGeometry(COIL.radius, COIL.radius, 1, 28, 1, true).rotateZ(Math.PI / 2)),
    copper,
    coil,
  );
  winding.name = 'winding';
  const cheek = keep(
    new THREE.CylinderGeometry(COIL.radius + 0.008, COIL.radius + 0.008, 0.004, 28).rotateZ(
      Math.PI / 2,
    ),
  );
  const cheekAt = (s: number) => {
    const c = mesh(cheek, plastic, coil);
    c.position.x = (s * COIL.length) / 2;
    return c;
  };
  const cheeks = { left: cheekAt(-1), right: cheekAt(1) };
  // The carriage on the track, its cradle holding the magnet on the coil's axis; the bar magnet,
  // its north half towards +x: it moves +x, so polarity 1 has it lead.
  // Both are the pieces' own models (props/induction.ts), drawn at the run's position.
  const carriage = new THREE.Group();
  carriage.name = 'carriage';
  kit.group.add(carriage);
  drawPieces(
    kit,
    carriagePieces(),
    own(new THREE.MeshStandardMaterial({ color: '#3d6fb0', ...LOOKS.metal })),
    carriage,
  );
  const magnet = new THREE.Group();
  magnet.name = 'magnet';
  kit.group.add(magnet);
  drawPieces(kit, barMagnetPieces(), north, magnet);
  const galvanometer = needle(kit, GALVANOMETER.x, BASE + GALVANOMETER.y, GALVANOMETER.z + 0.027);
  let z = NaN;
  let i = NaN;
  let pole = NaN;
  let turns = NaN;
  const pose = (p: BenchPose) => {
    const { sample, parameters } = p;
    coil.visible = pieceOf(p, 'coil').fitted;
    const riding = pieceOf(p, 'carriage').fitted;
    carriage.visible = riding;
    magnet.visible = riding && pieceOf(p, 'magnet').fitted;
    const nz = Number.isFinite(sample.magnetPosition) ? (sample.magnetPosition ?? 0) : -0.25;
    const ni = Number.isFinite(sample.current) ? (sample.current ?? 0) : 0;
    const np = parameters.polarity === -1 ? -1 : 1;
    const nn = Number.isFinite(parameters.turns) ? (parameters.turns ?? 400) : 400;
    if (nz !== z) {
      z = nz;
      magnet.position.set(z, BASE + COIL.y, 0);
      carriage.position.set(z, BASE + CARRIAGE_Y, 0);
    }
    if (np !== pole) {
      pole = np;
      magnet.rotation.y = np === 1 ? 0 : Math.PI;
    }
    if (nn !== turns) {
      turns = nn;
      // A look only: 200 turns 3.5 cm long, 400 turns 5 cm, 800 turns 7 cm.
      const length = COIL.length * Math.sqrt(turns / 400);
      winding.scale.x = length;
      cheeks.left.position.x = -length / 2;
      cheeks.right.position.x = length / 2;
    }
    if (ni !== i) {
      i = ni;
      galvanometer(0.5 + i / (2 * GALVANOMETER.full)); // zero at the centre
    }
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

/** Electromagnetic induction: a magnet through a coil on a track, a galvanometer. */
export const inductionCoil: BenchModel = {
  frame: coilFrame,
  rig: coilRig,
  reads: ['magnetPosition', 'current'],
  fullScale: { magnetPosition: 0.25, current: 0.025 },
};
