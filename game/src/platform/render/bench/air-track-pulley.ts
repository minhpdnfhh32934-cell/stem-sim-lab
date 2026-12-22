import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { Assembly, at, swaps } from '../assembly';
import { LOOKS } from '../looks';
import { FINISHES, type Finish } from '../palette';
import { part } from '../props/parts';
import {
  GATE_LAYOUT,
  gliderDisc,
  gliderPieces,
  hangerPieces,
  lightGatePieces,
  type Pieces,
  PULLEY_LAYOUT,
  pulleyPieces,
  riderDisc,
  shift,
  TIMER_LAYOUT,
  timerPieces,
} from '../props/pilot';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// Uniform motion and Newton's second law: a level air track, the launcher at its near (−x) end, a
// pulley clamped on the bench's end past its far end — its wheel out past the end, so the hanging
// mass drops beside the bench — the glider with its 0.1 m card and its slotted masses, two light
// gates astride the track, the string from the glider's hook over the pulley's groove down to the
// hanger, the digital timer with a lamp per gate on the base, a ruler on the beam's front and a
// level's bubble on its back. The glider, the gates, the masses, the string, the pulley, the hanger
// and the timer are the rig, drawn with their pieces' own models (props/pilot.ts) and posed from
// the station: gate B at `parameters.gateB`, the masses at `gliderMass` and `hangingMass`, the
// glider (and the hanger, and the wheel's turn) by the run's `distance`, each gate's LED and timer
// lamp lit while its beam is blocked (`gateABlocked`, `gateBBlocked`). Assembled by hand (Phase N2,
// `pose.piece`), each is drawn only once its piece is fitted — gate A where the hand slid it, the
// bubble as far off as the levelling foot's turn, the pulley's head turned back over the bench
// when it sits a half turn round (Phase N8b: the hanger then rests on the bench under the wheel);
// at a desk (no `piece`) everything is drawn, as before.

/** The track's top surface above the base (m), its ends (x) and its width. */
const TRACK = { top: 0.09, from: -0.66, to: 0.92, width: 0.07 };
/** The card's centre at the start (x). */
const START = -0.45;
/** Gate A's distance along the track from the card's start (the experiment's own). */
const GATE_A = 0.2;
/** The light gate's and the timer's item sizes (items.json): their models are drawn at them. */
const GATE_SIZE = [0.08, 0.14, 0.2] as const;
const TIMER_SIZE = [0.2, 0.1, 0.15] as const;
/** The glider's deck 2 mm above the track (its model's y 0), its hook (x), its masses (z). */
const GLIDE_Y = TRACK.top + 0.002;
const HOOK_X = 0.093;
const MASS_Z = 0.053;
/** The string's height above the base: the glider's hook, the bottom of the pulley's groove. */
const STRING_Y = GLIDE_Y + 0.017;
/**
 * The pulley's post, 1 cm in from the bench's end (the bench is 2 m long, its end at x 1), and its
 * clamp's jaws open to the bench top's thickness.
 */
const PULLEY_POST = 0.99;
/** How far its head carries the wheel out from the post: turned back, it clears the track's end. */
const PULLEY_OFFSET = 0.04;
const BENCH_TOP = 0.03;
/** How far the hanger's hook hangs below the pulley's axle at the start (m). */
const HANG = 0.12;
/**
 * The mass hanger's model about its hook's top: its hook's top above its centre, its base's top,
 * its height (the base's underside); a rider's thickness and the pitch they stack at.
 */
const HANGER = { top: 0.0284, base: -0.0544, height: 0.0584, rider: 0.0075, pitch: 0.0077 };
/**
 * The timer on the bench in front (its `timer` mount, items.json): past gate B's farthest mark
 * (x_B 0.7 m: its arms reach x 0.29) and clear of the glider's skirts (Phase N8c: at x −0.1 it stood
 * in gate B's front arm for x_B under 0.49 m and in gate A's at its mark).
 */
const TIMER = { x: 0.45, z: 0.13 };
/** The level's vial on the beam's far face (x, y, z), its length, how far its bubble runs. */
const VIAL = { x: 0.25, y: 0.05, z: -0.034, length: 0.06, travel: 0.024 };
/** The levelling foot's turn (°) at which the bubble rests against the vial's end. */
const BUBBLE_FULL_TURN = 360;
/** A hanger fitted by hand is itself one 5 g of the hanging mass (`mass-hanger`). */
const RIDER_KG = 0.005;

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };

/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;

/** Where the rig stands, in the item's frame (origin at the centre of its box): `bench.top`. */
function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

/** The track on its feet, the launcher, the ruler and the level's vial. */
function frame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const h = item.visual.size[1];
  const kit = new Assembly();
  const { keep, own, mesh, copies } = kit;
  const base = -h / 2;
  const aluminium = own(new THREE.MeshStandardMaterial({ color: '#c6ccd2', ...LOOKS.satin }));
  const dark = own(new THREE.MeshStandardMaterial({ color: '#2b2f36', ...LOOKS.plastic }));
  const ruler = own(new THREE.MeshStandardMaterial({ color: '#efe9d2', ...LOOKS.matte }));
  const glass = own(new THREE.MeshStandardMaterial({ color: '#d8efe0', ...LOOKS.satin }));
  // The body (the entity's mesh: focus shows on it): the track's beam, under its top.
  const length = TRACK.to - TRACK.from;
  const middle = (TRACK.to + TRACK.from) / 2;
  const beam = TRACK.width * 0.8;
  const body = keep(new THREE.BoxGeometry(length, 0.05, beam));
  body.translate(middle, base + TRACK.top - 0.03, 0);
  // The track's top: a polished aluminium face the glider floats on.
  mesh(keep(new THREE.BoxGeometry(length, 0.006, TRACK.width)), aluminium).position.set(
    middle,
    base + TRACK.top - 0.003,
    0,
  );
  // Two feet on the bench (the near one's levelling screw, a piece, is turned beside it).
  copies(
    keep(new THREE.BoxGeometry(0.06, TRACK.top - 0.055, 0.14)),
    dark,
    [TRACK.from + 0.12, TRACK.to - 0.12].map((x) => at(x, base + (TRACK.top - 0.055) / 2, 0)),
  );
  // The launcher at the near end: a block with an elastic band across its face.
  mesh(keep(new THREE.BoxGeometry(0.05, 0.07, 0.12)), painted).position.set(
    TRACK.from - 0.02,
    base + TRACK.top + 0.02,
    0,
  );
  // The ruler on the beam's front face, below the glider's skirts.
  const strip = mesh(keep(new THREE.BoxGeometry(length - 0.1, 0.02, 0.002)), ruler);
  strip.position.set(middle, base + 0.05, beam / 2 + 0.001);
  strip.castShadow = false;
  // The level's vial on the beam's far face, below the skirts (its bubble is the rig's).
  const vial = mesh(keep(new THREE.BoxGeometry(VIAL.length, 0.012, 0.012)), glass);
  vial.position.set(VIAL.x, base + VIAL.y, VIAL.z);
  vial.castShadow = false;
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

/** A material in a palette finish's colour and look (the props' own), shared by the rigs alike. */
function finishOf(kit: Assembly, finish: Finish): THREE.MeshStandardMaterial {
  const spec: { color: string; look: keyof typeof LOOKS } = FINISHES[finish];
  return kit.own(new THREE.MeshStandardMaterial({ color: spec.color, ...LOOKS[spec.look] }));
}

/**
 * A prop's pieces drawn as the rig's: one mesh per finish under `parent`, the body in `body`;
 * each merged geometry kept (freed with the rig). Returns the meshes.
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

/**
 * The glider and its masses, both gates, the pulley on its clamp, the string, the hanger, the
 * timer and its lamps, the level's bubble — each the piece's own model (props/pilot.ts).
 */
function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const metal = (color: string) => own(new THREE.MeshStandardMaterial({ color, ...LOOKS.metal }));
  const plastic = (color: string) =>
    own(new THREE.MeshStandardMaterial({ color, ...LOOKS.plastic }));
  const brass = metal('#b8923f');
  const steel = metal('#c9ced4');
  const thread = own(new THREE.MeshStandardMaterial({ color: '#f2efe6', ...LOOKS.matte }));
  const off = finishOf(kit, 'led-red');
  const lit = own(new THREE.MeshBasicMaterial({ color: '#ff5a4a' })); // reads at any light
  const air = own(new THREE.MeshBasicMaterial({ color: '#f4f8ff' }));

  // The glider: its sleeve astride the track, the card in its clips, the hook at +x; the slotted
  // 0.1 kg masses on its pegs, a pair (one each side) for each 0.1 kg over its own 0.2 kg.
  const glider = new THREE.Group();
  glider.name = 'glider';
  kit.group.add(glider);
  for (const m of draw(kit, gliderPieces(), metal('#3d6fb0'), glider)) m.position.y = GLIDE_Y;
  const disc = keep(part('body', true, gliderDisc()).geometry);
  const slots = [0, 1].flatMap((k) =>
    [-1, 1].map((side) => {
      const slot = mesh(disc, brass, glider);
      slot.position.set(-0.05 + 0.1 * k, GLIDE_Y, side * MASS_Z);
      slot.name = `glider-mass-${k}`;
      return slot;
    }),
  );

  // The gates: the light gate's own model standing astride the track (its bridge under the beam),
  // its LED on the front arm lit while its beam is blocked.
  const gatePieces = shift(lightGatePieces(GATE_SIZE, false), 0, GATE_SIZE[1] / 2, 0);
  const gateParts = Object.entries(gatePieces).map(
    ([finish, list]) =>
      [finish, keep(part(finish as Finish | 'body', true, list).geometry)] as const,
  );
  const ledGeometry = keep(new THREE.SphereGeometry(GATE_LAYOUT.ledRadius, 12, 8));
  const gateBody = plastic('#2b2f33');
  const gate = (name: string) => {
    const g = new THREE.Group();
    g.name = name;
    kit.group.add(g);
    for (const [finish, geometry] of gateParts)
      mesh(geometry, finish === 'body' ? gateBody : finishOf(kit, finish as Finish), g);
    const led = mesh(ledGeometry, off, g);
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
  gateA.position.x = START + GATE_A;

  // The pulley: its G clamp on the bench's end, the post, and the head with the wheel on its axle
  // out past the end (turned back over the bench when the piece sits a half turn round); the
  // wheel turns as the string runs over it, the string in its groove.
  const axle = STRING_Y - PULLEY_LAYOUT.groove;
  const pulleyMount = new THREE.Group();
  pulleyMount.name = 'pulley-mount';
  pulleyMount.position.x = PULLEY_POST;
  kit.group.add(pulleyMount);
  const pulleyParts = pulleyPieces(BENCH_TOP, axle, PULLEY_OFFSET);
  draw(kit, pulleyParts.clamp, steel, pulleyMount);
  const head = new THREE.Group();
  head.name = 'pulley-head';
  pulleyMount.add(head);
  draw(kit, pulleyParts.arm, steel, head);
  const wheel = new THREE.Group();
  wheel.name = 'pulley';
  wheel.position.set(PULLEY_OFFSET, axle, 0);
  head.add(wheel);
  draw(kit, pulleyParts.wheel, steel, wheel);

  // The string: along the track from the glider's hook to the wheel's top, then down to the hanger.
  const along = mesh(
    keep(new THREE.CylinderGeometry(0.0008, 0.0008, 1, 6).rotateZ(Math.PI / 2)),
    thread,
  );
  along.name = 'string-along';
  along.castShadow = false;
  const down = mesh(
    keep(new THREE.CylinderGeometry(0.0008, 0.0008, 1, 6).translate(0, -0.5, 0)),
    thread,
  );
  down.name = 'string-down';
  down.castShadow = false;
  // The hanger (the mass hanger's model, its origin at its hook's top), a 5 g slotted rider on its
  // base for every 5 g hung on it.
  const hanger = new THREE.Group();
  hanger.name = 'hanger';
  kit.group.add(hanger);
  draw(kit, shift(hangerPieces(), 0, -HANGER.top, 0), steel, hanger);
  const rider = keep(part('body', true, riderDisc()).geometry);
  const discs = [0, 1, 2, 3].map((k) => {
    const d = mesh(rider, brass, hanger);
    d.position.y = HANGER.base + HANGER.rider / 2 + HANGER.pitch * k;
    d.name = `hanging-mass-${k}`;
    return d;
  });

  // The timer (the digital timer's model) on the bench in front, a lamp by each gate's socket, lit
  // while that gate's beam is blocked.
  const timer = new THREE.Group();
  timer.name = 'timer';
  timer.position.set(TIMER.x, TIMER_SIZE[1] / 2, TIMER.z);
  kit.group.add(timer);
  draw(kit, timerPieces(TIMER_SIZE, false), plastic('#3d4a57'), timer);
  const lampGeometry = keep(new THREE.SphereGeometry(TIMER_LAYOUT.lampRadius, 10, 8));
  const lamps = TIMER_LAYOUT.sockets.map((x) => {
    const lamp = mesh(lampGeometry, off, timer);
    swaps(lamp, lit);
    lamp.castShadow = false;
    lamp.position.set(x + TIMER_LAYOUT.lampDx, TIMER_LAYOUT.lampY, TIMER_LAYOUT.face);
    return lamp;
  });
  const leds = [a.led, b.led];

  // The level's bubble in its vial: centred when the track is level.
  const bubble = mesh(keep(new THREE.SphereGeometry(0.004, 10, 8)), air);
  bubble.name = 'bubble';
  bubble.castShadow = false;
  bubble.position.set(VIAL.x, VIAL.y + 0.0045, VIAL.z);

  let gb = NaN;
  let ga = NaN;
  let glide = NaN;
  let hung = NaN;
  let carried = NaN;
  let level = NaN;
  let back = false; // the pulley turned back over the bench
  let rest = -1; // the discs a hanger fitted by hand does not count: itself
  const blocked = [false, false];
  const pose = (p: BenchPose) => {
    const { parameters, sample } = p;
    // Assembled by hand: each part drawn once its piece is fitted.
    const gliderOn = pieceOf(p, 'glider').fitted;
    const stringOn = pieceOf(p, 'string').fitted;
    glider.visible = gliderOn;
    gateA.visible = pieceOf(p, 'gate-a').fitted;
    gateB.visible = pieceOf(p, 'gate-b').fitted;
    const pulley = pieceOf(p, 'pulley');
    pulleyMount.visible = pulley.fitted;
    timer.visible = pieceOf(p, 'timer').fitted;
    // Fitted a half turn round (Phase N8b): its wheel back over the bench.
    const turned = pulley.fitted && pulley.quarter === 2;
    if (turned !== back) {
      back = turned;
      head.rotation.y = turned ? Math.PI : 0;
      glide = NaN; // the string and the hanger again
    }
    const slid = pieceOf(p, 'gate-a').slide;
    if (slid !== ga) {
      ga = slid;
      gateA.position.x = START + GATE_A + slid;
    }
    const foot = pieceOf(p, 'foot');
    const tilt = foot.fitted ? foot.turn / BUBBLE_FULL_TURN : 1;
    if (tilt !== level) {
      level = tilt;
      bubble.position.x = VIAL.x + Math.max(-1, Math.min(1, tilt)) * VIAL.travel;
    }
    const xB = parameters.gateB ?? 0.6;
    if (xB !== gb) {
      gb = xB;
      gateB.position.x = START + xB;
    }
    const M = parameters.gliderMass ?? 0.2;
    if (M !== carried) {
      carried = M;
      const pairs = Math.round((M - 0.2) / 0.1);
      slots.forEach((slot, i) => (slot.visible = Math.floor(i / 2) < pairs));
    }
    const m = parameters.hangingMass ?? 0;
    const own = p.piece ? 1 : 0;
    if (m !== hung || own !== rest) {
      hung = m;
      rest = own;
      const count = Math.round(m / RIDER_KG);
      discs.forEach((disc, i) => (disc.visible = i < count - own));
      glide = NaN; // re-pose what hangs on it
    }
    // With nothing hanging, the string lies slack on the glider: no string down, no hanger.
    along.visible = stringOn && gliderOn && (hung > 0 || p.piece !== undefined);
    down.visible = stringOn && hung > 0;
    hanger.visible = hung > 0 && (p.piece === undefined || pieceOf(p, 'hanger').fitted);
    const s = Number.isFinite(sample.distance) ? (sample.distance ?? 0) : 0;
    if (s !== glide) {
      glide = s;
      const x = START + s;
      glider.position.x = x;
      const hook = x + HOOK_X;
      // The wheel's top, and the side the string leaves it by: past the bench's end — or, turned
      // back over the bench, its far side, the hanger then resting on the bench top under it.
      const centre = PULLEY_POST + (back ? -1 : 1) * PULLEY_OFFSET;
      const drop = centre + PULLEY_LAYOUT.groove;
      along.scale.x = Math.max(0.001, centre - hook);
      along.position.set((hook + centre) / 2, STRING_Y, 0);
      const fall = back ? axle - HANGER.height : HANG + s;
      down.position.set(drop, axle, 0);
      down.scale.y = Math.max(0.001, fall);
      hanger.position.set(drop, axle - fall, 0);
      wheel.rotation.z = back ? 0 : -s / PULLEY_LAYOUT.groove;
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

export const airTrackPulley: BenchModel = {
  frame,
  rig,
  reads: ['distance', 'gateABlocked', 'gateBBlocked'],
  fullScale: { distance: 0.8 },
};
