import * as THREE from 'three';
import { balanceDirections, FORCE_BOARD } from '../../../gameplay/experiment/benchPiecePoses';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { Assembly, slab } from '../assembly';
import { LOOKS } from '../looks';
import { FINISHES, type Finish } from '../palette';
import {
  BALANCE_BOX,
  BALANCE_DIVISIONS,
  BALANCE_SCALE,
  forceRingPieces,
  ringClampPieces,
  springBalancePieces,
} from '../props/force-composition';
import { part } from '../props/parts';
import type { Pieces } from '../props/pilot';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// Composition of concurrent forces: an upright white board on its foot, a protractor ring printed
// round its centre mark; three spring balances pinned to it, each pulling a light ring on the mark
// by a string. The rig is what the station sets: balance 1 along the board's +x, balance 2 at the
// dialled angle α from it, balance 3 opposite the resultant (its direction worked out from the
// dialled forces, as the student turns it until the ring rests on the mark); each balance's
// indicator stands at its reading; the ring at its offset during the run. Assembled by hand (Phase
// N3, `pose.piece`), the ring, the ring clamp (on the protractor at α, holding balance 2) and each
// balance are drawn only once fitted; at a desk (no `piece`) all of them.

const FOOT = 0.03;
const BOARD = { size: 0.6, thick: 0.018 };
/** The centre mark's height above the base, and how far in front of the board the ring hangs. */
const CENTRE = FOOT + BOARD.size / 2;
const FRONT = BOARD.thick / 2 + 0.012;
/**
 * Along a balance from the ring: where its hook is (the string ends there) and its peg (m); the
 * balance's own model (props/force-composition.ts) lies along +x, its hook at `from`, its centre
 * `BALANCE_BOX[1] / 2` on.
 */
const BALANCE = { from: FORCE_BOARD.balanceFrom, peg: 0.27, range: BALANCE_SCALE.range };
const BALANCE_X = BALANCE.from + BALANCE_BOX[1] / 2;
const DEG = Math.PI / 180;
/** The ring clamp on the protractor ring: its radius (the printed ring's). */
const CLAMP_R = 0.2;

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };

/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;
const BALANCES = ['balance-1', 'balance-2', 'balance-3'] as const;

function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

/** The foot (the entity's mesh), the board and its printed protractor and centre mark. */
function frame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  const white = own(new THREE.MeshStandardMaterial({ color: '#f4f5f2', ...LOOKS.matte }));
  const ink = own(new THREE.MeshStandardMaterial({ color: '#2a3440', ...LOOKS.matte }));
  const body = keep(slab(w, d, FOOT, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  const y0 = -h / 2;
  const board = mesh(keep(new THREE.BoxGeometry(BOARD.size, BOARD.size, BOARD.thick)), white);
  board.position.set(0, y0 + CENTRE, 0);
  // Two struts behind it, in the item's colour (focus shows on them).
  for (const s of [-1, 1]) {
    mesh(keep(new THREE.BoxGeometry(0.03, 0.3, 0.03)), painted).position.set(
      s * 0.2,
      y0 + FOOT + 0.15,
      -BOARD.thick / 2 - 0.015,
    );
  }
  // The protractor: a ring of ink, ticks every 10°, the centre mark.
  const face = BOARD.thick / 2 + 0.0008;
  const ring = mesh(keep(new THREE.RingGeometry(0.2, 0.203, 72)), ink);
  ring.position.set(0, y0 + CENTRE, face);
  ring.castShadow = false;
  const ticks: THREE.BufferGeometry[] = [];
  for (let a = 0; a < 360; a += 10) {
    const long = a % 30 === 0;
    ticks.push(
      new THREE.PlaneGeometry(long ? 0.03 : 0.015, 0.002)
        .translate(0.2 - (long ? 0.015 : 0.0075), 0, 0)
        .rotateZ(a * DEG),
    );
  }
  for (const t of ticks) {
    const m = mesh(keep(t), ink);
    m.position.set(0, y0 + CENTRE, face);
    m.castShadow = false;
  }
  const mark = mesh(keep(new THREE.CircleGeometry(0.004, 16)), ink);
  mark.position.set(0, y0 + CENTRE, face);
  mark.castShadow = false;
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

/**
 * A prop's pieces as a group of one mesh per finish (the body in `body`), under `parent`, each
 * piece first turned/placed by `place`; geometries kept (freed with the rig), none casting.
 */
function drawProp(
  kit: Assembly,
  pieces: Pieces,
  body: THREE.Material,
  parent: THREE.Object3D,
  place: (geometry: THREE.BufferGeometry) => THREE.BufferGeometry = (g) => g,
): THREE.Group {
  const group = new THREE.Group();
  parent.add(group);
  for (const [finish, list] of Object.entries(pieces)) {
    const merged = part(finish as Finish | 'body', false, list.map(place)).geometry;
    const spec: { color: string; look: keyof typeof LOOKS } = FINISHES[finish as Finish];
    const material =
      finish === 'body'
        ? body
        : kit.own(new THREE.MeshStandardMaterial({ color: spec.color, ...LOOKS[spec.look] }));
    kit.mesh(kit.keep(merged), material, group).castShadow = false;
  }
  return group;
}

/** The ring, three balances with their strings and indicators, posed from the station. */
function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const steel = own(new THREE.MeshStandardMaterial({ color: '#c9ced3', ...LOOKS.metal }));
  const barrel = own(new THREE.MeshStandardMaterial({ color: '#d9c25a', ...LOOKS.plastic }));
  const clampBody = own(new THREE.MeshStandardMaterial({ color: '#59636e', ...LOOKS.metal }));
  const red = own(new THREE.MeshStandardMaterial({ color: '#c8402f', ...LOOKS.painted }));
  const thread = own(new THREE.MeshStandardMaterial({ color: '#f2efe6', ...LOOKS.matte }));
  const centre = new THREE.Vector3(0, CENTRE, FRONT);
  // The ring: the piece's own model, turned to face the board's front (its strings are the rig's).
  const ring = drawProp(kit, forceRingPieces(false), steel, kit.group, (g) =>
    g.rotateX(Math.PI / 2),
  );
  ring.name = 'ring';
  // A balance in its own frame: the string from the ring along +x, then the barrel, its peg.
  const strings: THREE.Mesh[] = [];
  const indicators: THREE.Mesh[] = [];
  const divisions: THREE.Group[][] = [];
  const turns = [0, 1, 2].map((i) => {
    const turn = new THREE.Group();
    turn.name = `balance-${i + 1}`;
    turn.position.copy(centre);
    kit.group.add(turn);
    const string = mesh(
      keep(
        new THREE.CylinderGeometry(0.0012, 0.0012, 1, 6).rotateZ(Math.PI / 2).translate(0.5, 0, 0),
      ),
      thread,
      turn,
    );
    string.castShadow = false;
    strings.push(string);
    // The balance lies along +x (its pin eye away from the ring), its scale facing +z. Balance 3
    // is the one of the divisions chosen: the three versions, the one taken shown.
    const alongX = (g: THREE.BufferGeometry) => g.rotateZ(-Math.PI / 2).translate(BALANCE_X, 0, 0);
    const versions = (i === 2 ? Object.values(BALANCE_DIVISIONS) : [BALANCE_DIVISIONS.medium]).map(
      (d) => {
        const model = drawProp(kit, springBalancePieces(d, false), barrel, turn, alongX);
        model.userData.divisions = d;
        return model;
      },
    );
    divisions.push(versions);
    const peg = mesh(
      keep(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 10).rotateX(Math.PI / 2)),
      steel,
      turn,
    );
    peg.position.set(BALANCE.peg, 0, -0.012);
    // The red indicator ring round the barrel, moved along it by the reading.
    const indicator = mesh(
      keep(new THREE.CylinderGeometry(0.0113, 0.0113, 0.003, 18).rotateZ(Math.PI / 2)),
      red,
      turn,
    );
    indicator.name = `indicator-${i + 1}`;
    indicator.castShadow = false;
    indicators.push(indicator);
    return turn;
  });

  // The ring clamp on the protractor ring at α, balance 2's peg on it.
  const clamp = drawProp(kit, ringClampPieces(), clampBody, kit.group);
  clamp.name = 'clamp';

  const drawn = { f1: NaN, f2: NaN, angle: NaN };
  const directions: [number, number, number] = [0, 0, 0];
  let offset = NaN;
  const readings = [NaN, NaN, NaN];
  const pose = (p: BenchPose) => {
    const { parameters, sample } = p;
    // Assembled by hand: each part drawn once its piece is fitted.
    ring.visible = pieceOf(p, 'ring').fitted;
    clamp.visible = pieceOf(p, 'clamp').fitted;
    for (let i = 0; i < turns.length; i++) {
      const turn = turns[i];
      if (turn) turn.visible = pieceOf(p, BALANCES[i] ?? '').fitted;
    }
    const resolution = parameters.balanceResolution ?? BALANCE_DIVISIONS.medium;
    for (const model of divisions[2] ?? []) {
      model.visible = Math.abs((model.userData.divisions as number) - resolution) < 1e-9;
    }
    const f1 = parameters.force1 ?? 3;
    const f2 = parameters.force2 ?? 4;
    const angle = parameters.angle ?? 90;
    if (f1 !== drawn.f1 || f2 !== drawn.f2 || angle !== drawn.angle) {
      drawn.f1 = f1;
      drawn.f2 = f2;
      drawn.angle = angle;
      const a = angle * DEG;
      // The station poses the balances' aim boxes from the same directions (benchPiecePoses).
      balanceDirections(f1, f2, angle, directions);
      // Its back plate on the board's front face, round the protractor ring.
      clamp.position.set(
        centre.x + CLAMP_R * Math.cos(a),
        centre.y + CLAMP_R * Math.sin(a),
        BOARD.thick / 2 + 0.015,
      );
      clamp.rotation.z = a;
      for (let i = 0; i < turns.length; i++) {
        const turn = turns[i];
        if (turn) turn.rotation.z = directions[i] ?? 0;
      }
      readings.fill(NaN); // redraw the indicators at the new forces
      offset = NaN;
    }
    const u = Number.isFinite(sample.offset) ? (sample.offset ?? 0) : 0;
    if (u !== offset) {
      offset = u;
      const towards = directions[2];
      ring.position.set(
        centre.x + u * Math.cos(towards),
        centre.y + u * Math.sin(towards),
        centre.z,
      );
      // Each string from the ring (moved by u) to its balance: its length along the balance.
      for (let i = 0; i < strings.length; i++) {
        const string = strings[i];
        if (!string) continue;
        const along = u * Math.cos(towards - (directions[i] ?? 0));
        string.position.x = along;
        string.scale.x = BALANCE.from - along;
      }
    }
    const r = Math.hypot(f1 + f2 * Math.cos(angle * DEG), f2 * Math.sin(angle * DEG));
    for (let i = 0; i < indicators.length; i++) {
      const indicator = indicators[i];
      const key = i === 0 ? 'reading1' : i === 1 ? 'reading2' : 'reading3';
      const rest = i === 0 ? f1 : i === 1 ? f2 : r; // no run: each balance at its force at rest
      const reading = Number.isFinite(sample[key]) ? (sample[key] ?? 0) : rest;
      if (!indicator || reading === readings[i]) continue;
      readings[i] = reading;
      // 0 N at the scale's top (the pin end), 1 cm a newton towards the hook; pinned at its ends.
      const along = Math.min(Math.max(reading, 0), BALANCE.range);
      indicator.position.x = BALANCE_X + BALANCE_SCALE.zeroY - BALANCE_SCALE.perN * along;
    }
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

export const forceBoard: BenchModel = {
  frame,
  rig,
  reads: ['offset', 'reading1', 'reading2', 'reading3'],
  fullScale: { offset: 0.01, reading1: 10, reading2: 10, reading3: 10 },
};
