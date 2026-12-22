import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { Assembly, slab, swaps } from '../assembly';
import { LOOKS } from '../looks';
import { FINISHES, type Finish } from '../palette';
import { angleBlockPieces, railMagnetPieces } from '../props/measuring-speed';
import { box, part } from '../props/parts';
import {
  GATE_LAYOUT,
  lightGatePieces,
  type Pieces,
  shift,
  TIMER_LAYOUT,
  timerPieces,
} from '../props/pilot';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// Measuring speed (KNTT Vật lí 10, bài 6): a base board with a stand at its left end; an aluminium
// rail tilted from the stand down to the right at the angle set at the desk, an electromagnet
// holding the steel ball at its top, two photogates astride it at their distances down the rail,
// and the digital timer on the base whose two lamps light while a beam is blocked. The rail, the
// gates and the ball are the rig, posed from the station: the rail at `parameters.angle`, gate B at
// `parameters.gateB`, the ball at the run's `distance`. Assembled by hand (Phase N3, `pose.piece`)
// each part is drawn only once its piece is fitted — the rail lies flat on its base until an angle
// block is under its top end (the block drawn there, as tall as the angle needs), gate A where the
// hand slid it; at a desk (no `piece`) everything is drawn, as before.

/** The rail (m): its length, its channel's width and height; the ball's radius. */
const RAIL = { length: 1.0, width: 0.03, height: 0.012, wall: 0.003 };
const BALL = 0.01;
/** Gate A's distance down the rail (the experiment's own; gate B's is the desk's). */
const GATE_A = 0.3;
/**
 * The light gate's and the timer's item sizes (items.json): their own models (props/pilot.ts) are
 * drawn at `GATE_K` and `TIMER_K` of them — a gate whose beam is at the ball's centre line, a timer
 * that stays on the base board.
 */
const GATE_SIZE = [0.08, 0.14, 0.2] as const;
const GATE_K = 0.5;
const TIMER_SIZE = [0.2, 0.1, 0.15] as const;
const TIMER_K = 0.8;
const BASE = { height: 0.02 };
/** The stand's rod at the rail's top end, up from the base (the item's box is the base alone). */
const STAND = 0.29;
const TIMER = { x: 0.28, z: 0.085 };
/** The rail's 0 mark, in from its top end (m): the ball is held there, every distance counts from it. */
const ZERO = 0.04;
/** The ball's centre from the electromagnet's centre along the rail (the item's `ball` mount, m). */
const MAGNET_TO_BALL = 0.025;
/** The angle block under the rail's top end (m): its footprint. */
const BLOCK = { width: 0.05, depth: 0.06 };
/** The angle blocks that have their own model (items.json): their angle (°) and height (m). */
const BLOCKS = [5, 10, 15] as const;
/** How far an engraving stands out of its block's face (props/measuring-speed.ts). */
const ENGRAVING = 0.0006;

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };
/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;

/** Where the rig stands, in the item's frame (origin at the centre of its box): `bench.top`. */
function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

/** The base board (the entity's mesh) and the stand at its left end. */
function frame(item: ItemDefinition, _painted: THREE.MeshStandardMaterial): BenchFrame {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  const steel = own(new THREE.MeshStandardMaterial({ color: '#b4bcc4', ...LOOKS.metal }));
  const body = keep(slab(w, d, BASE.height, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  // The stand: a rod up from the left end, carrying the rail's top end.
  const left = -RAIL.length / 2;
  mesh(keep(new THREE.CylinderGeometry(0.008, 0.008, STAND, 12)), steel).position.set(
    left - 0.03,
    -h / 2 + BASE.height + STAND / 2,
    0,
  );
  // The stand's foot: a round plate under the rod, and a knob on the rod's top.
  mesh(keep(new THREE.CylinderGeometry(0.04, 0.045, 0.006, 24)), steel).position.set(
    left - 0.03,
    -h / 2 + BASE.height + 0.003,
    0,
  );
  mesh(keep(new THREE.SphereGeometry(0.011, 14, 10)), steel).position.set(
    left - 0.03,
    -h / 2 + BASE.height + STAND + 0.004,
    0,
  );
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

/** A material in a palette finish's colour and look (the props' own). */
function finishOf(kit: Assembly, finish: Finish): THREE.MeshStandardMaterial {
  const spec: { color: string; look: keyof typeof LOOKS } = FINISHES[finish];
  return kit.own(new THREE.MeshStandardMaterial({ color: spec.color, ...LOOKS[spec.look] }));
}

/**
 * A prop's pieces drawn as the rig's: one mesh per finish under `parent`, the body in `body`; each
 * merged geometry kept (freed with the rig).
 */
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

/** The tilted rail with the magnet and both gates, the ball on it, the timer and its two lamps. */
function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const aluminium = own(new THREE.MeshStandardMaterial({ color: '#c6ccd2', ...LOOKS.satin }));
  const steel = own(new THREE.MeshStandardMaterial({ color: '#d6dade', ...LOOKS.metal }));
  const plastic = (color: string) =>
    own(new THREE.MeshStandardMaterial({ color, ...LOOKS.plastic }));
  const off = finishOf(kit, 'led-red');
  const lit = own(new THREE.MeshBasicMaterial({ color: '#ff5a4a' })); // reads at any light
  const wood = own(new THREE.MeshStandardMaterial({ color: '#a8743f', ...LOOKS.painted }));

  // The timer (the digital timer's own model, a little smaller) on the base: the display, the two
  // sockets A and b, a lamp by each lit while its beam is blocked.
  const timer = new THREE.Group();
  timer.name = 'timer';
  timer.position.set(TIMER.x, BASE.height + (TIMER_SIZE[1] * TIMER_K) / 2, TIMER.z);
  timer.scale.setScalar(TIMER_K);
  kit.group.add(timer);
  draw(kit, timerPieces(TIMER_SIZE, false), plastic('#3d4a57'), timer);
  // The angle block under the rail's top end (by hand): a unit box scaled to the rail's height
  // there, with the block's own engraving (its angle and a wedge) laid on its front for 5°, 10°, 15°.
  const block = mesh(keep(new THREE.BoxGeometry(BLOCK.width, 1, BLOCK.depth)), wood);
  block.name = 'block';
  block.visible = false;
  const engraved = BLOCKS.map((angle) => {
    const height = Math.sin((angle * Math.PI) / 180);
    const { trim = [] } = angleBlockPieces([BLOCK.width, height, BLOCK.depth]);
    return kit.mesh(keep(part('trim', false, trim).geometry), finishOf(kit, 'trim'), kit.group);
  });
  engraved.forEach((e, i) => {
    e.name = `block-${BLOCKS[i]}`;
    e.visible = false;
  });

  // The rail turns about its low (right) end; in its frame it runs along −x from there.
  const tilt = new THREE.Group();
  tilt.name = 'rail';
  tilt.position.set(RAIL.length / 2, BASE.height, 0);
  kit.group.add(tilt);
  const L = RAIL.length;
  const channel = [
    new THREE.BoxGeometry(L, RAIL.wall, RAIL.width).translate(-L / 2, RAIL.wall / 2, 0),
    ...[-1, 1].map((s) =>
      new THREE.BoxGeometry(L, RAIL.height, RAIL.wall).translate(
        -L / 2,
        RAIL.height / 2,
        s * (RAIL.width / 2 - RAIL.wall / 2),
      ),
    ),
  ];
  for (const g of channel) mesh(keep(g), aluminium, tilt);
  // The rail's scale on its front wall, from the 0 mark: a pale strip with a tick every 5 cm (the
  // tens longer), and a steel stop across its top end that the electromagnet slides up to.
  const strip = mesh(
    keep(
      box(L - 0.01, RAIL.height - 0.002, 0.0006, -L / 2, RAIL.height / 2, RAIL.width / 2 + 0.0003),
    ),
    finishOf(kit, 'dial-white'),
    tilt,
  );
  strip.castShadow = false;
  const ticks = Array.from({ length: 19 }, (_, k) => {
    const long = k % 2 === 1;
    const x = -L + ZERO + 0.05 * (k + 1);
    const tall = long ? 0.007 : 0.004;
    return box(0.0007, tall, 0.0008, x, RAIL.height - 0.001 - tall / 2, RAIL.width / 2 + 0.0006);
  });
  mesh(keep(part('trim', false, ticks).geometry), finishOf(kit, 'trim'), tilt).castShadow = false;
  mesh(
    keep(box(0.004, RAIL.height + 0.006, RAIL.width + 0.004, -L + 0.002, 0.003, 0)),
    steel,
    tilt,
  );
  // The electromagnet (its own model) at the top end, holding the ball before RUN.
  const magnet = new THREE.Group();
  magnet.name = 'magnet'; // named: the Explain view labels it
  tilt.add(magnet);
  draw(kit, railMagnetPieces([0.03, 0.03, 0.03]), plastic('#b23a32'), magnet);
  // The gates: the light gate's own model astride the rail, its beam across at the ball's centre
  // line (its bridge under the rail), the LED on its front arm lit while its beam is blocked.
  const gatePieces = shift(lightGatePieces(GATE_SIZE, false), 0, GATE_SIZE[1] / 2, 0);
  const gateParts = Object.entries(gatePieces).map(
    ([finish, list]) =>
      [finish, keep(part(finish as Finish | 'body', true, list).geometry)] as const,
  );
  const ledGeometry = keep(new THREE.SphereGeometry(GATE_LAYOUT.ledRadius, 12, 8));
  const gateBody = plastic('#2b2f33');
  const beamUp = (GATE_SIZE[1] - GATE_LAYOUT.beamBelowTop) * GATE_K;
  const gate = (name: string) => {
    const g = new THREE.Group();
    g.name = name;
    tilt.add(g);
    const model = new THREE.Group();
    model.scale.setScalar(GATE_K);
    model.position.y = RAIL.wall + BALL - beamUp;
    g.add(model);
    for (const [finish, geometry] of gateParts)
      mesh(geometry, finish === 'body' ? gateBody : finishOf(kit, finish as Finish), model);
    const led = mesh(ledGeometry, off, model);
    led.name = `${name}-led`;
    swaps(led, lit);
    led.castShadow = false;
    led.position.set(
      0,
      GATE_SIZE[1] - GATE_LAYOUT.ledBelowTop,
      GATE_SIZE[2] / 2 - GATE_LAYOUT.ledIn - 0.0001,
    );
    return { group: g, led };
  };
  const a = gate('gate-a');
  const b = gate('gate-b');
  const gateA = a.group;
  const gateB = b.group;
  const ball = mesh(keep(new THREE.SphereGeometry(BALL, 24, 16)), steel, tilt);
  ball.name = 'ball';
  ball.castShadow = false; // smaller than a shadow-map texel
  // The timer's two lamps, A and b, lit while their beam is blocked.
  const lampGeometry = keep(new THREE.SphereGeometry(TIMER_LAYOUT.lampRadius, 10, 8));
  const lamps = TIMER_LAYOUT.sockets.map((x) => {
    const lamp = mesh(lampGeometry, off, timer);
    swaps(lamp, lit);
    lamp.castShadow = false;
    lamp.position.set(x + TIMER_LAYOUT.lampDx, TIMER_LAYOUT.lampY, TIMER_LAYOUT.face);
    return lamp;
  });
  const leds = [a.led, b.led];

  let angle = NaN;
  let gb = NaN;
  let ga = NaN;
  let s = NaN;
  const blocked = [false, false];
  const pose = (p: BenchPose) => {
    const { parameters, sample } = p;
    // Assembled by hand: each part drawn once its piece is fitted; flat without its block.
    const blockOn = pieceOf(p, 'block').fitted;
    magnet.visible = pieceOf(p, 'magnet').fitted;
    ball.visible = pieceOf(p, 'ball').fitted;
    gateA.visible = pieceOf(p, 'gate-a').fitted;
    gateB.visible = pieceOf(p, 'gate-b').fitted;
    timer.visible = pieceOf(p, 'timer').fitted;
    const a = blockOn ? (parameters.angle ?? 10) : 0;
    if (a !== angle) {
      angle = a;
      const t = (a * Math.PI) / 180;
      tilt.rotation.z = -t;
      // The block from the base up to the rail's underside at its top end.
      const rise = Math.max(RAIL.length * Math.sin(t), 1e-3);
      block.scale.y = rise;
      block.position.set(
        RAIL.length / 2 - RAIL.length * Math.cos(t) + BLOCK.width / 2,
        BASE.height + rise / 2,
        0,
      );
    }
    block.visible = p.piece !== undefined && blockOn;
    // Its engraving, for the three blocks that have one, on the block's front face.
    engraved.forEach((e, i) => {
      e.visible = block.visible && a === BLOCKS[i];
      if (e.visible) e.position.set(block.position.x, block.position.y, ENGRAVING);
    });
    const offA = pieceOf(p, 'gate-a').slide;
    if (offA !== ga) {
      ga = offA;
      gateA.position.x = -L + ZERO + GATE_A + offA;
    }
    const b = parameters.gateB ?? 0.8;
    if (b !== gb) {
      gb = b;
      gateB.position.x = -L + ZERO + b;
    }
    // The magnet slid down from the rail's 0 mark carries the ball with it: the ball's start.
    const held = pieceOf(p, 'magnet').slide;
    const rolled = Number.isFinite(sample.distance) ? (sample.distance ?? 0) : 0;
    const next = held + rolled;
    if (next !== s) {
      s = next;
      magnet.position.set(-L + ZERO - MAGNET_TO_BALL + held, RAIL.wall + BALL, 0);
      ball.position.set(-L + ZERO + Math.min(next, L - ZERO - BALL), RAIL.wall + BALL, 0);
    }
    for (const [i, key] of (['gateABlocked', 'gateBBlocked'] as const).entries()) {
      const on = sample[key] === 1;
      if (on === blocked[i]) continue;
      blocked[i] = on;
      const lamp = lamps[i];
      if (lamp) lamp.material = on ? lit : off;
      const led = leds[i];
      if (led) led.material = on ? lit : off;
    }
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

export const photogateRail: BenchModel = {
  frame,
  rig,
  reads: ['distance', 'gateABlocked', 'gateBBlocked'],
  fullScale: { distance: 0.9 },
};
