import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { rippleWaves } from '../../../simulation/models/rippleTank';
import { Assembly, at, slab } from '../assembly';
import { LOOKS } from '../looks';
import { FINISHES, type Finish } from '../palette';
import { part } from '../props/parts';
import type { Pieces } from '../props/pilot';
import {
  dipperPieces,
  probePieces,
  rulerPieces,
  strobePieces,
  vibratorPieces,
} from '../props/ripple';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// The ripple tank: a shallow glass-bottomed tank on four legs, a bridge over the water on two
// posts, an arm above it for the stroboscope lamp. The rig: the vibrator's motor on the bridge,
// the two dippers at the set separation, the stroboscope lamp, the ruler on the floor along S1S2,
// the probe at the run's `probe` position, and the water — the two waves' sum from the model's
// own wavenumber, k(r1 − r2) and k(r1 + r2) worked out per texel when f or S1S2 change, one cosine
// per texel a frame while the vibrator runs, seen through the stroboscope (the ripples drift at
// STROBE_HZ, not at f: a 20 Hz wave would only flicker on screen). Assembled by hand (Phase N5,
// `pose.piece`): the vibrator, the dippers, the lamp, the ruler and the probe drawn once fitted
// (the levelling foot is a piece with a mesh of its own). Phase N8d: each of those is drawn from its
// piece's own model (props/ripple.ts: the dipper bar of the S1S2 set), and the waves use the run's
// own depth and tilt (a tank off level has longer waves).

const BASE = 0.02;
const LEG = 0.1;
const TANK = { width: 0.8, depth: 0.48, wall: 0.03, glass: 0.006 };
const WATER = { width: 0.76, depth: 0.44, y: LEG + 0.012 };
const SOURCES_Z = -0.1; // the line S1S2 across the tank, towards its back
const BAR_Y = WATER.y + 0.07;
const LAMP_Y = 0.42;
const TEXELS = { x: 384, z: 224 }; // ~2 mm a texel: 5 a wavelength at 25 Hz
const STROBE_HZ = 0.8;
const CALM = 0.15; // the still water's brightness, of the crests' 1
const BARS = [0.04, 0.06, 0.08] as const; // the dipper bars' S1S2 (m)

/**
 * A prop's pieces drawn as the rig's: one mesh per finish under `parent`, the body in `body`; each
 * merged geometry kept (freed with the rig), each finish's material the palette's (own to the rig).
 */
function draw(
  kit: Assembly,
  pieces: Pieces,
  body: THREE.Material,
  parent: THREE.Object3D,
): THREE.Mesh[] {
  return Object.entries(pieces).map(([finish, list]) => {
    const spec: { color: string; look: keyof typeof LOOKS } | undefined =
      finish === 'body' ? undefined : FINISHES[finish as Finish];
    const material = spec
      ? kit.own(new THREE.MeshStandardMaterial({ color: spec.color, ...LOOKS[spec.look] }))
      : body;
    return kit.mesh(
      kit.keep(part(finish as Finish | 'body', true, list).geometry),
      material,
      parent,
    );
  });
}

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };
/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;

function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

/** The base (the entity's mesh), the tank, its legs, the bridge on its posts, the lamp's arm. */
function frame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const { keep, own, mesh, copies } = kit;
  const steel = own(new THREE.MeshStandardMaterial({ color: '#c9ced3', ...LOOKS.metal }));
  const dark = own(new THREE.MeshStandardMaterial({ color: '#2b2f36', ...LOOKS.plastic }));
  const body = keep(slab(w, d, BASE, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  const y0 = -h / 2 + BASE;
  // Four legs at the tank's corners (one draw).
  const legs = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      at((sx * (TANK.width - 0.04)) / 2, y0 + LEG / 2, (sz * (TANK.depth - 0.04)) / 2),
    ),
  );
  copies(keep(new THREE.CylinderGeometry(0.008, 0.008, LEG, 10)), steel, legs);
  // The tank: its frame in the item's colour (focus shows on it), the glass floor beneath the water.
  const sideX = keep(new THREE.BoxGeometry(TANK.width, TANK.wall, TANK.wall));
  const sideZ = keep(new THREE.BoxGeometry(TANK.wall, TANK.wall, TANK.depth - 2 * TANK.wall));
  const rim = y0 + LEG + TANK.wall / 2;
  for (const s of [-1, 1]) {
    mesh(sideX, painted).position.set(0, rim, (s * (TANK.depth - TANK.wall)) / 2);
    mesh(sideZ, painted).position.set((s * (TANK.width - TANK.wall)) / 2, rim, 0);
  }
  mesh(keep(new THREE.BoxGeometry(WATER.width, TANK.glass, WATER.depth)), dark).position.set(
    0,
    y0 + LEG + TANK.glass / 2,
    0,
  );
  // Two posts carrying the bridge over the water (the vibrator on it: the rig's).
  const post = keep(new THREE.BoxGeometry(0.02, BAR_Y + 0.01, 0.02));
  for (const s of [-1, 1]) {
    mesh(post, dark).position.set(
      (s * (TANK.width + 0.04)) / 2,
      y0 + (BAR_Y + 0.01) / 2,
      SOURCES_Z,
    );
  }
  mesh(keep(new THREE.BoxGeometry(TANK.width + 0.06, 0.012, 0.016)), steel).position.set(
    0,
    y0 + BAR_Y,
    SOURCES_Z,
  );
  // The stroboscope's post and arm from the back (the lamp on it: the rig's).
  const back = -TANK.depth / 2 - 0.02;
  mesh(keep(new THREE.BoxGeometry(0.02, LAMP_Y, 0.02)), dark).position.set(
    TANK.width / 2 - 0.05,
    y0 + LAMP_Y / 2,
    back,
  );
  mesh(keep(new THREE.BoxGeometry(0.012, 0.012, 0.25)), steel).position.set(
    TANK.width / 2 - 0.05,
    y0 + LAMP_Y,
    back + 0.125,
  );
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

/** The water and its waves, the vibrator, the dippers, the lamp, the ruler, the probe. */
function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const y0 = BASE;
  const steel = own(new THREE.MeshStandardMaterial({ color: '#c9ced3', ...LOOKS.metal }));
  const dark = own(new THREE.MeshStandardMaterial({ color: '#2b2f36', ...LOOKS.plastic }));
  const red = own(new THREE.MeshStandardMaterial({ color: '#c8402f', ...LOOKS.plastic }));
  const paper = own(new THREE.MeshStandardMaterial({ color: '#efe9d6', ...LOOKS.matte }));
  // The water: what the stroboscope shows of it, crests bright and troughs dark, at any room light.
  const n = TEXELS.x * TEXELS.z;
  const pixels = new Uint8Array(n * 4);
  const texture = new THREE.DataTexture(pixels, TEXELS.x, TEXELS.z);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  const surface = own(new THREE.MeshBasicMaterial({ map: texture }));
  const water = mesh(
    keep(new THREE.PlaneGeometry(WATER.width, WATER.depth).rotateX(-Math.PI / 2)),
    surface,
  );
  water.name = 'water';
  water.castShadow = false;
  water.position.set(0, y0 + WATER.y, 0);
  // Per texel: cos(k(r1 − r2)/2), the standing amplitude, and k(r1 + r2)/2, the travelling phase.
  const amplitude = new Float32Array(n);
  const phase = new Float32Array(n);
  const paint = (i: number, bright: number) => {
    // Teal water, from the still level to the crests' light.
    pixels[i * 4] = 18 + 150 * bright;
    pixels[i * 4 + 1] = 52 + 180 * bright;
    pixels[i * 4 + 2] = 62 + 182 * bright;
    pixels[i * 4 + 3] = 255;
  };
  const calm = () => {
    for (let i = 0; i < n; i++) paint(i, CALM);
    texture.needsUpdate = true;
  };
  calm();

  // Each fitted piece is drawn from its own model (props/ripple.ts), in its item's frame (front +z).
  const group = (name: string, x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    kit.group.add(g);
    return g;
  };
  // The vibrator on the bridge's rail.
  const motor = group('vibrator', 0, y0 + BAR_Y + 0.006 + 0.025, SOURCES_Z);
  draw(kit, vibratorPieces(), dark, motor);
  // The dipper bars (S1S2 = 4, 6, 8 cm), their tips 2 mm into the water: the one set is drawn.
  const bars = BARS.map((d) => {
    const g = group(
      `dipper-bar-${Math.round(d * 100)}`,
      0,
      y0 + WATER.y - 0.002 + 0.0345,
      SOURCES_Z,
    );
    draw(kit, dipperPieces(d), steel, g);
    return { d, g };
  });
  // Each dipper's tip, where it meets the water (S1 and S2 for the explanation's anchors).
  const tip = keep(new THREE.SphereGeometry(0.0016, 8, 6));
  const dippers = [-1, 1].map((s) => {
    const m = mesh(tip, steel);
    m.name = s < 0 ? 'dipper-1' : 'dipper-2';
    m.position.set(0, y0 + WATER.y - 0.002, SOURCES_Z);
    return m;
  });
  // The stroboscope lamp hung from the arm's end by its back, its lens down (and lit).
  const back = -TANK.depth / 2 - 0.02;
  const lamp = group('stroboscope', TANK.width / 2 - 0.05, y0 + LAMP_Y - 0.056, back + 0.25);
  lamp.rotation.x = Math.PI / 2;
  draw(kit, strobePieces(), dark, lamp);
  // The ruler on the floor along S1S2, just in front of the line, its scale towards the student.
  const ruler = group('ruler', 0, y0 + LEG + TANK.glass + 0.002, SOURCES_Z + 0.02);
  draw(kit, rulerPieces(), paper, ruler);
  const probe = group('probe', 0, y0 + WATER.y - 0.004 + 0.0345, SOURCES_Z);
  draw(kit, probePieces(), red, probe);

  const drawn = { f: NaN, d: NaN, h: NaN, tilt: NaN };
  let k = 0;
  let strobe = 0;
  let still = true;
  let x = NaN;
  const pose = (p: BenchPose, dt: number) => {
    const { status, parameters, sample } = p;
    motor.visible = pieceOf(p, 'vibrator').fitted;
    const hung = motor.visible && pieceOf(p, 'dippers').fitted;
    for (const m of dippers) m.visible = hung;
    lamp.visible = pieceOf(p, 'strobe').fitted;
    ruler.visible = pieceOf(p, 'ruler').fitted;
    probe.visible = pieceOf(p, 'probe').fitted;
    const f = parameters.frequency ?? 20;
    const d = parameters.sourceSeparation ?? 0.06;
    // A run's own inputs carry the depth and the tilt as the tank stood (a tank off level).
    const h = parameters.depth ?? 0.005;
    const tilt = parameters.tilt ?? 0;
    for (const bar of bars) {
      bar.g.visible = hung && Math.abs(bar.d - d) < 0.01;
    }
    if (f !== drawn.f || d !== drawn.d || h !== drawn.h || tilt !== drawn.tilt) {
      drawn.f = f;
      drawn.d = d;
      drawn.h = h;
      drawn.tilt = tilt;
      k = rippleWaves({ frequency: f, sourceSeparation: d, depth: h, tilt, scanTime: 6 }).k;
      for (const [i, m] of dippers.entries()) m.position.x = ((i === 0 ? -1 : 1) * d) / 2;
      for (let j = 0; j < TEXELS.z; j++) {
        // Texel rows run from the tank's front (+z) to its back, as the plane's v.
        const z = WATER.depth / 2 - ((j + 0.5) * WATER.depth) / TEXELS.z - SOURCES_Z;
        for (let i = 0; i < TEXELS.x; i++) {
          const px = -WATER.width / 2 + ((i + 0.5) * WATER.width) / TEXELS.x;
          const r1 = Math.hypot(px + d / 2, z);
          const r2 = Math.hypot(px - d / 2, z);
          amplitude[j * TEXELS.x + i] = Math.cos((k * (r1 - r2)) / 2);
          phase[j * TEXELS.x + i] = (k * (r1 + r2)) / 2;
        }
      }
      still = false; // repainted below, running or still
    }
    if (status === 'running') {
      strobe = (strobe + 2 * Math.PI * STROBE_HZ * dt) % (2 * Math.PI);
      for (let i = 0; i < n; i++) {
        const a = (amplitude[i] ?? 0) * Math.cos((phase[i] ?? 0) - strobe); // −1 … 1
        paint(i, CALM + (1 - CALM) * 0.5 * (a + 1) * Math.abs(amplitude[i] ?? 0));
      }
      texture.needsUpdate = true;
      still = false;
    } else if (!still) {
      calm();
      still = true;
    }
    const next = Number.isFinite(sample.probe) ? (sample.probe ?? 0) : -d / 2;
    if (next !== x) {
      x = next;
      probe.position.x = x;
    }
  };
  return {
    group: kit.group,
    pose,
    dispose: () => {
      texture.dispose();
      kit.dispose();
    },
  };
}

export const rippleTankBench: BenchModel = {
  frame,
  rig,
  reads: ['probe'],
  fullScale: { probe: 0.04 },
};
