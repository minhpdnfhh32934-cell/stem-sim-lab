import type { SimulationModel } from '../SimulationModel';

type Inputs = Readonly<Record<string, number>>;

const SCREEN = 0;
const BLUR = 1;
const SHARP = 2;
const SCREEN_IMAGE_HEIGHT = 3;
const IMAGE = 4;
const INVERSE_OBJECT = 5;
const INVERSE_IMAGE = 6;
const MAGNIFICATION = 7;
const IMAGE_HEIGHT = 8;
const FOCAL = 9;
const SUM = 10;
const PRODUCT = 11;
// What the student reads off the bench's scale (Phase N8d): equal to the above unless a setup input
// (`objectShift`, `screenIndex`) puts the red index marks off the planes they stand for.
const IMAGE_READ = 12;
const INVERSE_IMAGE_READ = 13;
const FOCAL_READ = 14;
const SUM_READ = 15;
const PRODUCT_READ = 16;
const INVERSE_OBJECT_READ = 17;
const IMAGE_FOOT = 18;

/** How far a setup input may be off (m): a plate's thickness, a screw's reach, the lens's radius. */
const MAX_SETUP = 0.02;

const finite = (x: number) => x < Infinity;

/**
 * What the model accepts, as [input, accepts, rule]; anything else is refused with its reason,
 * never clamped (each check fails for NaN and ±∞).
 */
const DOMAIN: readonly (readonly [string, (value: number) => boolean, string])[] = [
  ['focalLength', (f) => f > 0 && finite(f), 'above 0 m and finite: a converging lens'],
  ['objectDistance', (u) => u > 0 && finite(u), 'above 0 m and finite: a real object'],
  ['objectHeight', (h) => h > 0 && finite(h), 'above 0 m and finite'],
  ['apertureDiameter', (a) => a > 0 && finite(a), 'above 0 m and finite'],
  ['screenStart', (s) => s >= 0 && finite(s), 'at least 0 m and finite'],
  ['benchLength', (l) => l > 0 && finite(l), 'above 0 m and finite'],
  ['screenSpeed', (w) => w > 0 && finite(w), 'above 0 m/s and finite'],
];

/** Refuses inputs the model cannot run, with the reason, before anything is computed from them. */
function refuseInvalid(inputs: Inputs): void {
  for (const [id, accepts, rule] of DOMAIN) {
    const value = inputs[id];
    if (value === undefined) throw new Error(`Thin lens input "${id}" is missing`);
    if (!accepts(value)) throw new Error(`Thin lens input "${id}" must be ${rule}, got ${value}`);
  }
  const f = inputs.focalLength ?? NaN;
  const u = inputs.objectDistance ?? NaN;
  const a = inputs.apertureDiameter ?? NaN;
  // Phase N8d setup inputs (absent: as it should be).
  for (const id of ['lensHeight', 'objectShift', 'screenIndex']) {
    const value = inputs[id] ?? 0;
    if (!(Math.abs(value) <= MAX_SETUP)) {
      throw new Error(`Thin lens input "${id}" must be within ±${MAX_SETUP} m, got ${value}`);
    }
  }
  // u − f is 0 in floating point only when u === f, so every other u gives a finite image. The
  // object stands `objectShift` farther than the scale says (its slide put in back to front).
  if (u === f || objectOf(inputs) === f) {
    throw new Error(
      `Thin lens: the object is at the focal point (u = f = ${f} m): the light leaves the lens ` +
        `parallel and the image is at infinity; move the object`,
    );
  }
  // The blur is paraxial geometry; a lens wider than its focal length (faster than f/1) is not.
  if (!(a <= f)) {
    throw new Error(`Thin lens: an aperture of ${a} m is wider than f = ${f} m (faster than f/1)`);
  }
  const travel = (inputs.benchLength ?? NaN) - u;
  if (!(travel > (inputs.screenStart ?? NaN))) {
    throw new Error(
      `Thin lens: with the lens ${u} m from the object, the ${inputs.benchLength} m bench leaves ` +
        `no room for the screen, which starts ${inputs.screenStart} m behind the lens`,
    );
  }
}

/**
 * The distance from the lens to the object (m) as it really is: the scale's u, and `objectShift`
 * more when the object slide stands back to front (its arrow behind the glass of its slide).
 */
const objectOf = (inputs: Inputs) => (inputs.objectDistance ?? NaN) + (inputs.objectShift ?? 0);

/** Image distance v = u·f/(u − f) (m): positive real, negative virtual (lens formula). */
const imageDistanceOf = (inputs: Inputs) => {
  const u = objectOf(inputs);
  const f = inputs.focalLength ?? NaN;
  return (u * f) / (u - f);
};

/** 1/v = 1/f − 1/u (m⁻¹): finite even where v is huge. */
const inverseImageOf = (inputs: Inputs) => 1 / (inputs.focalLength ?? NaN) - 1 / objectOf(inputs);

/** The farthest the screen goes from the lens: the end of the bench. */
const screenEndOf = (inputs: Inputs) =>
  (inputs.benchLength ?? NaN) - (inputs.objectDistance ?? NaN);

/** Blur-disc diameter (m) on a screen at s from the lens: A·|1 − s/v|, 0 when it is sharp. */
const blurAt = (s: number, sharp: boolean, inputs: Inputs) =>
  sharp ? 0 : (inputs.apertureDiameter ?? NaN) * Math.abs(1 - s * inverseImageOf(inputs));

/** The search is over: the screen holds a sharp image or has reached the end of the bench. */
const searched = (state: Float64Array, inputs: Inputs) =>
  state[SHARP] === 1 || (state[SCREEN] ?? 0) >= screenEndOf(inputs);

/** Values that follow from the screen's position s. */
function placeScreen(state: Float64Array, s: number, sharp: boolean, inputs: Inputs): void {
  state[SCREEN] = s;
  state[SHARP] = sharp ? 1 : 0;
  state[BLUR] = blurAt(s, sharp, inputs);
  // The undeviated ray through the lens's centre, at height δ above the axis (Phase N8d,
  // `lensHeight`): an object point at height y_o lands at δ + (δ − y_o)·s/u. The arrow's foot
  // (y_o = 0) is at δ·(1 + s/u), its top (y_o = h) at that less h·s/u.
  const delta = inputs.lensHeight ?? 0;
  const u = objectOf(inputs);
  state[IMAGE_FOOT] = delta * (1 + s / u);
  state[SCREEN_IMAGE_HEIGHT] = delta * (1 + s / u) + (-(inputs.objectHeight ?? NaN) * s) / u;
}

/**
 * Image formation by a converging lens on an optical bench — a teaching model of paraxial
 * geometrical optics with an ideal thin lens, not a lab-grade one. Distances in m, measured from
 * the lens, real-is-positive: the object at u > 0 in front, the image at v behind it (v < 0:
 * virtual, on the object's side). The lens formula 1/u + 1/v = 1/f (Vietnamese textbooks:
 * 1/d + 1/d′ = 1/f), v = u·f/(u − f); magnification k = −v/u (negative: inverted), image height
 * h′ = k·h (Hecht, Optics, 5th ed., §5.2.3). u = f is refused (the image is at infinity).
 *
 * Bench: the illuminated object (height h, `objectHeight`) at the scale's 0 mark, the lens (focal
 * length f, aperture diameter A) at u, a white screen that slides from `screenStart` s₀ behind
 * the lens towards the end of the bench at `benchLength` L, so at most L − u from the lens. A run
 * is the search for the image, as a student slides the screen: it moves at a steady `screenSpeed`
 * w and stops where the image is sharp, s = v (the step is cut to land on it), or at the end of
 * the bench when no sharp image is on its way (v virtual, before s₀ or beyond the bench).
 *
 * On the screen at s each object point makes a blur disc, the cross-section of its cone of light
 * through the aperture: diameter A·|1 − s/v| (similar triangles; for v < 0 the cone diverges from
 * the virtual image), 0 at s = v; its centre is on the undeviated ray through the lens centre, at
 * height −h·s/u for the object's top. No aberrations, no diffraction (≈ 2.44·λ·v/A ≈ 10 µm here),
 * one wavelength, the lens's thickness neglected; the eye's depth of focus is not modelled: the
 * image is sharp at s = v exactly.
 *
 * Setup inputs (Phase N8d, each optional — absent: as it should be): `lensHeight` δ (m), the
 * lens's centre that far above the bench's axis (its height screw): the image keeps its size and
 * place along the axis but lands δ·(1 + s/u) higher on the screen (`imageFootHeight`, and in
 * `screenImageHeight`); `objectShift` (m), the object slide put in back to front, its arrow that
 * much farther than the scale says: the real u is u + objectShift and the image forms for that;
 * `screenIndex` (m), the screen turned back to front, its red index that far from the card the
 * image falls on: the v read on the scale is v + screenIndex. What the student reads (u at the
 * lens's index, v at the screen's) is in the `…Read` variables; the others are the real apparatus's.
 * The theory is the law for an apparatus as it should be.
 *
 * Variables: `screenDistance` s (m), `blur` (m), `sharp` 1 once the screen holds a sharp image,
 * `screenImageHeight` (m, signed) — and, fixed by u and f for the run: `imageDistance` v (m),
 * `inverseObjectDistance` 1/u and `inverseImageDistance` 1/v (m⁻¹), `magnification` k,
 * `imageHeight` h′ (m), `focalLength` u·v/(u + v) (m, the lens formula applied to the run's u
 * and v), `distanceSum` u + v (m) and `distanceProduct` u·v (m²).
 */
export const thinLensModel: SimulationModel = {
  id: 'optics.thin-lens',
  inputs: [
    'focalLength',
    'objectDistance',
    'objectHeight',
    'apertureDiameter',
    'screenStart',
    'benchLength',
    'screenSpeed',
  ],
  variables: [
    'screenDistance',
    'blur',
    'sharp',
    'screenImageHeight',
    'imageDistance',
    'inverseObjectDistance',
    'inverseImageDistance',
    'magnification',
    'imageHeight',
    'focalLength',
    'distanceSum',
    'distanceProduct',
    'imageDistanceRead',
    'inverseImageDistanceRead',
    'focalLengthRead',
    'distanceSumRead',
    'distanceProductRead',
    'inverseObjectDistanceRead',
    'imageFootHeight',
  ],
  predictions: [
    'imageDistance',
    'inverseObjectDistance',
    'inverseImageDistance',
    'magnification',
    'imageHeight',
    'focalLength',
    'power',
    'reciprocalSlope',
    'distanceSum',
    'distanceProduct',
    'sharp',
    'screenDistance',
    'blur',
    'screenImageHeight',
    'imageFootHeight',
  ],

  init(inputs, state) {
    refuseInvalid(inputs);
    state.fill(0);
    const u = objectOf(inputs);
    const v = imageDistanceOf(inputs);
    const k = -v / u;
    state[IMAGE] = v;
    state[INVERSE_OBJECT] = 1 / u;
    state[INVERSE_IMAGE] = inverseImageOf(inputs);
    state[MAGNIFICATION] = k;
    state[IMAGE_HEIGHT] = k * (inputs.objectHeight ?? NaN);
    state[FOCAL] = (u * v) / (u + v);
    state[SUM] = u + v;
    state[PRODUCT] = u * v;
    // What the scale says: u at the lens's index, v at the screen's (a real image's only; a
    // virtual one has no screen to read).
    const us = inputs.objectDistance ?? NaN;
    const index = inputs.screenIndex ?? 0;
    const vr = v > 0 ? v + index : v;
    state[IMAGE_READ] = vr;
    state[INVERSE_OBJECT_READ] = 1 / us;
    state[INVERSE_IMAGE_READ] = index === 0 ? inverseImageOf(inputs) : 1 / vr;
    state[FOCAL_READ] = (us * vr) / (us + vr);
    state[SUM_READ] = us + vr;
    state[PRODUCT_READ] = us * vr;
    const s0 = inputs.screenStart ?? NaN;
    placeScreen(state, s0, s0 === v, inputs);
  },

  step(state, dt, inputs) {
    if (searched(state, inputs)) return 0;
    const s = state[SCREEN] ?? 0;
    const v = state[IMAGE] ?? NaN;
    const end = screenEndOf(inputs);
    const stop = v > s && v <= end ? v : end;
    const speed = inputs.screenSpeed ?? NaN;
    const next = s + speed * dt;
    if (next < stop) {
      placeScreen(state, next, false, inputs);
      return dt;
    }
    placeScreen(state, stop, stop === v, inputs);
    return (stop - s) / speed;
  },

  isComplete: searched,

  /**
   * The theory, in closed form: v, 1/u, 1/v, k, h′, u + v and u·v from the lens formula; the
   * lens's f and power 1/f (m⁻¹); −1, the slope of 1/v against 1/u (whose intercept is 1/f);
   * where the screen stops — at v when s₀ ≤ v ≤ L − u (a sharp image), else at the end of the
   * bench, with the blur and the image's height there.
   */
  predict(setUp) {
    refuseInvalid(setUp);
    // The law for an apparatus as it should be, whatever the setup (Phase N8d): the comparison
    // shows how far a misplaced slide, screen or lens put the run off.
    const inputs: Inputs = { ...setUp, objectShift: 0, screenIndex: 0, lensHeight: 0 };
    const u = inputs.objectDistance ?? NaN;
    const f = inputs.focalLength ?? NaN;
    const h = inputs.objectHeight ?? NaN;
    const v = imageDistanceOf(inputs);
    const end = screenEndOf(inputs);
    const sharp = v >= (inputs.screenStart ?? NaN) && v <= end;
    const screen = sharp ? v : end;
    return {
      imageDistance: v,
      inverseObjectDistance: 1 / u,
      inverseImageDistance: inverseImageOf(inputs),
      magnification: -v / u,
      imageHeight: (-v / u) * h,
      focalLength: f,
      power: 1 / f,
      reciprocalSlope: -1,
      distanceSum: u + v,
      distanceProduct: u * v,
      sharp: sharp ? 1 : 0,
      screenDistance: screen,
      blur: blurAt(screen, sharp, inputs),
      screenImageHeight: (-h * screen) / u,
      // The arrow's foot is on the axis, and so is its image (a lens centred on the axis).
      imageFootHeight: 0,
    };
  },
};
