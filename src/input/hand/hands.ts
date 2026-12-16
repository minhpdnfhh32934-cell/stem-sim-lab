import { HAND, type HandFrame } from './types';

/** How many hands the tracker looks for: the lessons use both, the recording page one. */
export type HandCount = 1 | 2;

/** The hand of each pointer in this frame. */
export type AssignedHands = [HandFrame | null, HandFrame | null];

/** What is known of a pointer's hand. */
interface Known {
  /** Where its wrist was last seen, in picture widths. */
  x: number;
  y: number;
  label: HandFrame['handedness'];
  /** Frames in a row in which MediaPipe gave it the other label. */
  doubts: number;
  inView: boolean;
}

/** What another left / right label counts for with two hands in view, in picture widths. */
const LABEL_COST = 0.3;
/** Farther than a hand usually moves between two frames (about 0.15 picture widths). */
const STRIDE = 0.18;
/** MediaPipe gets a label wrong now and then: another one is believed after this many frames. */
const BELIEVED = 3;

/**
 * Keeps each hand on its own pointer from frame to frame. MediaPipe's order can swap between two
 * frames, and a swap would hand a held body over to the other hand. A hand in view is followed by
 * its place; the label decides when two hands are close (crossing), when a hand comes back, and
 * when it stays different.
 */
export function createHandMatcher(): (
  hands: readonly HandFrame[],
  aspect: number,
) => AssignedHands {
  const known: [Known | null, Known | null] = [null, null];

  return (hands, aspect) => {
    const at = (hand: HandFrame) => ({
      x: hand.image[HAND.WRIST]?.x ?? 0,
      y: (hand.image[HAND.WRIST]?.y ?? 0) / aspect,
    });
    const gap = (hand: HandFrame, k: Known) => Math.hypot(at(hand).x - k.x, at(hand).y - k.y);
    /** How badly a hand fits a pointer, another label counting for `label`. */
    const cost = (hand: HandFrame, i: 0 | 1, label: number) => {
      const k = known[i];
      return k ? gap(hand, k) + (k.label === hand.handedness ? 0 : label) : 0;
    };

    /** The pointer of the only hand in view. */
    const lone = (hand: HandFrame): 0 | 1 => {
      const near = ([0, 1] as const)
        .filter((i) => known[i]?.inView && gap(hand, known[i]) <= STRIDE)
        .sort((i, j) => cost(hand, i, STRIDE) - cost(hand, j, STRIDE))[0];
      if (near !== undefined) {
        const k = known[near];
        const far = near === 0 ? 1 : 0;
        // The hidden hand took this one's place. If no pointer has that label, this one was
        // wrong from the start: it is only corrected, below.
        const other =
          k?.label !== hand.handedness &&
          known[far]?.label === hand.handedness &&
          (k?.doubts ?? 0) + 1 >= BELIEVED;
        return other ? far : near;
      }
      // A jump, or a hand that comes back: the pointer of its label, else one that has no hand.
      const fit = (i: 0 | 1) => {
        const k = known[i];
        if (!k) return 10;
        return gap(hand, k) + (k.label === hand.handedness ? 0 : 20);
      };
      return fit(1) < fit(0) ? 1 : 0;
    };

    const [a, b] = hands;
    let got: AssignedHands = [null, null];
    if (a && b) {
      const kept = cost(a, 0, LABEL_COST) + cost(b, 1, LABEL_COST);
      const swapped = cost(b, 0, LABEL_COST) + cost(a, 1, LABEL_COST);
      got = swapped < kept ? [b, a] : [a, b];
    } else if (a) got = lone(a) === 0 ? [a, null] : [null, a];

    for (const i of [0, 1] as const) {
      const hand = got[i];
      const k = known[i];
      if (!hand) {
        if (k) k.inView = false;
        continue;
      }
      const doubts = k && k.label !== hand.handedness ? k.doubts + 1 : 0;
      const label = k && doubts < BELIEVED ? k.label : hand.handedness;
      known[i] = {
        ...at(hand),
        label,
        doubts: label === hand.handedness ? 0 : doubts,
        inView: true,
      };
    }
    return got;
  };
}
