import { HAND, type HandFrame } from './types';

/** How many hands the tracker looks for: the lessons use both, the recording page one. */
export type HandCount = 1 | 2;

/** The hand of each pointer in this frame. */
export type AssignedHands = [HandFrame | null, HandFrame | null];

type Label = HandFrame['handedness'];

/** What is known of a pointer's hand. */
interface Known {
  /** Where its wrist was last seen, in picture widths. */
  x: number;
  y: number;
  label: Label;
  /** Frames in a row in which MediaPipe gave it the other label. */
  doubts: number;
  inView: boolean;
}

/** What another left / right label counts for with two hands in view, in picture widths. */
const LABEL_COST = 0.3;
/** Farther than a hand usually moves between two frames (about 0.15 picture widths). */
const STRIDE = 0.18;
/** MediaPipe gets a label wrong now and then: it is believed after this many frames. */
const BELIEVED = 3;
/** More than any distance: a hidden hand comes back by its label, not by its place. */
const OTHER_HAND = 20;

const opposite = (label: Label): Label => (label === 'Left' ? 'Right' : 'Left');

/**
 * Keeps each hand on its own pointer from frame to frame. MediaPipe's order can swap between two
 * frames, and a swap would hand a held body over to the other hand. A hand in view is followed by
 * its place; the label decides when two hands are close (crossing), when a hand comes back, and
 * when it stays different. A pointer that turns out to have the wrong hand, or a hand with
 * the wrong label, is empty for one frame: what another hand held is let go.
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
    /** How badly a hand fits a pointer, another label counting for `label` while in view. */
    const cost = (hand: HandFrame, k: Known | null, label: number) => {
      if (!k) return 0;
      return gap(hand, k) + (k.label === hand.handedness ? 0 : k.inView ? label : OTHER_HAND);
    };

    /** The pointer of the only hand in view. */
    const lone = (hand: HandFrame): 0 | 1 => {
      const near = ([0, 1] as const)
        .filter((i) => known[i]?.inView && gap(hand, known[i]) <= STRIDE)
        .sort((i, j) => cost(hand, known[i], STRIDE) - cost(hand, known[j], STRIDE))[0];
      const k = near === undefined ? null : known[near];
      if (near !== undefined && k) {
        const far = near === 0 ? 1 : 0;
        // The hidden hand took this one's place.
        const other = known[far]?.label === hand.handedness && k.label !== hand.handedness;
        return other && k.doubts + 1 >= BELIEVED ? far : near;
      }
      // A jump, or a hand that comes back: the pointer of its label, else one that has no hand.
      const fit = (i: 0 | 1) => (known[i] ? cost(hand, known[i], OTHER_HAND) : OTHER_HAND / 2);
      return fit(1) < fit(0) ? 1 : 0;
    };

    const [a, b] = hands;
    let got: AssignedHands = [null, null];
    const wrong = [false, false];
    if (a && b) {
      // A pointer whose last label was the other one may have the wrong hand: the label decides.
      const fit = (hand: HandFrame, i: 0 | 1) =>
        cost(hand, known[i], known[i]?.doubts ? OTHER_HAND : LABEL_COST);
      const kept = fit(a, 0) + fit(b, 1);
      const swapped = fit(b, 0) + fit(a, 1);
      got = swapped < kept ? [b, a] : [a, b];
      for (const i of [0, 1] as const) {
        const k = known[i];
        const [mine, other] = got[i] === a ? [a, b] : [b, a];
        if (k?.inView && k.doubts) wrong[i] = gap(other, k) < gap(mine, k);
      }
    } else if (a) got = lone(a) === 0 ? [a, null] : [null, a];

    // Two hands with the same label: one is wrong, so neither says anything new.
    const unclear = a && b && a.handedness === b.handedness;
    const before = [known[0]?.label, known[1]?.label] as const;
    for (const i of [0, 1] as const) {
      const hand = got[i];
      const k = known[i];
      if (!hand) {
        if (k) k.inView = false;
        continue;
      }
      const seen = { ...at(hand), inView: true };
      const label = hand.handedness;
      const other = before[i === 0 ? 1 : 0];
      if (!k?.inView) {
        known[i] = unclear
          ? { ...seen, label: k?.label ?? (other ? opposite(other) : label), doubts: 0 }
          : { ...seen, label, doubts: 0 };
      } else if (unclear) known[i] = { ...k, ...seen };
      else if (k.label === label) known[i] = { ...k, ...seen, doubts: 0 };
      else if (k.doubts + 1 >= BELIEVED) {
        // Empty now, so the next hand comes to it by its label.
        known[i] = { ...seen, label, doubts: 0, inView: false };
        wrong[i] = true;
      } else known[i] = { ...k, ...seen, doubts: k.doubts + 1 };
    }
    // Never two pointers for the same side: clear labels of two hands settle it.
    if (a && b && !unclear && known[0]?.label === known[1]?.label) {
      for (const i of [0, 1] as const) {
        const k = known[i];
        if (k && got[i]) known[i] = { ...k, label: got[i].handedness, doubts: 0 };
      }
    }
    return [wrong[0] ? null : got[0], wrong[1] ? null : got[1]];
  };
}
