import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { Assembly, slab } from '../assembly';
import { LOOKS } from '../looks';
import { FINISHES, type Finish } from '../palette';
import { part } from '../props/parts';
import {
  COIL_LAYOUT,
  coilPieces,
  magnetPieces,
  MOTOR_PULLEY,
  RIG_MAGNET_SCALE,
} from '../props/ac-generator';
import type { Pieces } from '../props/pilot';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// The AC generator (model `physics.ac-generator`, Phase X): a rectangular coil on a vertical axle
// between the poles of two magnets (N red on the left, S blue on the right, the field from N to S
// drawn as faint lines), turned at the run's `angle`; slip rings and brushes take its emf to a
// centre-zero voltmeter whose needle swings with the run's `emf`, and to a bulb that glows
// brightest twice a turn. At 0° the coil's face is square to the field (flux greatest, emf zero).
// Assembled by hand (Phase N4, `pose.piece`): the base, the axle's bearing, the slip rings, the
// meter and the bulb are the apparatus; the rig draws the magnet pair once it is on the yoke and
// the coil once it is on the axle, where the hand slid it along the axle (its centring), each with
// its piece's own model (props/ac-generator.ts: the pair at three times its size, its pole faces
// then 0.12 m tall; the coil's loop 0.1 m square, A = 0.01 m²), the pair turned by the quarter
// turns it was fitted at (N and S swapped, the back bar towards the student when end for end),
// and the motor's belt once the motor stands on the base.

const BASE = 0.03;
/** The height of the coil's centre and of the poles' centre above the base's foot. */
const AXLE_Y = 0.1585;
const POLE_X = 0.084;
const METER_SWING = (50 * Math.PI) / 180;
/** Where the motor stands (the item's mount, from the item's foot). */
const MOTOR_AT = new THREE.Vector3(-0.17, 0.07, -0.1);
/** The fields of the three magnet pairs (T), as their labels read. */
const FIELDS = ['0.05', '0.2', '0.5'] as const;
/** The belt's mean pulley radius and width. */
const BELT = { radius: 0.012, width: 0.006, thickness: 0.0015 } as const;

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };
/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;

function originOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

function frame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(originOf(item));
  const body = keep(slab(w, d, BASE, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  const steel = own(new THREE.MeshStandardMaterial({ color: '#9aa3ad', ...LOOKS.satin }));
  // The axle's bearing post and the stub of axle up to the coil's spindle, the yoke's plinth under
  // the magnet pair, and the two brushes touching the coil's slip rings.
  mesh(keep(new THREE.CylinderGeometry(0.03, 0.035, 0.03, 20)), painted).position.set(
    0,
    BASE + 0.015,
    0,
  );
  const stubTop = AXLE_Y - 0.008 - 0.065;
  mesh(keep(new THREE.CylinderGeometry(0.003, 0.003, stubTop - BASE, 10)), steel).position.set(
    0,
    (BASE + stubTop) / 2,
    0,
  );
  const plinthTop = AXLE_Y - 3 * 0.03;
  mesh(keep(new THREE.BoxGeometry(0.2, plinthTop - BASE, 0.1)), steel).position.set(
    0,
    (BASE + plinthTop) / 2,
    -0.02,
  );
  const ringY = [AXLE_Y - 0.008 + COIL_LAYOUT.ringLow, AXLE_Y - 0.008 + COIL_LAYOUT.ringHigh];
  for (const [i, y] of ringY.entries()) {
    const brush = mesh(keep(new THREE.BoxGeometry(0.034, 0.004, 0.01)), steel);
    brush.position.set(0.028, y, 0);
    if (i === 0) brush.name = 'slip-rings';
  }
  // The voltmeter (centre zero) and the bulb's holder.
  const meter = mesh(
    keep(new THREE.BoxGeometry(0.1, 0.08, 0.02)),
    own(new THREE.MeshStandardMaterial({ color: '#f2efe6', ...LOOKS.satin })),
  );
  meter.name = 'voltmeter';
  meter.position.set(-0.15, BASE + 0.05, 0.11);
  mesh(keep(new THREE.CylinderGeometry(0.014, 0.016, 0.03, 16)), painted).position.set(
    0.17,
    BASE + 0.015,
    0.1,
  );
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

/** A piece's pieces drawn as meshes under `parent`: one per finish (the body in `body`). */
function draw(
  kit: Assembly,
  pieces: Pieces,
  body: THREE.Material,
  parent: THREE.Object3D,
): Map<string, THREE.Mesh> {
  const meshes = new Map<string, THREE.Mesh>();
  for (const [finish, list] of Object.entries(pieces)) {
    if (list.length === 0) continue;
    const spec: { color: string; look: keyof typeof LOOKS } = FINISHES[finish as Finish];
    const material =
      finish === 'body'
        ? body
        : kit.own(new THREE.MeshStandardMaterial({ color: spec.color, ...LOOKS[spec.look] }));
    meshes.set(
      finish,
      kit.mesh(kit.keep(part(finish as Finish | 'body', true, list).geometry), material, parent),
    );
  }
  return meshes;
}

function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(originOf(item));
  const redBody = own(new THREE.MeshStandardMaterial({ color: '#c8382f', ...LOOKS.painted }));
  const copperBody = own(new THREE.MeshStandardMaterial({ color: '#c47a3a', ...LOOKS.metal }));
  // The magnet pair on the yoke (the piece's own model at three times its size, turned by the
  // quarter turns it was fitted at) and the field between its poles: faint lines from N to S.
  const magnets = new THREE.Group();
  magnets.name = 'magnets';
  kit.group.add(magnets);
  // One drawn pair per field (its label differs); the one the settings say is shown.
  const pairs = FIELDS.map((field) => {
    const pair = new THREE.Group();
    pair.scale.setScalar(RIG_MAGNET_SCALE);
    pair.position.y = AXLE_Y;
    magnets.add(pair);
    const meshes = draw(kit, magnetPieces(`${field}T`), redBody, pair);
    const north = meshes.get('body');
    if (north) north.name = 'magnet-north';
    const south = meshes.get('sign-blue');
    if (south) south.name = 'magnet-south';
    return { field: Number(field), pair };
  });
  const line = keep(new THREE.CylinderGeometry(0.0012, 0.0012, POLE_X * 2, 6).rotateZ(Math.PI / 2));
  const faint = own(
    new THREE.MeshBasicMaterial({ color: '#8fb3ff', transparent: true, opacity: 0.45 }),
  );
  for (const [y, z] of [
    [-0.05, -0.04],
    [0, -0.04],
    [0.05, -0.04],
    [-0.05, 0.04],
    [0.05, 0.04],
  ] as const) {
    const l = mesh(line, faint, magnets);
    l.position.set(0, AXLE_Y + y, z);
    l.castShadow = false;
  }
  // The coil on the axle: its own model (the loop in the piece's x–y plane), turned a quarter turn
  // so that at 0° the loop's face is towards the field (±x); the group's origin is the loop's
  // centre, which a slide moves up or down the axle.
  const coil = new THREE.Group();
  coil.name = 'coil';
  coil.position.set(0, AXLE_Y, 0);
  kit.group.add(coil);
  const turned = new THREE.Group();
  turned.rotation.y = Math.PI / 2;
  turned.position.y = -COIL_LAYOUT.loopY;
  coil.add(turned);
  const coilMeshes = draw(kit, coilPieces(), copperBody, turned);
  const rings = coilMeshes.get('brass');
  if (rings) rings.name = 'slip-rings';
  // The belt from the motor's pulley to the coil's, two runs either side (drawn once the motor is
  // on the base): its pulleys' centres are at one height, the motor's shaft at the piece's.
  const belt = new THREE.Group();
  belt.name = 'belt';
  kit.group.add(belt);
  const pulleyY = AXLE_Y - COIL_LAYOUT.loopY + COIL_LAYOUT.pulley;
  const from = new THREE.Vector3(MOTOR_AT.x + MOTOR_PULLEY.x, pulleyY, MOTOR_AT.z);
  const run = new THREE.Vector3(-from.x, 0, -from.z);
  const reach = run.length();
  const along = run.clone().normalize();
  const beltRun = keep(new THREE.BoxGeometry(reach, BELT.width, BELT.thickness));
  const beltMaterial = own(new THREE.MeshStandardMaterial({ color: '#1d1f22', ...LOOKS.rubber }));
  for (const s of [-1, 1]) {
    const strand = mesh(beltRun, beltMaterial, belt);
    strand.position.set(
      from.x + run.x / 2 - s * along.z * BELT.radius,
      pulleyY,
      from.z + run.z / 2 + s * along.x * BELT.radius,
    );
    strand.rotation.y = -Math.atan2(run.z, run.x);
  }
  const needle = mesh(
    keep(new THREE.BoxGeometry(0.002, 0.05, 0.002).translate(0, 0.025, 0)),
    own(new THREE.MeshBasicMaterial({ color: '#1b1b1b' })),
  );
  needle.name = 'needle';
  needle.position.set(-0.15, BASE + 0.02, 0.122);
  const glow = new THREE.MeshStandardMaterial({
    color: '#fff4c2',
    emissive: '#ffd25a',
    emissiveIntensity: 0,
    ...LOOKS.glass,
    opacity: 0.85,
  });
  kit.mine(glow);
  const bulb = mesh(keep(new THREE.SphereGeometry(0.024, 18, 12)), glow);
  bulb.name = 'bulb';
  bulb.position.set(0.17, BASE + 0.052, 0.1);
  bulb.castShadow = false;

  const pose = (p: BenchPose) => {
    const { parameters, sample } = p;
    const m = pieceOf(p, 'magnets');
    magnets.visible = m.fitted;
    magnets.rotation.y = ((m.quarter ?? 0) * Math.PI) / 2; // end for end: N and S swapped
    const field = parameters.field ?? 0.2;
    let shown = pairs[0];
    for (const candidate of pairs)
      if (Math.abs(candidate.field - field) < Math.abs((shown?.field ?? 0) - field))
        shown = candidate;
    for (const { pair } of pairs) pair.visible = pair === shown?.pair;
    const c = pieceOf(p, 'coil');
    coil.visible = c.fitted;
    coil.position.y = AXLE_Y + (c.fitted ? c.slide : 0); // slid along the axle (centred at 0)
    belt.visible = pieceOf(p, 'motor').fitted;
    const deg = Number.isFinite(sample.angle) ? (sample.angle ?? 0) : 0;
    coil.rotation.y = (deg * Math.PI) / 180;
    const emf = Number.isFinite(sample.emf) ? (sample.emf ?? 0) : 0;
    // The meter's range: the coming peak NBAω, from the settings.
    const peak =
      (parameters.turns ?? 1) *
      (parameters.field ?? 1) *
      (parameters.area ?? 0.01) *
      2 *
      Math.PI *
      (parameters.frequency ?? 1);
    const share = peak > 0 ? Math.max(-1, Math.min(1, emf / peak)) : 0;
    needle.rotation.z = -share * METER_SWING;
    glow.emissiveIntensity = 2.5 * share * share; // power ∝ ε²
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

export const acGenerator: BenchModel = {
  frame,
  rig,
  reads: ['angle', 'emf'],
  fullScale: { angle: 90, emf: 0 },
};
