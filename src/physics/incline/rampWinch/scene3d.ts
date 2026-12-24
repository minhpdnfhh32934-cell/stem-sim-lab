import * as THREE from 'three';
import type { Locale } from '@/app/i18n/types';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { fmtQty } from '@/physics/common/tex';
import { plain, sym } from '@/physics/common/symbols';
import { addLine, addMovingArrow, tagBeyond } from '@/physics/view3d/arrow';
import { DRUM_RADIUS } from '@/physics/view3d/dynamicsDimensions';
import { WINCH_AXIS_Y, plywood, surface } from '@/physics/view3d/dynamicsProps';
import { makeCrate, makeWinch } from '@/physics/view3d/hoistProps';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { Parts } from '@/physics/view3d/props';
import type { Params } from '@/physics/types';
import { IS } from '../engine';
import { BAR_NAMES, DECK_END, WORK_BARS, frictionFoot } from './draw';
import {
  FORCE_ARROW,
  RAMP_CRATE,
  RAMP_LIFT,
  RAMP_WINCH_X,
  WORK_BAR,
  drumAxis,
  rampInput,
  rampLayout,
  rampWorks,
} from './model';

const WIDTH = 0.6;
/** Annotations hang just in front of the deck and the ramp. */
const FRONT = WIDTH / 2 + 0.03;

export interface RampWinchBuild {
  place: Place | null;
  params: Params;
  locale: Locale;
  read: () => Float64Array | null;
}

export function buildRampWinchScene(kit: SceneKit, o: RampWinchBuild): Bio3DScene {
  const q = rampInput(o.params);
  const { foot, deck, tan, crate } = rampLayout(q);
  const xMin = foot - 0.35;
  const xMax = DECK_END + 0.15;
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

  const first = crate(0);
  const last = crate(q.L);
  const mark = foot - 0.12;
  const quiet = kit.color('--place-ink');
  const guide = (points: Vec3[], name: string) => addLine(kit, points, quiet, name);
  guide(
    [
      [mark, first.y, -FRONT],
      [mark, last.y, -FRONT],
    ],
    'ramp-lift',
  );
  guide(
    [
      [mark - 0.05, first.y, -FRONT],
      [first.x, first.y, -FRONT],
    ],
    'ramp-lift-first',
  );
  guide(
    [
      [mark - 0.05, last.y, -FRONT],
      [last.x, last.y, -FRONT],
    ],
    'ramp-lift-last',
  );
  kit.label(
    fmtQty(o.locale, RAMP_LIFT, 'm', 2),
    [mark, (first.y + last.y) / 2, -FRONT],
    'value',
  ).name = 'ramp-lift-label';

  const barTop = deck - 0.06;
  const perJoule = WORK_BAR / (q.m * q.g * RAMP_LIFT);
  const bars = WORK_BARS.map(({ work, x, name }) => {
    const beside = work === 'friction';
    const bar = kit.mesh(
      kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1)),
      kit.solid(kit.color(beside ? '--chart-4' : '--chart-1')),
    );
    bar.name = `ramp-work-${work}`;
    const label = kit.label(
      name[o.locale],
      [x + (beside ? 0.06 : 0.04), deck - BAR_NAMES[work], FRONT],
      'value',
    );
    label.name = `ramp-work-${work}-label`;
    label.center.set(beside ? 0 : 1, 0.5);
    return { work, x, bar };
  });

  const arrow = (color: string, name: string) =>
    addMovingArrow(kit, {
      radius: 0.012,
      color: kit.color(color),
      name,
      overlay: true,
    });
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
    for (const y of [0, 2.1]) for (const z of [-0.5, 0.5]) points.push([x, y, z]);
  let shown = 0;
  const place = () => {
    const s = o.read()?.[IS.s] ?? 0;
    shown = s;
    const at = crate(s);
    box.position.x = under.position.x = s + RAMP_CRATE / 2;
    const hookX = at.x + (RAMP_CRATE / 2) * q.cos;
    const hookY = at.y + (RAMP_CRATE / 2) * q.sin;
    winch.set(s, hookX, hookY, drumEnd[0], drumEnd[1]);
    pullArrow.set(hookX, hookY, 0, pull * q.cos, pull * q.sin, 0);
    tagBeyond(pullLabel, hookX, hookY, 0, pull * q.cos, pull * q.sin);
    const rub = frictionFoot(q, at);
    frictionArrow.set(rub.x, rub.y, 0, -drag * q.cos, -drag * q.sin, 0);
    tagBeyond(frictionLabel, rub.x, rub.y, 0, -drag * q.cos, -drag * q.sin);
    const done = rampWorks(q, s);
    for (const { work, x, bar } of bars) {
      const height = Math.abs(done[work]) * perJoule;
      bar.visible = height > 1e-6;
      bar.scale.set(0.08, height, 0.02);
      bar.position.set(x, barTop - height / 2, FRONT);
    }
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
