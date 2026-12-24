/**
 * The hanging lamp in a real workshop (#477; three.js on the 3D scene kit, 1 unit = 1 m): a lamp on
 * one or two cables under a steel beam. The knot stays at x = 0 and the hooks slide. Nothing moves in
 * a run; every change of a value builds the picture again.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import type { Locale } from '@/app/i18n/types';
import { plain, sym } from '@/physics/common/symbols';
import { fmtQty } from '@/physics/common/tex';
import { addLine } from '@/physics/view3d/arrow';
import { addForceArrows } from '@/physics/view3d/forceArrows';
import { GANTRY, addGantry } from '@/physics/view3d/gantry';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { Parts } from '@/physics/view3d/props';
import {
  HANG,
  LONGEST_ARROW,
  forceScale,
  hangingLayout,
  indeterminate,
  tensions,
  weight,
  type Hanging,
} from './model';

/** Underside of the beam, and the clear width of the frame: 4 m of beam on each side of the knot. */
export const BEAM_HEIGHT = 3;
const SPAN = 2 * HANG.beam + 0.4;

export interface TensionScene extends Bio3DScene {
  state(): { knot: Vec3; hooks: Vec3[]; tips: Vec3[]; lampBottom: number };
}

export function buildTensionScene(
  kit: SceneKit,
  o: { h: Hanging; place: Place | null; locale: Locale },
): TensionScene {
  const { h, place, locale } = o;
  const { depth, left, right } = hangingLayout(h);
  // Hooks near the lamp are seen from nearer; a very flat cable needs the whole beam.
  const half = Math.max(-left, right) <= 2.001 ? 2.2 : 4.2;
  if (place)
    enterPlace(kit, place, {
      ground: 14,
      shadow: { center: [0, BEAM_HEIGHT / 2, 0], radius: Math.hypot(half, BEAM_HEIGHT / 2) },
    });

  const steel = kit.solid(kit.color('--place-steel'), { roughness: 0.34, metalness: 0.72 });
  const frame = kit.solid(kit.color('--place-paint-yellow'), { roughness: 0.55, metalness: 0.15 });
  const ink = kit.solid(kit.color('--place-ink'), { roughness: 0.42, metalness: 0.35 });
  const knot: Vec3 = [0, BEAM_HEIGHT - depth, 0];
  const hooks: Vec3[] = (h.two ? [left, right] : [0]).map((x) => [x, BEAM_HEIGHT, 0]);
  const lampY = knot[1] - HANG.drop;

  const parts = new Parts(kit, kit.scene);
  addGantry(parts, {
    height: BEAM_HEIGHT,
    span: SPAN,
    hooks: hooks.map(([x]) => x),
    frame,
    steel,
  });
  const cable = (from: Vec3, to: Vec3, r: number) => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    parts.rod(
      ink,
      r,
      Math.hypot(dx, dy),
      [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0],
      [0, 0, Math.atan2(dy, dx) - Math.PI / 2],
    );
  };
  for (const at of hooks) cable(knot, at, 0.006);
  cable([0, lampY + 0.07, 0], knot, 0.004);
  parts.rod(ink, 0.03, 0.06, [0, lampY + 0.09, 0]);
  parts.done();

  const ring = kit.mesh(kit.geometry(new THREE.TorusGeometry(0.02, 0.005, 8, 24)), steel);
  ring.name = 'tension-knot';
  ring.position.set(...knot);

  // A metal shade 0.24 m across, open below, with its bulb.
  const enamel = kit.own(
    new THREE.MeshStandardMaterial({
      color: kit.color('--place-paint'),
      roughness: 0.4,
      metalness: 0.2,
      side: THREE.DoubleSide,
    }),
  );
  const shade = kit.mesh(
    kit.geometry(new THREE.CylinderGeometry(0.035, HANG.lamp / 2, 0.13, 32, 1, true)),
    enamel,
  );
  shade.name = 'tension-lamp';
  shade.castShadow = true;
  shade.position.set(0, lampY, 0);
  const glow = kit.color('--place-paint-yellow');
  const bulb = kit.mesh(
    kit.geometry(new THREE.SphereGeometry(0.035, 20, 14)),
    kit.own(new THREE.MeshStandardMaterial({ color: glow, emissive: glow, roughness: 0.3 })),
  );
  bulb.position.set(0, lampY - 0.045, 0);

  // Each angle is drawn at its hook, between the plumb line and the cable; its value on the
  // outer side of it, where neither the forces nor the title of the stage are. With the knot close
  // to the beam there is no room for it there: it is on the beam then.
  const beside = depth > 0.9;
  if (h.two)
    for (const [side, x, a, symbol] of [
      [-1, left, h.a1, 'α_1'],
      [1, right, h.a2, 'α_2'],
    ] as const) {
      const r = Math.min(0.3, 0.8 * depth);
      const from = (angle: number): Vec3 => [
        x - side * r * Math.sin(angle),
        BEAM_HEIGHT - r * Math.cos(angle),
        0.02,
      ];
      addLine(
        kit,
        [[x, BEAM_HEIGHT, 0.02], ...Array.from({ length: 25 }, (_, i) => from((a * i) / 24))],
        kit.color('--place-paint'),
        `tension-angle${symbol.slice(1)}`,
      );
      const tag = kit.label(
        `${symbol} = ${fmtQty(locale, a, 'deg')}`,
        [x, BEAM_HEIGHT + (beside ? -0.16 : GANTRY.beam / 2), 0],
        'value',
      );
      tag.name = `tension${symbol.slice(1)}-angle`;
      tag.center.x = beside ? (side < 0 ? 1.1 : -0.1) : side < 0 ? -0.1 : 1.1;
    }

  // One scale. The weight acts on the lamp; the knot is pulled down by the lower cable, just as hard.
  // Two vertical cables: neither of their tensions can be told, none is drawn.
  const P = weight(h);
  const unknown = indeterminate(h);
  const { T1, T2 } = unknown ? { T1: 0, T2: 0 } : tensions(h);
  const k = forceScale(h, LONGEST_ARROW);
  const orange = kit.color('--chart-4');
  const pulls = (
    unknown
      ? []
      : h.two
        ? [
            { name: 'tension-1', symbol: 'T_1', T: T1, x: -Math.sin(h.a1), y: Math.cos(h.a1) },
            { name: 'tension-2', symbol: 'T_2', T: T2, x: Math.sin(h.a2), y: Math.cos(h.a2) },
          ]
        : [{ name: 'tension', symbol: 'T', T: T1, x: 0, y: 1 }]
  ).map((pull) => ({ ...pull, force: [pull.T * pull.x, pull.T * pull.y] as const }));
  // On one cable the tension is drawn on the lamp, whose only other force is its weight.
  const lampTop: Vec3 = [0, lampY + 0.12, 0];
  const from = h.two ? knot : lampTop;
  const tip = ([x, y]: readonly [number, number]): Vec3 => [from[0] + k * x, from[1] + k * y, 0];
  const style = { scale: k, radius: 0.013, overlay: place !== null };
  addForceArrows(kit, { ...style, at: [0, lampY, 0] }, [
    { name: 'tension-weight', color: kit.color('--chart-3'), force: [0, -P] },
  ]);
  addForceArrows(kit, { ...style, at: from }, [
    ...(h.two ? [{ name: 'tension-3', color: orange, force: [0, -P] as const }] : []),
    ...pulls.map(({ name, force }) => ({ name, color: orange, force })),
  ]);
  const [first, second] = pulls;
  if (first && second && T1 > 0 && T2 > 0)
    addLine(
      kit,
      [tip(first.force), tip([0, P]), tip(second.force)],
      kit.color('--chart-1'),
      'tension-parallelogram',
    );
  // T₁ stands to the left of its tip and T₂ to the right, below a flat cable; P beside the lamp.
  const value = (symbol: string, F: number, at: Vec3, isLeft: boolean, flat = 0) => {
    const tag = kit.label(`${symbol} = ${fmtQty(locale, F, 'N', 4)}`, at, 'strong');
    tag.name = `tension-value-${symbol}`;
    tag.center.set(isLeft ? 1.1 : -0.1, 0.5 - 0.4 * flat);
  };
  for (const [i, pull] of pulls.entries())
    value(
      pull.symbol,
      pull.T,
      tip(pull.force),
      h.two && i === 0,
      pull.T > 0 ? Math.abs(pull.x) : 0,
    );
  // T₃ on the side of the larger tension, whose own value stands farther from the knot; P across.
  const t3Left = T1 > T2;
  if (h.two) value('T_3', P, [0, knot[1] - 0.45, 0], t3Left);
  const pLeft = h.two && !t3Left;
  const lampEdge = (pLeft ? -HANG.lamp : HANG.lamp) / 2;
  value(plain(sym(locale).weight), P, [lampEdge, lampY - 0.05, 0], pLeft);

  // Down to the tip of the weight of the lowest lamp: the empty floor only made the lamp small.
  const [low, high] = [
    BEAM_HEIGHT - HANG.depth - HANG.drop - LONGEST_ARROW - 0.05,
    BEAM_HEIGHT + GANTRY.beam,
  ];
  const points: Vec3[] = [];
  for (const x of [-half, half])
    for (const y of [low, high]) for (const z of [-0.1, 0.1]) points.push([x, y, z]);
  const state = {
    knot,
    hooks,
    tips: pulls.map(({ force }) => tip(force)),
    lampBottom: lampY - 0.08,
  };
  return {
    kit,
    bounds: {
      center: [0, (low + high) / 2, 0],
      radius: Math.hypot(half, (high - low) / 2),
      points,
      // The beam with its two values stays below the title of the stage.
      labelInsets: { top: 48, right: 0, bottom: 0, left: 0 },
      fitMargin: 1,
    },
    state: () => state,
  };
}
