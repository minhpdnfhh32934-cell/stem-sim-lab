/**
 * The 3D scene of "Lực từ" (three.js, on the biology scene kit): field lines of a uniform B⃗ along
 * +x, the wire through the middle at α to them with the current's arrow, the force arrow along
 * F⃗ = I·L⃗ × B⃗ (`magnetic3d`), and the angle α as an arc in the page. Colours are the 2D picture's.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, addMovingArrow, addUniformField, tagBeyond, type Vec3 } from '../view3d/arrow';
import type { Magnetic3D } from './magnetic3d';

/** Half the side of the field's box (world units). */
export const HALF = 2.2;
/**
 * Seen from the left side, a little above: F⃗ (perpendicular to the page) runs sideways across the
 * screen, to the left when it goes into the page, to the right when it comes out. The wire lies along
 * it on screen only near α = 159°.
 */
export const MAGNETIC_VIEW: Vec3 = [-0.78, 0.3, 0.55];
/** The force arrow's length: FORCE_SPAN · F/(BIL), nothing added, so it compares by eye. */
export const FORCE_SPAN = 3;
/** Pieces of the angle's half circle: half a degree each. */
const ARC = 360;

export interface MagneticTexts {
  B: string;
  I: string;
  F: (m: Magnetic3D) => string;
  alpha: (alpha: number) => string;
}

/**
 * Where the value of α starts, in the page: beside the middle of its arc. A narrow angle has no room
 * there: farther out between the wire and the field line through the middle, on a level line of the
 * picture just over that line's tip; past the name of the wire when the angle is almost closed.
 */
function alphaSpot(alpha: number): [number, number] {
  const a = (alpha * Math.PI) / 180;
  if (alpha >= 60) return [1.25 * Math.cos(a / 2), 1.25 * Math.sin(a / 2)];
  if (alpha < 24) return [3.9, 0];
  const x = 0.9 / (Math.tan(a) + 0.26) + 0.45;
  return [x, 0.9 - 0.26 * x];
}

export interface MagneticScene extends Bio3DScene {
  state(): { forceLength: number } & Magnetic3D;
}

/** The picture is a function of α (`setTime`): the time bar turns the wire in place. */
export function buildMagneticScene(
  kit: SceneKit,
  o: { alpha: number; modelAt: (alpha: number) => Magnetic3D; texts: MagneticTexts },
): MagneticScene {
  addUniformField(kit, {
    half: HALF,
    rows: 3,
    color: kit.color('--chart-2'),
    // The heads grow with it: about 10 px wide on the stage, still thinner than the wire.
    radius: 0.04,
    name: 'mag-field',
  });
  // At the tip of the top right field line, away from the wire and the force.
  kit.label(o.texts.B, [HALF + 0.1, HALF * 0.8, HALF * 0.8], 'strong').center.set(0, 0.5);

  // The page (x–y plane), faint: the wire and α lie in it, F⃗ crosses it.
  const page = kit.mesh(
    kit.shared('page', () => new THREE.PlaneGeometry(2 * HALF, 2 * HALF)),
    kit.glass(kit.color('--text-muted'), { opacity: 0.1, side: THREE.DoubleSide }),
  );
  page.name = 'mag-page';

  // The wire (a rod through the middle) and the current's arrow on it; the force at its middle.
  const wire = addMovingArrow(kit, {
    radius: 0.07,
    color: kit.color('--chart-4'),
    name: 'mag-wire',
  });
  const push = addMovingArrow(kit, {
    radius: 0.085,
    color: kit.color('--accent'),
    name: 'mag-force',
  });
  // α: from B⃗ (+x) to the wire's own direction, in the page: a half circle shown up to α.
  const arc = addLine(
    kit,
    Array.from({ length: ARC + 1 }, (_, i): Vec3 => {
      const t = (Math.PI * i) / ARC;
      return [0.9 * Math.cos(t), 0.9 * Math.sin(t), 0];
    }),
    kit.color('--text-muted'),
    'mag-angle',
  );
  const tag = {
    I: kit.label(o.texts.I, [0, 0, 0], 'strong'),
    alpha: kit.label('', [0, 0, 0], 'plain'),
    F: kit.label('', [0, 0, 0], 'strong'),
  };
  tag.alpha.center.set(0, 0.5);

  let model = o.modelAt(o.alpha);
  let forceLength = 0;
  const setTime = (alpha: number) => {
    model = o.modelAt(alpha);
    const [cx, cy] = model.current;
    const rod = HALF * 1.9;
    wire.set(-cx * HALF * 0.95, -cy * HALF * 0.95, 0, cx * rod, cy * rod, 0);
    tagBeyond(tag.I, cx * HALF * 0.95, cy * HALF * 0.95, 0, cx * 0.1, cy * 0.1);
    arc.geometry.instanceCount = Math.round((alpha * ARC) / 180);
    const [ax, ay] = alphaSpot(alpha);
    tag.alpha.position.set(ax, ay, 0);
    tag.alpha.element.textContent = o.texts.alpha(alpha);
    const f = model.force;
    forceLength = FORCE_SPAN * model.share;
    const side = f?.[2] ?? 0;
    push.set(0, 0, 0, 0, 0, side * forceLength);
    tag.F.visible = f !== null;
    // Past the tip: on screen that is to its left (into the page) or to its right.
    tag.F.position.set(0, 0, side * (forceLength + 0.15));
    tag.F.center.set(side < 0 ? 1 : 0, 0.5);
    tag.F.element.textContent = f ? o.texts.F(model) : '';
  };
  setTime(o.alpha);

  return {
    kit,
    bounds: {
      center: [0, 0, 0],
      radius: 3.4,
      // The field lines' ends, the page and the farthest the wire's name and the force reach.
      points: [
        ...[-1, 1].flatMap((x) =>
          [-1, 1].flatMap((y): Vec3[] => [
            [x * HALF, y * HALF * 0.8, -HALF * 0.8],
            [x * HALF, y * HALF * 0.8, HALF * 0.8],
            [x * HALF, y * HALF, 0],
          ]),
        ),
        [0, HALF + 0.3, 0],
        [0, -HALF - 0.3, 0],
        [0, 0, FORCE_SPAN],
        [0, 0, -FORCE_SPAN],
      ],
    },
    setTime,
    state: () => ({ ...model, forceLength }),
  };
}
