/**
 * The 3D scene of "Cảm ứng điện từ" (three.js, on the 3D scene kit, 1 unit = 1 m). Flux tab: a coil
 * on a turntable between the poles of a magnet, wired to a centre-zero voltmeter; the coil before
 * the change stays as an outline. Generator tab: a school generator, its coil turned by the hand
 * wheel through the same angle, two slip rings and brushes, a voltmeter and a lamp. Angles, Φ, e and
 * B come from `induction3d`; the sizes of the coil and the magnet are the apparatus' own.
 */
import * as THREE from 'three';
import type { Locale } from '@/app/i18n/types';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import {
  AXIS,
  BENCH,
  DIAL,
  GAP,
  MAGNET,
  POLE,
  addFieldArrows,
  addPoles,
  addTurntable,
  addYoke,
  drawPlate,
  rows,
  type FieldArrows,
  type PoleShape,
  type Poles,
} from '../magnetic/apparatus';
import { Built, LEAD, addLead, benchMaterials, meterRange } from '../magnetic/bench';
import { addArrow } from '../view3d/arrow';
import { enterPlace, type Place } from '../view3d/place';
import { addBench } from '../view3d/props';
import {
  G_AXLE,
  G_GAP,
  G_TOP,
  SIDE,
  WIDTH,
  addCoil,
  addFilm,
  addGenerator,
  addPanel,
  turnOfWire,
} from './apparatus';
import type { Coil3D, Induction3D } from './induction3d';

/** Seen from the front, a little from the right, as in "Lực từ"; the eyes over the bench (m). */
export const INDUCTION_VIEW: Vec3 = [0.2, 0.4, 1];
const EYES = { flux: 0.37, generator: 0.27 } as const;
/** The drawn length of n⃗ on the turntable and in the generator (m): it stays between the poles. */
export const NORMAL = { flux: 0.094, generator: 0.0625 } as const;
const PANEL_AT: Vec3 = [0.335, BENCH, -0.05];
const PANEL_TURN = -0.16;

export interface InductionTexts {
  B: string;
  /** Normal and flux texts of the coil now and, in the flux tab, before. */
  now: (m: Induction3D) => { n: string; phi: string };
  before?: { n: string; phi: string };
  /** What the panel shows, over it (one coil), and the names of the three e.m.f.s. */
  e: (m: Induction3D) => string;
  phases: readonly string[];
}

export interface InductionScene extends Bio3DScene {
  state(): Induction3D & { coilNormal: Vec3; needles: number[]; full: number };
}

interface Options {
  model: Induction3D;
  /** What is drawn at another position of the lesson's clock. */
  modelAt?: (at: number) => Induction3D;
  texts: InductionTexts;
  locale: Locale;
  /** The field changes: an electromagnet, whose poles can grow weaker and change over. */
  electro?: boolean;
  place?: Place | null;
}

/** Writes only what has changed: a label is a piece of the page. */
const say = (el: HTMLElement, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};

export function buildInductionScene(kit: SceneKit, o: Options): InductionScene {
  let { model } = o;
  const { texts, modelAt, place = null } = o;
  if (place)
    enterPlace(kit, place, { ground: 12, shadow: { center: [0.13, BENCH, 0], radius: 0.75 } });
  addBench(kit, place?.things.wood ?? null, { width: 1.3, depth: 0.62, height: BENCH, x: 0.13 });
  const m = benchMaterials(kit);
  const full = meterRange(model.peak);
  const show = { kit, m, still: new Built(kit, kit.scene), full, o };
  const view = model.before ? drawFlux(show, model.before) : drawGenerator(show);

  const tag = {
    n: kit.label('', [0, 0, 0], 'strong'),
    phi: kit.label('', view.phiAt, 'plain'),
    e: model.coils.length > 1 ? null : kit.label('', view.eAt, 'strong'),
  };
  // Over the tip on the turntable; beside it in the machine, off the letters of the poles.
  if (model.before) tag.n.center.set(0.5, 1.2);
  else tag.n.center.set(-0.35, 0.5);
  tag.phi.center.set(-0.04, model.before ? 1 : 0.5);
  tag.e?.center.set(0.5, 1);
  const tip = new THREE.Vector3();
  const show3d = () => {
    view.coil.rotation.y = (model.now.angle * Math.PI) / 180;
    view.set(model);
    const t = texts.now(model);
    view.coil.updateWorldMatrix(true, false);
    tag.n.position.copy(view.coil.localToWorld(tip.set(view.normal, view.axis, 0)));
    say(tag.n.element, t.n);
    say(tag.phi.element, t.phi);
    if (tag.e) say(tag.e.element, texts.e(model));
  };
  show3d();

  return {
    kit,
    bounds: view.bounds,
    ...(modelAt
      ? {
          setTime: (at: number) => {
            model = modelAt(at);
            show3d();
          },
        }
      : {}),
    state: () => {
      // The drawn normal, read back from the coil's rotation (not from the model).
      const v = new THREE.Vector3(1, 0, 0).applyQuaternion(view.coil.quaternion);
      return { ...model, coilNormal: [v.x, v.y, v.z], needles: view.needles(), full };
    },
  };
}

interface Drawn {
  /** Turns by the angle of the first coil about its own y. */
  coil: THREE.Group;
  /** Height of the coil's middle in that group, and the drawn length of its normal. */
  axis: number;
  normal: number;
  phiAt: Vec3;
  eAt: Vec3;
  set: (m: Induction3D) => void;
  needles: () => number[];
  bounds: Bio3DScene['bounds'];
}

interface Show {
  kit: SceneKit;
  m: ReturnType<typeof benchMaterials>;
  still: Built;
  full: number;
  o: Options;
}

const normalArrow = (
  kit: SceneKit,
  parent: THREE.Object3D,
  y: number,
  length: number,
  ghost = false,
) =>
  addArrow(
    kit,
    {
      from: [0, y, 0],
      dir: [1, 0, 0],
      length,
      radius: ghost ? 0.0017 : 0.0032,
      color: kit.color(ghost ? '--text-muted' : '--accent'),
      name: ghost ? 'ind-normal-before' : 'ind-normal',
    },
    parent,
  );

/* ───────── The coil on the turntable ───────── */

/** Where Φ₁ and Φ stand side by side: just above the coil, whatever way it is turned. */
const PHI_AT: Vec3 = [0, MAGNET.top + 0.02, 0];

function drawFlux({ kit, m, still, full, o }: Show, before: Coil3D): Drawn {
  const { texts, model } = o;
  addYoke(kit, still);
  const table = addTurntable(kit, still, m, 330);
  table.group.name = 'ind-coil';
  const panel = addPanel(kit, still, m, kit.scene, {
    at: PANEL_AT,
    turn: PANEL_TURN,
    full,
    needles: [{ color: kit.color('--place-paint'), name: '' }],
    sockets: 2,
    locale: o.locale,
  });
  const [near, far] = panel.sockets;
  if (near)
    addLead(still, m.red, table.sockets[0], near, [
      [0.18, BENCH + 3 * LEAD, 0.108],
      [0.285, BENCH + 5 * LEAD, 0.082],
    ]);
  if (far)
    addLead(still, m.dark, table.sockets[1], far, [
      [0.2, BENCH + 3 * LEAD, 0.076],
      [0.31, BENCH + 4.5 * LEAD, 0.066],
    ]);

  // The magnet. One whose field changes is an electromagnet: windings behind thinner pole caps.
  let poles: Poles | null = null;
  let arrows: FieldArrows | null = null;
  let name: ReturnType<SceneKit['label']> | null = null;
  if (model.fieldShare !== 0 || o.electro) {
    const cap = o.electro ? 0.02 : POLE.t;
    if (o.electro) {
      const turns = 7;
      for (const side of [-1, 1]) {
        still.box(
          m.dark,
          [POLE.t - cap, POLE.h - 0.03, POLE.d - 0.03],
          [side * (GAP + (POLE.t + cap) / 2), AXIS, 0],
        );
        // The bare end of the core, inside the painted pole: it shows while there is no field.
        still.box(
          m.metal,
          [cap - 0.002, POLE.h - 0.002, POLE.d - 0.002],
          [side * (GAP + cap / 2), AXIS, 0],
          0.004,
        );
        for (let i = 0; i < turns; i++)
          still.add(
            m.copper,
            turnOfWire(
              POLE.h / 2 - 0.013,
              POLE.d / 2 - 0.013,
              0.0021,
              side * (GAP + cap + ((POLE.t - cap) * (i + 0.5)) / turns),
              0.014,
            ),
            [0, AXIS, 0],
          );
      }
    }
    const end = POLE.d / 2 + 0.0006;
    const ends: PoleShape['letters'] = o.electro
      ? []
      : [
          { at: [0, 0, end], turn: [0, 0, 0], size: 0.042 },
          { at: [0, 0, -end], turn: [0, Math.PI, 0], size: 0.042 },
        ];
    poles = addPoles(kit, kit.scene, 'ind', {
      size: [cap, POLE.h, POLE.d],
      letters: [
        ...ends,
        { at: [cap / 2 + 0.0006, 0.03, 0], turn: [0, Math.PI / 2, 0], size: 0.075 },
        // Seen from behind the pole, over its winding.
        { at: [-cap / 2 - 0.0006, 0.03, 0], turn: [0, -Math.PI / 2, 0], size: 0.05 },
      ],
    });
    arrows = addFieldArrows(kit, kit.scene, {
      at: rows(3, 0.055),
      length: 2 * GAP - 0.02,
      radius: 0.0014,
      name: 'ind-field',
    });
    name = kit.label(texts.B, [-0.108, AXIS + 0.057, -0.055], 'strong');
    name.center.set(0.5, 1.1);
  }
  still.done();

  // The coil on its post, over the pointer of the turntable: n⃗ points where the pointer does.
  const y = AXIS - DIAL.top;
  const b = new Built(kit, table.group);
  drawPlate(b, m);
  b.box(m.porcelain, [DIAL.plate - 0.002, 0.0006, 0.0014], [DIAL.plate / 2, 0.0003, 0]);
  const foot = y - SIDE - 0.006;
  b.rod(m.brass, 0.011, 0.006, [0, 0.003, 0]);
  b.rod(m.brass, 0.0045, foot, [0, foot / 2, 0], [0, 0, 0], 0.0045, 16);
  b.box(m.dark, [2 * WIDTH + 0.006, 0.008, 0.026], [0, foot, 0], 0.0015);
  for (const z of [-0.0075, 0.0075])
    b.wire(
      m.copper,
      0.0011,
      [
        [0, foot, z],
        [0, foot * 0.6, z * 1.1],
        [0, 0.02, z * 1.2],
        [0, -0.001, z * 2],
      ],
      6,
      6,
    );
  b.from([0, y, 0]);
  addCoil(b, m, m.dark);
  b.from();
  b.done();
  normalArrow(kit, table.group, y, NORMAL.flux);
  const film = addFilm(kit, table.group);
  film.at(y);

  // Before the change: the outline of the coil and its normal, standing still.
  const ghost = new THREE.Group();
  ghost.name = 'ind-coil-before';
  ghost.position.y = AXIS;
  ghost.rotation.y = (before.angle * Math.PI) / 180;
  kit.scene.add(ghost);
  kit.mesh(
    kit.geometry(turnOfWire(SIDE, SIDE, 0.0024)),
    kit.glass(kit.color('--place-paint-white'), { opacity: 0.55 }),
    ghost,
  );
  normalArrow(kit, ghost, 0, NORMAL.flux, true);
  if (texts.before) {
    const [x, , z] = before.normal;
    // Under its arrow, short of the tip: at the tip it would cover the letter on the pole.
    const along = 0.72 * NORMAL.flux;
    kit.label(texts.before.n, [x * along, AXIS, z * along], 'muted').center.set(0.5, -0.9);
    kit.label(texts.before.phi, PHI_AT, 'muted').center.set(1.04, 1);
  }

  const points: Vec3[] = [
    [0, PHI_AT[1] + 0.022, 0],
    [0, BENCH, 0.09],
    [0.45, BENCH, 0.02],
    [0.45, BENCH + 0.17, 0.02],
  ];
  for (const z of [-0.075, 0.075])
    points.push([-MAGNET.half, BENCH, z], [-MAGNET.half, MAGNET.top, z]);
  return {
    coil: table.group,
    axis: y,
    normal: NORMAL.flux,
    phiAt: PHI_AT,
    eAt: panel.top,
    set(now) {
      // An electromagnet without a field has no north or south pole.
      const field = now.fieldShare !== 0;
      for (const o of [poles?.north, poles?.south, name]) if (o) o.visible = field;
      poles?.set(now.fieldSign);
      arrows?.set(now.fieldShare);
      film.set(now.fluxShare);
      panel.set(now.readings);
    },
    needles: panel.angles,
    bounds: {
      center: [0.13, BENCH + 0.12, 0],
      radius: 0.36,
      points,
      fitMargin: 1,
      fitEye: BENCH + EYES.flux,
    },
  };
}

/* ───────── The generator ───────── */

function drawGenerator({ kit, m, still, full, o }: Show): Drawn {
  const { texts, model } = o;
  const three = model.coils.length > 1;
  // The three coils and their pointers wear the colours of the three curves.
  const colors = three
    ? ['--chart-1', '--chart-3', '--chart-4'].map((t) => kit.color(t))
    : [kit.color('--place-paint')];
  const machine = addGenerator(kit, still, m, (rotor) => new Built(kit, rotor), {
    coils: model.coils,
    formers: three ? colors : [],
    field: model.fieldShare !== 0,
  });
  machine.rotor.name = 'ind-coil';
  const panel = addPanel(kit, still, m, kit.scene, {
    at: [machine.right + 0.135, BENCH, -0.045],
    turn: PANEL_TURN,
    full,
    needles: colors.map((color, i) => ({ color, name: three ? (texts.phases[i] ?? '') : '' })),
    peak: model.peak,
    sockets: three ? 4 : 2,
    locale: o.locale,
  });
  machine.terminals.forEach((from, i, all) => {
    const to = panel.sockets[i];
    if (!to) return;
    const z = 0.172 - 0.014 * i;
    const x = (from.at[0] + to.at[0]) / 2;
    addLead(still, i === all.length - 1 ? m.dark : m.red, from, to, [
      [x - 0.02, BENCH + 2.5 * LEAD, z],
      [x + 0.03, BENCH + 2.5 * LEAD, z - 0.012],
    ]);
  });
  still.done();
  normalArrow(kit, machine.rotor, 0, NORMAL.generator);
  const film = addFilm(kit, machine.rotor);
  if (model.fieldShare !== 0)
    kit.label(texts.B, [-0.036, G_AXLE + G_GAP * 0.5, 0.04], 'strong').center.set(1.25, 0.5);

  return {
    coil: machine.rotor,
    axis: 0,
    normal: NORMAL.generator,
    phiAt: [0.068, G_TOP - 0.012, 0],
    eAt: panel.top,
    set(now) {
      film.set(now.fluxShare);
      panel.set(now.readings);
    },
    needles: panel.angles,
    bounds: {
      center: [0.12, BENCH + 0.12, 0],
      radius: 0.36,
      points: [
        [machine.left, BENCH, 0.1],
        [0.2, BENCH, 0.15],
        [machine.left, BENCH + 0.2, 0],
        [0, G_TOP + 0.012, -0.05],
        [machine.right + 0.25, BENCH, 0.02],
        [machine.right + 0.25, BENCH + (three ? 0.25 : 0.18), 0],
      ],
      fitMargin: 1,
      fitEye: BENCH + EYES.generator,
    },
  };
}
