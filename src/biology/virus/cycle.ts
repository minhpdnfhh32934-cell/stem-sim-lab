/**
 * The little picture of the five stages (pure): where the parts of a virus without an envelope are
 * at a place in them. Only what the lesson's text says happens (`STAGE_TEXT`, the bacteriophage):
 * it attaches, injects its DNA and leaves its coat outside, is copied, the cores go into the coats
 * and the new viruses leave. Places, the number of copies and the pace are illustration.
 */
export type Point = readonly [number, number];

/** The host cell (x, y, width, height), its receptor on top, and the picture around it. */
export const PICTURE = [240, 126] as const;
export const HOST = { x: 16, y: 42, w: 208, h: 80 } as const;
/** A virus's radius. */
export const R = 11;
const LANDED: Point = [120, HOST.y - R];
const INSIDE: Point = [120, 62];
/** Where the copies are made, a core above its coat, and where the new viruses go. */
const LANES = [50, 97, 143, 190] as const;
const OUT = [28, 72, 168, 212] as const;
const CORE_Y = 62;
const COAT_Y = 97;
const WHOLE_Y = 80;

const smooth = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};
const mix = (a: Point, b: Point, u: number): Point => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
];

export interface Cycle {
  /** The coat of the virus that came; its core is one of `cores` until the copies are made. */
  coat: Point;
  cores: Point[];
  /** The new coats and how far they are built (0 … 1). */
  coats: { at: Point; built: number }[];
}

export function cycleAt(at: number): Cycle {
  // Each stage ends a little before the next one begins: the picture rests on what it did.
  const [lands, injects, copies, packs, leaves] = [0, 1, 2, 3, 4].map((i) =>
    smooth((at - i) / 0.75),
  ) as [number, number, number, number, number];
  const coat = mix([40, R + 3], LANDED, lands);
  const packed = (k: number): Point => mix([LANES[k] ?? 0, WHOLE_Y], [OUT[k] ?? 0, R + 3], leaves);
  return {
    coat,
    cores:
      copies === 0
        ? [injects === 0 ? coat : mix(LANDED, INSIDE, injects)]
        : LANES.map((x, k) => mix(mix(INSIDE, [x, CORE_Y], copies), packed(k), packs)),
    coats: LANES.map((x, k) => ({ at: mix([x, COAT_Y], packed(k), packs), built: copies })),
  };
}
