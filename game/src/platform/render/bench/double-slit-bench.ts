import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { doubleSlitPattern } from '../../../simulation/models/doubleSlit';
import { Assembly, slab } from '../assembly';
import { LOOKS } from '../looks';
import { FINISHES, type Finish } from '../palette';
import { fringeScreen, laserModule, lightSensor, screenRuler, slitCard } from '../props/doubleSlit';
import { part } from '../props/parts';
import type { Pieces } from '../props/pilot';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// Young's double slit: an optical rail along the bench, a laser at its left end, the double slit
// in a holder 10 cm on, a white screen at the distance D beyond it, a ruler across its face and a
// light sensor on a carriage across it. The rig: the screen at D, the beam in the laser's colour,
// the fringes drawn on the screen from the model's own pattern (at their real spacing, i = λD/a:
// millimetres) while a run exists (the laser on), the sensor at the run's `sensor` position.
// Assembled by hand (Phase N5, `pose.piece`): the laser, the slits, the screen, its ruler and the
// sensor drawn once fitted, each with its piece's own model (props/doubleSlit.ts); the laser slid
// across by its alignment (the beam's offset) and the slit card turned by its own turn (the card's
// tilt), both drawn into the pattern as the model has them (Phase N8d: contrast lost, fringes
// spread, no light with the beam off both slits); a laser fitted backwards (`quarter` 2) is drawn
// turned round. The frame is the rail on its base.

const BASE = 0.02;
const RAIL = { length: 1.8, y: 0.06 };
const LASER_X = -0.85;
const SLIT_X = -0.75;
const BEAM_Y = 0.16;
const SCREEN = { width: 0.24, height: 0.18 };
/** The ruler on the screen: 0.3 m long, 3 cm wide, its middle 4.5 cm above the beam. */
const RULER = { length: 0.3, width: 0.03, above: 0.045, ticks: 61 };
const FRINGES = 41; // drawn bars, the central one in the middle
const RED = 650e-9;
const DEG = Math.PI / 180;
/** The piece models' heights (props/doubleSlit.ts): where each one's own centre is on its box. */
const LASER_AXIS = 0.008; // the barrel's axis above the laser prop's centre
const LASER_FLOOR = 0.03; // the laser prop's floor under its centre
const CARD_CENTRE = 0.0225; // the slit window above the card prop's centre
const CARD_FLOOR = 0.06;
const PANEL_CENTRE = 0.01; // the screen's white panel above its prop's centre
const PANEL_FACE = -0.013; // its face towards the laser, from the prop's centre (m, x)

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };
/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;

function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

/** The base (the entity's mesh) and the rail. */
function frame(item: ItemDefinition, _painted: THREE.MeshStandardMaterial): BenchFrame {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  const aluminium = own(new THREE.MeshStandardMaterial({ color: '#c6ccd2', ...LOOKS.satin }));
  const body = keep(slab(w, d, BASE, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  const y0 = -h / 2 + BASE;
  mesh(keep(new THREE.BoxGeometry(RAIL.length, 0.04, 0.06)), aluminium).position.set(
    0,
    y0 + RAIL.y - 0.02,
    0,
  );
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

/** The laser, the slit holder, the screen with its ruler and fringes, the beam, the sensor. */
function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh, copies } = kit;
  kit.group.position.copy(topOf(item));
  const y0 = BASE;
  const white = own(new THREE.MeshStandardMaterial({ color: '#f4f5f2', ...LOOKS.matte }));
  const dark = own(new THREE.MeshStandardMaterial({ color: '#2b2f36', ...LOOKS.plastic }));
  const clear = own(new THREE.MeshStandardMaterial({ color: '#eef3f3', ...LOOKS.matte }));
  const redCasing = own(new THREE.MeshStandardMaterial({ color: '#7a2b2b', ...LOOKS.plastic }));
  const greenCasing = own(new THREE.MeshStandardMaterial({ color: '#2b5a35', ...LOOKS.plastic }));
  const red = own(new THREE.MeshBasicMaterial({ color: '#ff3b2f' })); // laser light reads in the dark
  const green = own(new THREE.MeshBasicMaterial({ color: '#45ff5a' }));
  // The pieces' own models (props/doubleSlit.ts), a mesh per finish, the finishes' materials shared.
  const finishes = new Map<string, THREE.MeshStandardMaterial>();
  const finishOf = (finish: Finish) => {
    let material = finishes.get(finish);
    if (!material) {
      const spec: { color: string; look: keyof typeof LOOKS } = FINISHES[finish];
      material = own(new THREE.MeshStandardMaterial({ color: spec.color, ...LOOKS[spec.look] }));
      finishes.set(finish, material);
    }
    return material;
  };
  const draw = (
    pieces: Pieces,
    body: THREE.Material,
    parent: THREE.Object3D,
    height: number,
  ): THREE.Mesh | undefined => {
    const holder = new THREE.Group();
    holder.position.y = height;
    parent.add(holder);
    let bodyMesh: THREE.Mesh | undefined;
    for (const [finish, list] of Object.entries(pieces)) {
      const m = mesh(
        keep(part(finish as Finish | 'body', true, list).geometry),
        finish === 'body' ? body : finishOf(finish as Finish),
        holder,
      );
      if (finish === 'body') bodyMesh = m;
    }
    return bodyMesh;
  };
  /** A square riser from the rail's top up to a piece's floor. */
  const riser = (parent: THREE.Object3D, floor: number) => {
    const h = floor - (y0 + RAIL.y);
    mesh(keep(new THREE.BoxGeometry(0.03, h, 0.03)), dark, parent).position.set(
      0,
      y0 + RAIL.y + h / 2,
      0,
    );
  };
  // The laser on its post, slid across the rail by its alignment (turned half way round when the
  // piece is fitted backwards).
  const laser = new THREE.Group();
  laser.name = 'laser';
  laser.position.set(LASER_X, 0, 0);
  kit.group.add(laser);
  const laserY = y0 + BEAM_Y - LASER_AXIS;
  const laserBody = draw(laserModule(), redCasing, laser, laserY);
  riser(laser, laserY - LASER_FLOOR);
  // The slit card on its carriage, the slits at the beam; turned about the vertical by its turn.
  const slits = new THREE.Group();
  slits.name = 'slits';
  slits.position.set(SLIT_X, 0, 0);
  kit.group.add(slits);
  const slitY = y0 + BEAM_Y - CARD_CENTRE;
  draw(slitCard(), dark, slits, slitY);
  riser(slits, slitY - CARD_FLOOR);
  const screen = new THREE.Group();
  screen.name = 'screen';
  kit.group.add(screen);
  draw(fringeScreen(), white, screen, y0 + BEAM_Y - PANEL_CENTRE);
  // The ruler across the screen’s face above the fringes: its clear strip lying flat on its clips,
  // its width towards the laser (the item's mount turns it 90° about the vertical).
  const ruler = new THREE.Group();
  ruler.name = 'ruler';
  ruler.position.set(PANEL_FACE - RULER.width / 2, y0 + BEAM_Y + RULER.above, 0);
  ruler.rotation.y = Math.PI / 2;
  screen.add(ruler);
  draw(screenRuler(), clear, ruler, 0);
  // The fringes: a bar each, on the screen's face towards the laser (−x), scaled to their brightness.
  const bar = keep(new THREE.PlaneGeometry(1, 0.05).rotateY(-Math.PI / 2));
  const fringes = copies(
    bar,
    red,
    Array.from({ length: FRINGES }, () => new THREE.Matrix4()),
    screen,
  );
  fringes.name = 'fringes';
  fringes.castShadow = false;
  const beam = mesh(
    keep(
      new THREE.CylinderGeometry(0.0012, 0.0012, 1, 6).rotateZ(Math.PI / 2).translate(0.5, 0, 0),
    ),
    red,
  );
  beam.name = 'beam';
  beam.castShadow = false;
  beam.position.set(LASER_X + 0.06, y0 + BEAM_Y, 0);
  beam.scale.x = SLIT_X - LASER_X - 0.06;
  // The light sensor on its slide in front of the panel, its window towards the laser.
  const sensor = new THREE.Group();
  sensor.name = 'sensor';
  screen.add(sensor);
  draw(lightSensor([0.05, 0.03, 0.04]), dark, sensor, 0);

  const matrix = new THREE.Matrix4();
  const drawn = { lambda: NaN, a: NaN, D: NaN, offset: NaN, tilt: NaN };
  let y = NaN;
  const pose = (p: BenchPose) => {
    const { status, parameters, sample } = p;
    const aimed = pieceOf(p, 'laser');
    laser.visible = aimed.fitted;
    laser.position.z = aimed.fitted ? aimed.slide : 0;
    // Fitted backwards (a half turn from its right heading): the barrel turns round, its beam
    // would leave away from the slits.
    const backwards = aimed.fitted && aimed.quarter === 2;
    laser.rotation.y = backwards ? Math.PI : 0;
    const card = pieceOf(p, 'slits');
    slits.visible = card.fitted;
    // The card's own turn off square, about the vertical.
    const tilt = card.fitted ? card.turn * DEG : 0;
    slits.rotation.y = tilt;
    screen.visible = pieceOf(p, 'screen').fitted;
    ruler.visible = pieceOf(p, 'ruler').fitted;
    sensor.visible = pieceOf(p, 'sensor').fitted;
    // The laser is on while a run exists (in progress, stopped or completed): the beam and the
    // fringes show; idle and reset, it is off.
    const on =
      laser.visible &&
      !backwards &&
      (status === 'running' || status === 'stopped' || status === 'completed');
    beam.visible = on;
    beam.position.z = laser.position.z;
    fringes.visible = on && slits.visible;
    const lambda = parameters.wavelength ?? RED;
    const a = parameters.slitSeparation ?? 0.3e-3;
    const D = parameters.screenDistance ?? 1;
    // The beam's offset from the middle between the slits is where the laser was slid.
    const offset = laser.position.z;
    if (
      lambda !== drawn.lambda ||
      a !== drawn.a ||
      D !== drawn.D ||
      offset !== drawn.offset ||
      tilt !== drawn.tilt
    ) {
      drawn.lambda = lambda;
      drawn.a = a;
      drawn.D = D;
      drawn.offset = offset;
      drawn.tilt = tilt;
      screen.position.x = SLIT_X + D;
      const light = lambda > 600e-9 ? red : green;
      fringes.material = light;
      beam.material = light;
      if (laserBody) laserBody.material = lambda > 600e-9 ? redCasing : greenCasing;
      // The pattern as the apparatus stands: a card turned off square spreads the fringes, a beam
      // off the middle lights one slit more (less contrast); a beam off both slits: no light.
      let pattern: (z: number) => number = () => 0;
      try {
        pattern = doubleSlitPattern({
          wavelength: lambda,
          slitSeparation: a,
          slitWidth: parameters.slitWidth ?? 0.05e-3,
          screenDistance: D,
          scanSpan: 0.03,
          scanTime: 4,
          beamOffset: offset,
          slitTilt: tilt,
        });
      } catch {
        // the beam misses both slits
      }
      const i = (lambda * D) / (a * Math.cos(tilt));
      const half = (FRINGES - 1) / 2;
      for (let k = 0; k < FRINGES; k++) {
        const z = (k - half) * i;
        const bright = Math.abs(z) < SCREEN.width / 2 ? pattern(z) : 0;
        // Each bar half a fringe wide, its height with its brightness (zero: not drawn).
        matrix.makeScale(1, Math.max(bright, 1e-4), i / 2);
        matrix.setPosition(PANEL_FACE - 0.0005, y0 + BEAM_Y, z);
        fringes.setMatrixAt(k, matrix);
      }
      fringes.instanceMatrix.needsUpdate = true;
      fringes.computeBoundingSphere();
    }
    const next = Number.isFinite(sample.sensor) ? (sample.sensor ?? 0) : -0.015;
    if (next !== y) {
      y = next;
      sensor.position.set(PANEL_FACE - 0.021, y0 + BEAM_Y - 0.05, y);
    }
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

export const doubleSlitBench: BenchModel = {
  frame,
  rig,
  reads: ['sensor'],
  fullScale: { sensor: 0.015 },
};
