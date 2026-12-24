import type { LocalizedText } from '@/core/data/dataset';
import type { Params } from '../types';

/** Smallest and largest value (SI) of each parameter: its slider's ends. */
export type Limits<K extends string> = Readonly<Record<K, readonly [number, number]>>;

const inside = (value: number, [min, max]: readonly [number, number]) =>
  value >= min - 1e-9 && value <= max + 1e-9;

/**
 * The scene's parameters, a default in place of a missing or impossible value (an edited file): the
 * picture and the engine never meet one. `outside` then tells the learner, and nothing is run.
 */
export function readInside<K extends string>(
  params: Params,
  defaults: Readonly<Record<K, number>>,
  limits: Limits<K>,
): Record<K, number> {
  const read = { ...defaults } as Record<K, number>;
  for (const key of Object.keys(limits) as K[]) {
    const value = params[key];
    if (value !== undefined && inside(value, limits[key])) read[key] = value;
  }
  return read;
}

export function outside<K extends string>(params: Params, limits: Limits<K>): boolean {
  return (Object.keys(limits) as K[]).some((key) => {
    const value = params[key];
    return value !== undefined && !inside(value, limits[key]);
  });
}

export const OUTSIDE_LIMITS: LocalizedText = {
  vi: 'Có thông số nằm ngoài khoảng của thanh trượt. Hãy kéo thanh trượt đó về trong khoảng.',
  en: 'A parameter is outside the range of its slider. Drag that slider back into its range.',
};
