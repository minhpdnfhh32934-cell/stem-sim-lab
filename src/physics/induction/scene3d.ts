/**
 * The 3D scene of "Cảm ứng điện từ" (three.js, on the biology scene kit): two magnet poles, the
 * uniform field between them, a square coil on a vertical axle with its normal n⃗
 * (`induction3d`), and in the flux tab the coil before the change as a see-through ghost.
 * Colours are the 2D picture's (field --chart-2, coil --chart-4, n⃗ --accent).
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { muted } from '@/biology/view3d/palette';
import { addArrow, addUniformField, type Vec3 } from '../view3d/arrow';
import type { Coil3D, Induction3D } from './induction3d';

export const HALF = 2.2;
/** Half the coil's side and the normal's length (world units, illustration). */
export const COIL = 1.05;
export const NORMAL = 1.5;
/** The height of the poles' names (over their front corners) and of Φ between them. */
const TAG_Y = HALF + 0.35;

export interface InductionTexts {
  B: string;
  north: string;
  south: string;
  /** Normal and flux texts of the coil now and, in the flux tab, before. */
  now: (m: Induction3D) => { n: string; phi: string };
  before?: { n: string; phi: string };
}

/** The four sides of a square loop in the y–z plane (local normal +x). */
function addCoil(kit: SceneKit, coil: Coil3D, material: THREE.Material, name: string) {
  const g = new THREE.Group();
  g.name = name;
  const r = 0.06;
  const side = (pos: Vec3, alongZ: boolean) => {
    const m = kit.mesh(kit.cylinder(), material, g);
    m.scale.set(r, 2 * COIL + 2 * r, r);
    m.position.set(...pos);
    if (alongZ) m.rotation.x = Math.PI / 2;
  };
  side([0, COIL, 0], true);
  side([0, -COIL, 0], true);
  side([0, 0, COIL], false);
  side([0, 0, -COIL], false);
  g.rotation.y = (coil.angle * Math.PI) / 180;
  kit.scene.add(g);
  return g;
}

export interface InductionScene extends Bio3DScene {
  state(): Induction3D & { coilNormal: Vec3 };
}

export function buildInductionScene(
  kit: SceneKit,
  o: {
    model: Induction3D;
    /** What is drawn at another position of the lesson's clock. */
    modelAt?: (at: number) => Induction3D;
    texts: InductionTexts;
  },
): InductionScene {
  let { model } = o;
  const { modelAt, texts } = o;
  const field = kit.color('--chart-2');
  const field3d = addUniformField(kit, {
    half: HALF,
    rows: 3,
    color: field,
    radius: 0.02,
    name: 'ind-field',
  });
  // On the top front field line near a pole, whichever way B⃗ points: the normal never reaches it.
  kit.label(texts.B, [-1.6, HALF * 0.8, HALF * 0.8], 'strong');

  // The poles: B⃗ leaves the north pole and enters the south pole. Painted the school way (north
  // red, south blue), muted like every structure; the N and S labels stay. The same hues mean +
  // and − charge elsewhere, so the view's caption states this convention (DATA_REVIEW PHY3D-29).
  const tok = (n: string) => kit.color(n);
  const northPole = kit.solid(muted(tok, '--chart-4'), { roughness: 0.6 });
  const southPole = kit.solid(muted(tok, '--chart-1'), { roughness: 0.6 });
  const pole = (isNorth: boolean) => {
    const m = kit.mesh(kit.roundedBox(), isNorth ? northPole : southPole);
    m.name = isNorth ? 'ind-north' : 'ind-south';
    m.scale.set(0.28, HALF, HALF);
    return [
      m,
      kit.label(isNorth ? texts.north : texts.south, [0, TAG_Y + 0.3, HALF], 'strong'),
    ] as const;
  };
  const north = pole(true);
  const south = pole(false);
  /** B⃗ along ±x, and the poles it goes between. */
  const turnField = (sign: 1 | -1) => {
    field3d.rotation.y = sign < 0 ? Math.PI : 0;
    for (const x of north) x.position.x = -sign * (HALF + 0.35);
    for (const x of south) x.position.x = sign * (HALF + 0.35);
  };

  // The axle the coil turns about.
  const axle = kit.mesh(kit.cylinder(), kit.solid(kit.color('--text-muted')));
  axle.scale.set(0.03, 2 * COIL + 1.2, 0.03);

  const accent = kit.color('--accent');
  const coilColor = kit.color('--chart-4');
  const drawCoil = (coil: Coil3D, ghost: boolean, t: { n: string; phi: string }) => {
    const mat = ghost
      ? kit.glass(coilColor, { opacity: 0.35 })
      : kit.solid(coilColor, { metalness: 0.3, roughness: 0.35 });
    const g = addCoil(kit, coil, mat, ghost ? 'ind-coil-before' : 'ind-coil');
    addArrow(
      kit,
      {
        from: [0, 0, 0],
        dir: [1, 0, 0],
        length: NORMAL,
        radius: ghost ? 0.03 : 0.045,
        color: ghost ? kit.color('--text-muted') : accent,
        name: ghost ? 'ind-normal-before' : 'ind-normal',
      },
      g,
    );
    // At the normal's tip: above it now, below it for the ghost (the two can point the same way).
    const normal = kit.label(t.n, [0, 0, 0], ghost ? 'muted' : 'strong');
    normal.center.set(0.5, ghost ? -0.6 : 1.2);
    // The flux stands still, above the magnet now and under it for the ghost, clear of the coil.
    const phi = kit.label(t.phi, [0, ghost ? -TAG_Y : TAG_Y, 0], ghost ? 'muted' : 'plain');
    const turn = ({ angle, normal: [x, , z] }: Coil3D) => {
      g.rotation.y = (angle * Math.PI) / 180;
      normal.position.setX(x * NORMAL).setZ(z * NORMAL);
    };
    turn(coil);
    return { turn, normal, phi };
  };
  if (model.before && texts.before) drawCoil(model.before, true, texts.before);
  const now = drawCoil(model.now, false, texts.now(model));
  turnField(model.fieldSign);

  return {
    kit,
    bounds: {
      center: [0, 0, 0],
      radius: 3.5,
      // The poles' corners, Φ above and Φ₁ under them.
      points: [
        ...[-1, 1].flatMap((x) =>
          [-1, 1].flatMap((y) => [-1, 1].map((z): Vec3 => [x * (HALF + 0.63), y * HALF, z * HALF])),
        ),
        [0, TAG_Y, 0],
        [0, -TAG_Y, 0],
      ],
      labelInsets: { top: 12, bottom: 9 },
    },
    ...(modelAt
      ? {
          setTime: (at: number) => {
            model = modelAt(at);
            turnField(model.fieldSign);
            now.turn(model.now);
            const t = texts.now(model);
            if (now.normal.element.textContent !== t.n) now.normal.element.textContent = t.n;
            if (now.phi.element.textContent !== t.phi) now.phi.element.textContent = t.phi;
          },
        }
      : {}),
    state: () => {
      // The drawn normal, read back from the coil's rotation (not from the model).
      const coil = kit.scene.getObjectByName('ind-coil');
      const v = new THREE.Vector3(1, 0, 0);
      if (coil) v.applyQuaternion(coil.quaternion);
      return { ...model, coilNormal: [v.x, v.y, v.z] };
    },
  };
}
