import * as THREE from 'three';
import type { Locale } from '@/app/i18n/types';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { fmtQty } from '@/physics/common/tex';
import { plain, sym } from '@/physics/common/symbols';
import { addLine, addMovingArrow, tagBeyond } from '@/physics/view3d/arrow';
import { addMovingLine } from '@/physics/view3d/movingLine';
import { DRUM_RADIUS } from '@/physics/view3d/dynamicsDimensions';
import { WINCH_AXIS_Y, plywood, surface } from '@/physics/view3d/dynamicsProps';
import { makeCrate, makeWinch } from '@/physics/view3d/hoistProps';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { Parts } from '@/physics/view3d/props';
import type { Params } from '@/physics/types';
import { IS } from '../engine';
import { DECK_END, LIFT_MARK, WORK_COLUMN, WORK_NAMES, frictionFoot } from './draw';
import {
  FORCE_ARROW,
  RAMP_CRATE,
  RAMP_LIFT,
  RAMP_WINCH_X,
  drumAxis,
  rampInput,
  rampLayout,
  workColumn,
} from './model';

const WIDTH = 0.6;
/** The mark of the height stands this far behind the middle of the ramp. */
const FRONT = WIDTH / 2 + 0.03;
/** Between two names beside the column of work: a label's height, as a share of the width shown. */
const LABEL_GAP = 0.06;

export interface RampWinchBuild {
  place: Place | null;
  params: Params;
  locale: Locale;
  read: () => Float64Array | null;
}

export function buildRampWinchScene(kit: SceneKit, o: RampWinchBuild): Bio3DScene {
  const q = rampInput(o.params);
  const { foot, deck, tan, crate, outline } = rampLayout(q);
  const xMin = foot - LIFT_MARK - 0.45;
  // The column of work and its names.
  const xMax = WORK_COLUMN.x + 1;
  const middle = (xMin + xMax) / 2;
  if (o.place)
    enterPlace(kit, o.place, {
      ground: Math.max(12, xMax - xMin + 6),
      shadow: { center: [middle, 0.7, 0], radius: Math.max(3, (xMax - xMin) / 2 + 0.5) },
    });
  else {
    const floor = new Parts(kit, kit.scene);
    floor.box(
      kit.solid(kit.color('--border'), { roughness: 0.9 }),
      [xMax - xMin + 1, 0.02, 2.4],
      [middle, -0.01, 0],
    );
    floor.done();
  }

  // The board is cut level at its foot: a plain box would stand in the floor.
  const thick = 0.04 / q.cos;
  const side = new THREE.Shape([
    new THREE.Vector2(foot, 0),
    new THREE.Vector2(0, deck),
    new THREE.Vector2(0, deck - thick),
    new THREE.Vector2(foot + thick / tan, 0),
  ]);
  const wood = plywood(kit, o.place);
  const board = kit.mesh(
    kit.geometry(
      new THREE.ExtrudeGeometry(side, { depth: WIDTH, bevelEnabled: false }).translate(
        0,
        0,
        -WIDTH / 2,
      ),
    ),
    wood,
  );
  board.name = 'ramp-board';
  board.castShadow = board.receiveShadow = true;

  const steel = surface(kit, 'steel');
  const still = new Parts(kit, kit.scene);
  still.box(wood, [DECK_END, 0.04, WIDTH], [DECK_END / 2, deck - 0.02, 0]);
  const post = (x: number, top: number) => {
    for (const z of [-0.26, 0.26]) still.box(steel, [0.05, top, 0.05], [x, top / 2, z]);
    still.box(steel, [0.05, 0.05, 0.52], [x, top - 0.025, 0]);
  };
  for (const x of [0.06, DECK_END - 0.06]) post(x, deck - 0.04);
  for (const share of [1 / 3, 2 / 3]) post(foot * share, deck + foot * share * tan - thick);
  const axis = drumAxis(q, DRUM_RADIUS);
  const mount = axis.y - WINCH_AXIS_Y;
  still.box(steel, [0.2, mount - deck, 0.2], [RAMP_WINCH_X, (mount + deck) / 2, 0]);
  still.done();
  kit.shadow(0.006, DECK_END * 0.7, WIDTH * 0.8, 0.2).position.x = DECK_END / 2;

  const winch = makeWinch(kit, RAMP_WINCH_X, mount, 0.36);
  const drumEnd = [axis.x - DRUM_RADIUS * q.sin, axis.y + DRUM_RADIUS * q.cos] as const;

  const slope = new THREE.Group();
  slope.position.set(foot, 0, 0);
  slope.rotation.z = q.theta;
  kit.scene.add(slope);
  const box = makeCrate(kit, slope, 'ramp-crate', RAMP_CRATE);
  const under = kit.shadow(0.004, RAMP_CRATE * 0.75, RAMP_CRATE * 0.7, 0.35);
  slope.add(under);

  // The height the crate gains: its rear lower edge goes from the floor to this point of the ramp.
  const mark = foot - LIFT_MARK;
  const quiet = kit.color('--place-ink');
  const guide = (points: Vec3[], name: string) => addLine(kit, points, quiet, name);
  guide(
    [
      [mark, 0.005, -FRONT],
      [mark, RAMP_LIFT, -FRONT],
    ],
    'ramp-lift',
  );
  guide(
    [
      [mark - 0.05, RAMP_LIFT, -FRONT],
      [foot + q.L * q.cos, RAMP_LIFT, -FRONT],
    ],
    'ramp-lift-last',
  );
  // The crate's first and last places: h is the height between the same corner of both.
  for (const end of [0, q.L])
    guide(
      outline(end).map(({ x, y }): Vec3 => [x, Math.max(y, 0.005), -FRONT]),
      end > 0 ? 'ramp-crate-last' : 'ramp-crate-first',
    );
  const lift = kit.label(
    `h = ${fmtQty(o.locale, RAMP_LIFT, 'm', 2)}`,
    [mark - 0.04, RAMP_LIFT / 2, -FRONT],
    'value',
  );
  lift.name = 'ramp-lift-label';
  lift.center.x = 1;

  // The work done so far as one column on the floor, as in 2D; the names say how many joules.
  const joules = (value: number) => fmtQty(o.locale, value, 'J', 4);
  const edge = WORK_COLUMN.x + WORK_COLUMN.width / 2;
  const beside = (text: string, name: string) => {
    const label = kit.label(text, [edge + 0.16, 0, 0], 'value');
    label.name = `ramp-work-${name}-label`;
    label.center.x = 0;
    return { label, leader: addMovingLine(kit, 2, quiet, { name: `ramp-work-${name}-leader` }) };
  };
  /** Writes a name at height `y`, a thin line from it to the height `at` of its part of the column. */
  const write = (
    { label, leader }: ReturnType<typeof beside>,
    text: string,
    y: number,
    at: number,
  ) => {
    const run = label.element.lastElementChild;
    if (run && run.textContent !== text) run.textContent = text;
    label.position.y = y;
    leader.set(0, edge, at, 0);
    leader.set(1, edge + 0.15, y, 0);
    leader.commit();
  };
  const pulled = beside(`${plain(sym(o.locale).workPull)} = `, 'pull');
  const bars = (['useful', 'friction'] as const).map((work) => {
    const bar = kit.mesh(
      kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1)),
      kit.solid(kit.color(work === 'friction' ? '--chart-4' : '--chart-1')),
    );
    bar.name = `ramp-work-${work}`;
    return {
      bar,
      tag: beside(WORK_NAMES[work][o.locale], work),
      name: WORK_NAMES[work][o.locale],
    };
  });

  const arrow = (color: string, name: string) =>
    addMovingArrow(kit, {
      radius: 0.012,
      color: kit.color(color),
      name,
      overlay: true,
    });
  const weight = arrow('--chart-3', 'ramp-weight');
  const normal = arrow('--chart-3', 'ramp-normal');
  const weightLabel = kit.label(plain(sym(o.locale).weight), [0, 0, 0], 'value');
  weightLabel.name = 'ramp-weight-label';
  // Beside the tip: under it, it would stand on the caption while the crate is on the floor.
  weightLabel.center.set(-0.4, 1);
  const normalLabel = kit.label('N', [0, 0, 0], 'value');
  normalLabel.name = 'ramp-normal-label';
  const pullArrow = arrow('--chart-3', 'ramp-pull');
  const frictionArrow = arrow('--chart-4', 'ramp-friction');
  const pullLabel = kit.label('F', [0, 0, 0], 'value');
  pullLabel.name = 'ramp-pull-label';
  const frictionLabel = kit.label(plain(sym(o.locale).friction), [0, 0, 0], 'value');
  frictionLabel.name = 'ramp-friction-label';
  const perNewton = FORCE_ARROW / (q.m * q.g);
  const pull = q.F * perNewton;
  const drag = q.friction * perNewton;
  frictionLabel.visible = drag > 0;

  const points: Vec3[] = [];
  for (const x of [xMin, xMax])
    for (const y of [crate(0).y - FORCE_ARROW, 2.1])
      for (const z of [-0.5, 0.5]) points.push([x, y, z]);
  let shown = 0;
  const place = () => {
    const s = o.read()?.[IS.s] ?? 0;
    shown = s;
    const at = crate(s);
    box.position.x = under.position.x = s + RAMP_CRATE / 2;
    const hookX = at.x + (RAMP_CRATE / 2) * q.cos;
    const hookY = at.y + (RAMP_CRATE / 2) * q.sin;
    winch.set(s, hookX, hookY, drumEnd[0], drumEnd[1]);
    const push = (o.read()?.[IS.N] ?? q.m * q.g * q.cos) * perNewton;
    weight.set(at.x, at.y, 0, 0, -FORCE_ARROW, 0);
    weightLabel.position.set(at.x, at.y - FORCE_ARROW, 0);
    normal.set(at.x, at.y, 0, -push * q.sin, push * q.cos, 0);
    tagBeyond(normalLabel, at.x, at.y, 0, -push * q.sin, push * q.cos);
    pullArrow.set(hookX, hookY, 0, pull * q.cos, pull * q.sin, 0);
    tagBeyond(pullLabel, hookX, hookY, 0, pull * q.cos, pull * q.sin);
    const rub = frictionFoot(q, at);
    frictionArrow.set(rub.x, rub.y, 0, -drag * q.cos, -drag * q.sin, 0);
    tagBeyond(frictionLabel, rub.x, rub.y, 0, -drag * q.cos, -drag * q.sin);
    const column = workColumn(q, s, LABEL_GAP * (xMax - xMin));
    for (const [i, { bar, tag, name }] of bars.entries()) {
      const { from, to, joules: value, nameAt } = column.parts[i === 0 ? 0 : 1];
      bar.visible = tag.label.visible = tag.leader.line.visible = to - from > 1e-6;
      bar.scale.set(WORK_COLUMN.width, Math.max(to - from, 1e-6), WORK_COLUMN.width);
      bar.position.set(WORK_COLUMN.x, (from + to) / 2, 0);
      write(tag, `${name} ${joules(value)}`, nameAt, (from + to) / 2);
    }
    pulled.label.visible = pulled.leader.line.visible = s > 0;
    write(pulled, ` = ${joules(column.pull.joules)}`, column.pull.nameAt, column.parts[1].to);
  };
  place();
  return {
    kit,
    bounds: { center: [middle, 1, 0], radius: (xMax - xMin) / 2 + 0.6, points },
    setTime: place,
    tick: place,
    state: () => ({
      travelled: shown,
      length: q.L,
      crateY: crate(shown).y,
      ropeLength: winch.rope.scale.x,
      winchAngle: winch.drum.rotation.z,
      usefulBar: bars[0]?.bar.scale.y ?? 0,
      frictionBar: bars[1]?.bar.scale.y ?? 0,
    }),
  };
}
