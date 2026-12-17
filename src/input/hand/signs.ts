import model from '@data/hand_sign_model.json';
import type { HandPose, Point3 } from './types';

/**
 * The 20 joints as seen from the wrist, over their own size: where in the picture the hand is, how
 * near, and which hand it is do not matter. `features` of scripts/gestures/hand_signs.py.
 */
function signFeatures(image: readonly Point3[], aspect: number): number[] | null {
  const wrist = image[0];
  if (!wrist || image.length !== 21) return null;
  const flat = image.slice(1).flatMap((p) => [(p.x - wrist.x) * aspect, p.y - wrist.y]);
  const size = Math.sqrt(flat.reduce((sum, v) => sum + v * v, 0) / 20);
  return size > 1e-9 && Number.isFinite(size) ? flat.map((v) => v / size) : null;
}

/** How likely each of `model.poses` is; null for joints that cannot be read. */
export function signChances(image: readonly Point3[], aspect: number): number[] | null {
  const input = signFeatures(image, aspect);
  if (!input) return null;
  const scores = model.layers.reduce(
    (values, { w, b }, layer) =>
      w.map((row, i) => {
        const sum = row.reduce((s, weight, j) => s + weight * (values[j] ?? 0), b[i] ?? 0);
        return layer < model.layers.length - 1 ? Math.max(0, sum) : sum;
      }),
    input,
  );
  const top = Math.max(...scores);
  const parts = scores.map((v) => Math.exp(v - top));
  const all = parts.reduce((sum, v) => sum + v, 0);
  return parts.map((v) => v / all);
}

/**
 * The sign a hand shows, read by a small network trained on the hands of 52 239 people (HaGRIDv2,
 * docs/HAND_SIGNS.md); null when it is not sure, as with a hand half out of the picture. For the
 * game's signs only: the lessons' pointer keeps `grasp.ts`, and `classifyHand` stays the rule our own
 * recordings are scored against.
 */
export function signOf(image: readonly Point3[], aspect: number): HandPose | null {
  const chances = signChances(image, aspect);
  if (!chances) return null;
  const best = Math.max(...chances);
  return best >= model.sure ? (model.poses[chances.indexOf(best)] as HandPose) : null;
}
