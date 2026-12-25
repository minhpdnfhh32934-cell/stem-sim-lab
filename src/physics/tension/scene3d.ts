/**
 * The hanging lamp in a real workshop (#477; three.js on the 3D scene kit, 1 unit = 1 m): a lamp on
 * one or two cables under a steel beam. The knot and the lamp stay; a run slides the hooks towards
 * each other and back (`move`, in place). Every change of a value builds the picture again.
 */
import * as THREE from 'three';
import type { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import type { Locale } from '@/app/i18n/types';
import { plain, sym } from '@/physics/common/symbols';
import { fmtQty } from '@/physics/common/tex';
import { addMovingArrow } from '@/physics/view3d/arrow';
import { addForceArrows } from '@/physics/view3d/forceArrows';
import { GANTRY, addGantry, addGantryHook } from '@/physics/view3d/gantry';
import { addMovingLine } from '@/physics/view3d/movingLine';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { Parts } from '@/physics/view3d/props';
import { labelRuns } from '@/ui/labelRuns';
import { hangingNow } from './engine';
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
/** Pieces of the arc of an angle. */
const ARC = 24;

/** Writes a label's new text; only its last run changes, the one with the value. */
function write(tag: CSS2DObject, text: string): void {
  const run = tag.element.lastElementChild;
  const last = labelRuns(text).at(-1)?.text ?? '';
  if (run && run.textContent !== last) run.textContent = last;
}

export interface TensionScene extends Bio3DScene {
  state(): { knot: Vec3; hooks: Vec3[]; tips: Vec3[]; lampBottom: number };
}

export function buildTensionScene(
  kit: SceneKit,
  o: { h: Hanging; place: Place | null; locale: Locale; read: () => Float64Array | null },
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
  const beside = depth > 0.9;
  const lampY = knot[1] - HANG.drop;

  const parts = new Parts(kit, kit.scene);
  addGantry(parts, { height: BEAM_HEIGHT, span: SPAN, frame });
  parts.rod(ink, 0.004, HANG.drop - 0.07, [0, (knot[1] + lampY + 0.07) / 2, 0]);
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

  // One scale for the whole run. The weight acts on the lamp; the knot is pulled down by the lower
  // cable, just as hard. Two vertical cables: neither of their tensions can be told, none is drawn.
  const P = weight(h);
  const unknown = indeterminate(h);
  const k = forceScale(h, LONGEST_ARROW);
  const green = kit.color('--chart-3');
  // On one cable the tension is drawn on the lamp, whose only other force is its weight.
  const from: Vec3 = h.two ? knot : [0, lampY + 0.12, 0];
  const style = { scale: k, radius: 0.013, overlay: place !== null };
  addForceArrows(kit, { ...style, at: [0, lampY, 0] }, [
    { name: 'tension-weight', color: green, force: [0, -P] },
  ]);
  if (h.two)
    addForceArrows(kit, { ...style, at: knot }, [
      { name: 'tension-3', color: green, force: [0, -P] },
    ]);
  const value = (symbol: string, F: number, at: Vec3, isLeft: boolean) => {
    const tag = kit.label(`${symbol} = ${fmtQty(locale, F, 'N', 4)}`, at, 'strong');
    tag.name = `tension-value-${symbol}`;
    tag.center.x = isLeft ? 1.1 : -0.1;
    return tag;
  };
  // T₃ on the side of the larger tension, whose own value stands farther from the knot; P across.
  const t3Left = h.a2 > h.a1;
  if (h.two) value('T_3', P, [0, knot[1] - 0.45, 0], t3Left);
  const pLeft = h.two && !t3Left;
  const lampEdge = (pLeft ? -HANG.lamp : HANG.lamp) / 2;
  value(plain(sym(locale).weight), P, [lampEdge, lampY - 0.05, 0], pLeft);

  // What a run moves: each cable with its hook, its angle and its pull.
  const cables = (h.two ? ([-1, 1] as const) : ([0] as const)).map((side) => {
    const n = side < 0 ? '1' : '2';
    const hook = new THREE.Group();
    hook.position.y = BEAM_HEIGHT;
    kit.scene.add(hook);
    const hookParts = new Parts(kit, hook);
    addGantryHook(hookParts, steel);
    hookParts.done();
    const cable = kit.mesh(kit.cylinder(24), ink);
    cable.castShadow = cable.receiveShadow = true;
    const symbol = side === 0 ? 'T' : `T_${n}`;
    const angle =
      side === 0
        ? null
        : {
            arc: addMovingLine(kit, ARC + 2, kit.color('--place-paint'), {
              name: `tension-angle_${n}`,
            }),
            tag: kit.label(
              `α_${n} = `,
              [0, BEAM_HEIGHT + (beside ? -0.16 : GANTRY.beam / 2), 0],
              'value',
            ),
          };
    if (angle) angle.tag.name = `tension_${n}-angle`;
    const pull = unknown
      ? null
      : {
          arrow: addMovingArrow(kit, {
            radius: style.radius,
            color: green,
            name: side === 0 ? 'tension' : `tension-${n}`,
            overlay: style.overlay,
          }),
          tag: value(symbol, 0, from, side < 0),
        };
    return { side, n, symbol, hook, cable, angle, pull, tip: [...from] as Vec3 };
  });
  const parallelogram =
    h.two && h.a1 > 0 && h.a2 > 0
      ? addMovingLine(kit, 3, kit.color('--chart-1'), { name: 'tension-parallelogram' })
      : null;

  const r = Math.min(0.3, 0.8 * depth);
  let shown: Hanging | null = null;
  const move = () => {
    const now = hangingNow(o.read(), h);
    if (shown && now.a1 === shown.a1 && now.a2 === shown.a2) return;
    shown = now;
    const { left, right } = hangingLayout(h, now);
    const { T1, T2 } = unknown ? { T1: 0, T2: 0 } : tensions(now);
    for (const { side, n, symbol, hook, cable, angle, pull, tip } of cables) {
      const x = side < 0 ? left : right;
      const a = side === 0 ? 0 : side < 0 ? now.a1 : now.a2;
      const T = side > 0 ? T2 : T1;
      hook.position.x = x;
      cable.scale.set(0.006, Math.hypot(x, depth), 0.006);
      cable.position.set(x / 2, BEAM_HEIGHT - depth / 2, 0);
      cable.rotation.z = -Math.atan2(x, depth);
      if (angle) {
        // Between the plumb line and the cable; its value on the outer side of it, where neither
        // the forces nor the title of the stage are, and lower the farther out: below the buttons at
        // the right end. With the knot close to the beam there is no room for it there: it is on the
        // beam then, inwards while the hook is far out.
        angle.arc.set(0, x, BEAM_HEIGHT, 0.02);
        for (let i = 0; i <= ARC; i++) {
          const at = (a * i) / ARC;
          angle.arc.set(i + 1, x - side * r * Math.sin(at), BEAM_HEIGHT - r * Math.cos(at), 0.02);
        }
        angle.arc.commit();
        angle.tag.position.x = x;
        if (beside)
          angle.tag.position.y = BEAM_HEIGHT - 0.16 - 0.26 * Math.min(1, Math.abs(x) / 1.2);
        const outwards = beside || Math.abs(x) < 1.5;
        angle.tag.center.x = (outwards ? side < 0 : side > 0) ? 1.1 : -0.1;
        write(angle.tag, `α_${n} = ${fmtQty(locale, a, 'deg')}`);
      }
      if (!pull) continue;
      const [dx, dy] = [k * T * side * Math.sin(a), k * T * Math.cos(a)];
      pull.arrow.set(from[0], from[1], 0, dx, dy, 0);
      tip[0] = from[0] + dx;
      tip[1] = from[1] + dy;
      // T₁ stands to the left of its tip and T₂ to the right, below a flat cable; never on the beam,
      // where the angles may be written (a value is about 0.33 m tall in the picture).
      const above = 0.5 - 0.4 * (T > 0 ? Math.sin(a) : 0);
      pull.tag.center.y = above;
      pull.tag.position.set(tip[0], Math.min(tip[1], BEAM_HEIGHT - 0.33 * above - 0.04), 0);
      write(pull.tag, `${symbol} = ${fmtQty(locale, T, 'N', 4)}`);
    }
    const [first, second] = cables;
    if (parallelogram && first && second) {
      parallelogram.set(0, ...first.tip);
      parallelogram.set(1, from[0], from[1] + k * P, 0);
      parallelogram.set(2, ...second.tip);
      parallelogram.commit();
    }
  };
  move();

  // Down to the tip of the weight of the lowest lamp: the empty floor only made the lamp small.
  // Up to well above the beam: its hooks stay below the title of the stage.
  const [low, high] = [
    BEAM_HEIGHT - HANG.depth - HANG.drop - LONGEST_ARROW - 0.05,
    BEAM_HEIGHT + GANTRY.beam + 0.26,
  ];
  const points: Vec3[] = [];
  for (const x of [-half, half])
    for (const y of [low, high]) for (const z of [-0.1, 0.1]) points.push([x, y, z]);
  return {
    kit,
    bounds: {
      center: [0, (low + high) / 2, 0],
      radius: Math.hypot(half, (high - low) / 2),
      points,
      fitMargin: 1,
    },
    setTime: move,
    tick: move,
    state: () => ({
      knot,
      hooks: cables.map(({ hook }): Vec3 => [hook.position.x, BEAM_HEIGHT, 0]),
      tips: cables.flatMap(({ pull, tip }) => (pull ? [[...tip] as Vec3] : [])),
      lampBottom: lampY - 0.08,
    }),
  };
}
