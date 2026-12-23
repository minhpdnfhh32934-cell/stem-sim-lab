import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { Assembly, at, slab } from '../assembly';
import { GLASSWARE_LOOK, LOOKS } from '../looks';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// Grade 12 calorimetry. The calorimeter: an insulated can with its lid and stirrer; the rig is its
// thermometer, its liquid up with the run's `temperature`, and the immersion heater with its leads.
// The ice funnels: two funnels of crushed ice on a stand; the rig is a beaker under each, the
// meltwater in it from `meltHeated` and `meltControl` at its real volume, and the heater in the left
// funnel. Assembled by hand (Phase N5-A, `pose.piece`): the thermometer and the heater drawn once
// fitted, each beaker raised onto its balance once that is under it; the other pieces (joulemeter,
// supply, balances, timer, the poured beaker) are drawn as themselves on their mounts.

const BASE = 0.02;
/** A thermometer's stem: its bulb at `bulb` above the base, 0–100 °C over `span` (m). */
const STEM = { bulb: 0.12, span: 0.24, radius: 0.004 };
const WATER_DENSITY = 1000; // kg/m³, for the meltwater's volume
/** An electronic balance's height (its item's box): a beaker on it stands that much higher. */
const BALANCE = 0.03;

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

/** A thermometer's glass stem from `bottom`, at (x, z), in `parent`. */
function stem(kit: Assembly, x: number, z: number, bottom: number, parent: THREE.Object3D) {
  const glass = kit.own(new THREE.MeshStandardMaterial({ color: '#e6f2f6', ...GLASSWARE_LOOK }));
  const tube = kit.mesh(
    kit.keep(new THREE.CylinderGeometry(STEM.radius, STEM.radius, STEM.span + 0.03, 10, 1, true)),
    glass,
    parent,
  );
  tube.name = 'stem';
  tube.position.set(x, bottom + (STEM.span + 0.03) / 2, z);
}

/** The red liquid of a thermometer at (x, z), its bulb at `bottom`; returns its pose by °C. */
function liquid(kit: Assembly, x: number, z: number, bottom: number, parent: THREE.Object3D) {
  const red = kit.own(new THREE.MeshStandardMaterial({ color: '#c8402f', ...LOOKS.satin }));
  const column = kit.mesh(
    kit.keep(
      new THREE.CylinderGeometry(STEM.radius * 0.45, STEM.radius * 0.45, 1, 8).translate(0, 0.5, 0),
    ),
    red,
    parent,
  );
  column.name = 'thermometer';
  column.castShadow = false;
  column.position.set(x, bottom, z);
  return (celsius: number) => {
    column.scale.y = 0.01 + (STEM.span * Math.min(Math.max(celsius, 0), 100)) / 100;
  };
}

/** A group of the rig: hidden while its piece is not fitted. */
function part(kit: Assembly, name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  kit.group.add(g);
  return g;
}

// ---------------------------------------------------------------------------------------------

const CAN = { x: -0.08, radius: 0.07, height: 0.14 };

function calorimeterFrame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const { kit, body, y0 } = base(item);
  const { keep, own, mesh } = kit;
  const steel = own(new THREE.MeshStandardMaterial({ color: '#c9ced3', ...LOOKS.metal }));
  const black = own(new THREE.MeshStandardMaterial({ color: '#23262b', ...LOOKS.rubber }));
  // The insulated can (the item's colour: focus shows on it), its lid and stirrer.
  mesh(
    keep(new THREE.CylinderGeometry(CAN.radius, CAN.radius, CAN.height, 28)),
    painted,
  ).position.set(CAN.x, y0 + CAN.height / 2, 0);
  mesh(
    keep(new THREE.CylinderGeometry(CAN.radius + 0.004, CAN.radius + 0.004, 0.012, 28)),
    black,
  ).position.set(CAN.x, y0 + CAN.height + 0.006, 0);
  mesh(keep(new THREE.CylinderGeometry(0.003, 0.003, 0.08, 8)), steel).position.set(
    CAN.x - 0.035,
    y0 + CAN.height + 0.04,
    0.02,
  );
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

function calorimeterRig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const steel = own(new THREE.MeshStandardMaterial({ color: '#9aa3ab', ...LOOKS.metal }));
  // The thermometer through the lid.
  const thermometer = part(kit, 'thermometer-set');
  stem(kit, CAN.x + 0.03, -0.02, BASE + STEM.bulb, thermometer);
  const set = liquid(kit, CAN.x + 0.03, -0.02, BASE + STEM.bulb, thermometer);
  // The heater's element through the lid, its two leads over to the joulemeter.
  const heater = part(kit, 'heater');
  mesh(keep(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 8)), steel, heater).position.set(
    CAN.x + 0.02,
    BASE + CAN.height - 0.02,
    0.02,
  );
  for (const [s, color] of [
    [-1, '#c8402f'],
    [1, '#23262b'],
  ] as const) {
    const lead = own(new THREE.MeshStandardMaterial({ color, ...LOOKS.rubber }));
    mesh(
      keep(new THREE.CylinderGeometry(0.003, 0.003, 0.22, 8).rotateZ(Math.PI / 2.6)),
      lead,
      heater,
    ).position.set(0.03, BASE + CAN.height + 0.03, 0.012 * s - 0.03);
  }
  let t = NaN;
  const pose = (p: BenchPose) => {
    thermometer.visible = pieceOf(p, 'thermometer').fitted;
    heater.visible = pieceOf(p, 'heater').fitted;
    const next = Number.isFinite(p.sample.temperature) ? (p.sample.temperature ?? 20) : 20;
    if (next === t) return;
    t = next;
    set(t);
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

/** The specific heat station: a calorimeter, its thermometer and heater fitted by hand. */
export const joulemeterCalorimeter: BenchModel = {
  frame: calorimeterFrame,
  rig: calorimeterRig,
  reads: ['temperature'],
  fullScale: { temperature: 100 },
};

// ---------------------------------------------------------------------------------------------

const FUNNEL = { x: 0.13, y: 0.24, radius: 0.08, depth: 0.1 };
const BEAKER = { radius: 0.03, height: 0.09 };

function funnelsFrame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const { kit, body, y0 } = base(item);
  const { keep, own, mesh, copies } = kit;
  const glass = own(new THREE.MeshStandardMaterial({ color: '#e6f2f6', ...GLASSWARE_LOOK }));
  const ice = own(new THREE.MeshStandardMaterial({ color: '#eef6fa', ...LOOKS.satin }));
  const steel = own(new THREE.MeshStandardMaterial({ color: '#b4bcc4', ...LOOKS.metal }));
  // The stand (the item's colour) and its cross-bar.
  mesh(keep(new THREE.BoxGeometry(0.02, FUNNEL.y + 0.12, 0.02)), painted).position.set(
    0,
    y0 + (FUNNEL.y + 0.12) / 2,
    -0.09,
  );
  mesh(keep(new THREE.BoxGeometry(2 * FUNNEL.x + 0.06, 0.015, 0.015)), steel).position.set(
    0,
    y0 + FUNNEL.y + FUNNEL.depth * 0.6,
    -0.09,
  );
  const cubes: THREE.Matrix4[] = [];
  for (const s of [-1, 1]) {
    const x = s * FUNNEL.x;
    const cone = mesh(
      keep(new THREE.CylinderGeometry(FUNNEL.radius, 0.008, FUNNEL.depth, 20, 1, true)),
      glass,
    );
    cone.name = s < 0 ? 'funnel-heated' : 'funnel-control';
    cone.position.set(x, y0 + FUNNEL.y + FUNNEL.depth / 2, 0);
    const spout = mesh(keep(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 8, 1, true)), glass);
    spout.name = 'spout';
    spout.position.set(x, y0 + FUNNEL.y - 0.035, 0);
    // Crushed ice heaped in the funnel: a fixed scatter of small cubes.
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const r = (0.012 + (i % 4) * 0.012) * (i < 7 ? 0.7 : 1);
      cubes.push(
        at(
          x + r * Math.cos(a),
          y0 + FUNNEL.y + 0.03 + (i % 5) * 0.013,
          r * Math.sin(a),
          a,
          a * 0.7,
          0,
        ),
      );
    }
  }
  copies(keep(new THREE.BoxGeometry(0.018, 0.018, 0.018)), ice, cubes).castShadow = false;
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

function funnelsRig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const glass = own(new THREE.MeshStandardMaterial({ color: '#e6f2f6', ...GLASSWARE_LOOK }));
  const steel = own(new THREE.MeshStandardMaterial({ color: '#b4bcc4', ...LOOKS.metal }));
  const water = own(
    new THREE.MeshStandardMaterial({ color: '#7fb8d8', ...LOOKS.glass, opacity: 0.6 }),
  );
  const area = Math.PI * (BEAKER.radius - 0.002) ** 2;
  /** A beaker and its meltwater, on the base (or on its balance: the group raised). */
  const beaker = (s: number) => {
    const g = new THREE.Group();
    g.position.set(s * FUNNEL.x, BASE, 0);
    kit.group.add(g);
    const b = mesh(
      keep(new THREE.CylinderGeometry(BEAKER.radius, BEAKER.radius, BEAKER.height, 20, 1, true)),
      glass,
      g,
    );
    b.name = s < 0 ? 'beaker-heated' : 'beaker-control';
    b.position.y = BEAKER.height / 2;
    const c = mesh(
      keep(
        new THREE.CylinderGeometry(BEAKER.radius - 0.002, BEAKER.radius - 0.002, 1, 16).translate(
          0,
          0.5,
          0,
        ),
      ),
      water,
      g,
    );
    c.name = s < 0 ? 'melt-heated' : 'melt-control';
    c.castShadow = false;
    c.position.y = 0.002;
    return { g, c };
  };
  const heated = beaker(-1);
  const control = beaker(1);
  // The heater: an element down into the left funnel's ice.
  const heater = mesh(keep(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 8)), steel);
  heater.name = 'heater';
  heater.position.set(-FUNNEL.x, BASE + FUNNEL.y + 0.07, 0);
  let mHeated = NaN;
  let mControl = NaN;
  const height = (kg: number) =>
    Math.min(Math.max(kg / WATER_DENSITY / area, 0.0005), BEAKER.height - 0.004);
  const pose = (p: BenchPose) => {
    heater.visible = pieceOf(p, 'heater').fitted;
    heated.g.position.y = BASE + (pieceOf(p, 'balance-heated').fitted ? BALANCE : 0);
    control.g.position.y = BASE + (pieceOf(p, 'balance-control').fitted ? BALANCE : 0);
    const { sample } = p;
    const h = Number.isFinite(sample.meltHeated) ? (sample.meltHeated ?? 0) : 0;
    const c = Number.isFinite(sample.meltControl) ? (sample.meltControl ?? 0) : 0;
    if (h !== mHeated) {
      mHeated = h;
      heated.c.scale.y = height(h);
    }
    if (c !== mControl) {
      mControl = c;
      control.c.scale.y = height(c);
    }
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

/** The latent heat station: two funnels of ice, one heated, one the control. */
export const iceFunnels: BenchModel = {
  frame: funnelsFrame,
  rig: funnelsRig,
  reads: ['meltHeated', 'meltControl'],
  fullScale: { meltHeated: 0.1, meltControl: 0.1 },
};
