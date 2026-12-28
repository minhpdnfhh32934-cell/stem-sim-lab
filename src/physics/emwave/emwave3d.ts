/**
 * The drawn shape of the electromagnetic wave (pure, no three.js): two wavelengths along +x, E⃗
 * along y and B⃗ along z, in phase and perpendicular to each other and to the direction of
 * travel (SGK Vật lí 11 KNTT Bài 11, tr. 44). The amplitude and the slowed-down motion are
 * illustration; λ and f are the lesson's numbers.
 */
export type Vec3 = [number, number, number];

/** Seconds the drawing takes for one oscillation (slowed down: an illustration). */
export const SHOWN_PERIOD = 2;
/** Wavelengths drawn, their length in the scene and the drawn amplitude (world units). */
export const WAVES = 2;
export const SPAN = 6;
export const AMP = 1.2;

/** x of the point u wavelengths from the start of the drawn part. */
export const xAt = (u: number) => -SPAN / 2 + (u / WAVES) * SPAN;

/** Drawn height of the wave at u wavelengths and phase φ (rad): sin(2πu − φ). */
export const waveAt = (u: number, phase: number) => AMP * Math.sin(2 * Math.PI * u - phase);

/** E⃗ and B⃗ there (drawn vectors). */
export function fieldsAt(u: number, phase: number): { e: Vec3; b: Vec3 } {
  const v = waveAt(u, phase);
  return { e: [0, v, 0], b: [0, 0, v] };
}

/** Wavelengths from the start of the drawn part to its first crest of E (and B), 0…1. */
export const crestAt = (phase: number) => (((0.25 + phase / (2 * Math.PI)) % 1) + 1) % 1;

/** The phase after t periods. */
export const phaseAt = (t: number) => 2 * Math.PI * t;
