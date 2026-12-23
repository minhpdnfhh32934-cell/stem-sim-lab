/**
 * The 3D scene of "Lực từ" (three.js, on the biology scene kit): field lines of a uniform B⃗ along
 * +x, the wire through the middle at α to them with the current's arrow, the force arrow along
 * F⃗ = I·L⃗ × B⃗ (`magnetic3d`), and the angle α as an arc in the page. Colours are the 2D picture's.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, addMovingArrow, addUniformField, type Vec3 } from '../view3d/arrow';
import type { Magnetic3D } from './magnetic3d';

/** Half the side of the field's box (world units). */
export const HALF = 2.2;
/**
 * Seen from the right, above and in front: F⃗ (perpendicular to the page) is not hidden behind the
 * wire, as it would be seen straight on.
 */
export const MAGNETIC_VIEW: Vec3 = [1.1, 0.8, 1];
/** The force arrow's length: FORCE_MIN + FORCE_SPAN · F/(BIL). */
export const FORCE_MIN = 0.35;
export const FORCE_SPAN = 2.1;
/** Pieces of the angle's half circle: half a degree each. */
const ARC = 360;

export interface MagneticTexts {
  B: string;
  I: string;
  F: (m: Magnetic3D) => string;
  alpha: (alpha: number) => string;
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
    radius: 0.022,
    name: 'mag-field',
  });
  // At the tip of the top back field line (a front corner would sit in the middle of the picture).
  kit.label(o.texts.B, [HALF + 0.3, HALF * 0.8, -HALF * 0.8], 'strong');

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
    alpha: kit.label('', [0, 0, 0], 'muted'),
    F: kit.label('', [0, 0, 0], 'strong'),
  };

  let model = o.modelAt(o.alpha);
  let forceLength = 0;
  const setTime = (alpha: number) => {
    model = o.modelAt(alpha);
    const [cx, cy] = model.current;
    const rod = HALF * 1.9;
    wire.set(-cx * HALF * 0.95, -cy * HALF * 0.95, 0, cx * rod, cy * rod, 0);
    tag.I.position.set(cx * HALF * 1.05, cy * HALF * 1.05 + 0.3, 0);
    arc.geometry.instanceCount = Math.round((alpha * ARC) / 180);
    const half = (alpha * Math.PI) / 360;
    tag.alpha.position.set(1.25 * Math.cos(half), 1.25 * Math.sin(half), 0);
    tag.alpha.element.textContent = o.texts.alpha(alpha);
    const f = model.force;
    forceLength = f ? FORCE_MIN + FORCE_SPAN * model.share : 0;
    push.set(0, 0, 0, 0, 0, (f?.[2] ?? 0) * forceLength);
    tag.F.visible = f !== null;
    tag.F.position.set(0, 0, (f?.[2] ?? 0) * (forceLength + 0.3));
    tag.F.element.textContent = f ? o.texts.F(model) : '';
  };
  setTime(o.alpha);

  return {
    kit,
    bounds: {
      center: [0, 0, 0],
      radius: 3.4,
      // The field's box: a tighter fit than its sphere.
      points: [-1, 1].flatMap((x) =>
        [-1, 1].flatMap((y) => [-1, 1].map((z): Vec3 => [x * HALF, y * HALF, z * HALF])),
      ),
    },
    setTime,
    state: () => ({ ...model, forceLength }),
  };
}
