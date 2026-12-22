import { sameHand, sameShape } from './convert';
import { type AssignedHand, HAND, type HandFrame } from './types';

/** How many hands the tracker looks for: the lessons use both, the recording page one. */
export type HandCount = 1 | 2;

type Label = HandFrame['handedness'];

/** What is known of a pointer's hand. */
interface Known {
  /** Where its wrist was last seen, in picture widths. */
  x: number;
  y: number;
  /** The hand itself then: joint by joint it tells more than a label. */
  hand: HandFrame;
  /** Frames since then: 0 while in view. */
  gone: number;
  label: Label;
  /** Frames in a row in which the same hand got the other label. */
  turned: number;
  /** Seen near by with that label in two frames in a row: a first label may be wrong. */
  confirmed: boolean;
  /** Frames in which MediaPipe gave it the other label; `STEADY` frames without one clear them. */
  doubts: number;
  /** Frames in a row, near its place, in which it was not given the other label. */
  steady: number;
  inView: boolean;
}

/**
 * Farther than a hand usually moves between two frames (about 0.15 picture widths). Another label
 * counts for as much, so it decides between two matches only where the hands are close.
 */
const STRIDE = 0.18;
/** MediaPipe gets a label wrong now and then: it is believed after this many frames. */
const BELIEVED = 3;
/** Frames without the other label after which a pointer's hand is no longer in doubt. */
const STEADY = 2;
/** A hand out of view for longer (frames) is not the one that now comes near its place. */
const RECENT = 8;
/** More than any distance: a hidden hand comes back by its label, not by its place. */
const OTHER_HAND = 20;

const opposite = (label: Label): Label => (label === 'Left' ? 'Right' : 'Left');

/**
 * Keeps each hand on its own pointer from frame to frame. MediaPipe's order can swap between two
 * frames, and a swap would hand a held body over to the other hand. A hand in view is followed by
 * its place; the label decides when two hands are close (crossing), when a hand comes back, and
 * when it stays different: then the pointer is empty for one frame, to let go of what the first
 * hand held. Until it is sure, a hand must not take hold, or the right one would inherit it.
 * A hand whose joints all go on from the frame before, with no other hand near, is the same one
 * whatever its label: MediaPipe's wrong labels come in runs, and each run dropped what was held.
 *
 * `onAnother` is called when pointer `i` no longer stands for the hand it had: what that hand held
 * must be let go, however short the gap between the two.
 *
 * Limit: a hand that moves more than a stride between two frames may be taken for the other one.
 */
export function createHandMatcher(): (
  hands: readonly HandFrame[],
  aspect: number,
  onAnother?: (i: 0 | 1) => void,
) => [AssignedHand | null, AssignedHand | null] {
  const known: [Known | null, Known | null] = [null, null];

  return (hands, aspect, onAnother) => {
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
        return other && (!k.confirmed || k.doubts + 1 >= BELIEVED) ? far : near;
      }
      // A jump, or a hand that comes back: the pointer of its label, else one that has no hand.
      const fit = (i: 0 | 1) => (known[i] ? cost(hand, known[i], OTHER_HAND) : OTHER_HAND / 2);
      return fit(1) < fit(0) ? 1 : 0;
    };

    const [a, b] = hands;
    /**
     * The hand of pointer `i`, joint by joint, or that hand back after a moment out of view. Not
     * one in doubt: its label has to settle that first.
     */
    const goesOn = (hand: HandFrame | null | undefined, i: 0 | 1): boolean => {
      const k = known[i];
      if (!hand || !k || k.doubts) return false;
      if (b) return k.inView && sameHand(k.hand, hand, aspect);
      // The other one may just have gone behind this one's back, or in front of it.
      const other = known[i === 0 ? 1 : 0];
      if (other && other.gone <= RECENT && gap(hand, other) <= 2 * STRIDE) return false;
      if (k.gone > RECENT || (!k.inView && !k.confirmed)) return false;
      const back = !k.inView && k.label === hand.handedness && gap(hand, k) <= STRIDE;
      // In a quick move its joints are elsewhere, but its shape goes on: the other hand mirrors it.
      const moved = k.inView && gap(hand, k) <= STRIDE && sameShape(k.hand, hand, aspect);
      return back || moved || sameHand(k.hand, hand, aspect);
    };
    const keep = goesOn(a, 0) || goesOn(b, 1);
    const swap = goesOn(b, 0) || goesOn(a, 1);
    // Two hands with the same label: one is wrong, so neither says anything new.
    const unclear = a && b && a.handedness === b.handedness;
    const both = a && b && known[0]?.inView && known[1]?.inView;
    let got: [HandFrame | null, HandFrame | null] = [null, null];
    if (a && b) {
      // A hand alone with the other label may be the other hand: now the label decides.
      const fit = (hand: HandFrame, i: 0 | 1) =>
        // Where a hidden hand was says little: the one in view goes first.
        unclear && !known[i]?.inView
          ? 0
          : cost(hand, known[i], !both && known[i]?.doubts ? OTHER_HAND : STRIDE);
      const kept = fit(a, 0) + fit(b, 1);
      const swapped = fit(b, 0) + fit(a, 1);
      // Two hands already in view: if they can only have moved one way, the labels say nothing.
      const near = (hand: HandFrame, i: 0 | 1) => !known[i] || gap(hand, known[i]) <= STRIDE;
      const keeps = near(a, 0) && near(b, 1);
      const swaps = near(b, 0) && near(a, 1);
      got = (both && keeps !== swaps ? swaps : swapped < kept) ? [b, a] : [a, b];
    } else if (a) got = lone(a) === 0 ? [a, null] : [null, a];
    const certain = keep !== swap;
    if (certain) got = keep ? [a ?? null, b ?? null] : [b ?? null, a ?? null];
    const same = [certain && goesOn(got[0], 0), certain && goesOn(got[1], 1)] as const;

    const before = [known[0]?.label, known[1]?.label] as const;
    for (const i of [0, 1] as const) {
      const hand = got[i];
      const k = known[i];
      if (!hand) {
        if (k) {
          k.inView = false;
          k.gone++;
        }
        continue;
      }
      const seen = { ...at(hand), hand, gone: 0, inView: true };
      const label = hand.handedness;
      const other = before[i === 0 ? 1 : 0];
      const fresh = { ...seen, label, turned: 0, confirmed: false, doubts: 0, steady: 0 };
      const another = () => {
        known[i] = fresh;
        onAnother?.(i);
      };
      if (k && same[i]) {
        const turned = unclear || k.label === label ? 0 : k.turned + 1;
        known[i] = {
          ...k,
          ...seen,
          label: turned >= BELIEVED ? label : k.label,
          turned: turned % BELIEVED,
          confirmed: true,
          doubts: 0,
          steady: k.steady + 1,
        };
        continue;
      }
      if (!k?.inView) {
        if (unclear && (k || other))
          known[i] = { ...fresh, label: k?.label ?? (other ? opposite(other) : label) };
        else if (k && k.label !== label) another();
        else known[i] = fresh;
      } else if (unclear || k.label === label) {
        const near = gap(hand, k) <= STRIDE;
        const steady = near ? k.steady + 1 : 0;
        known[i] = {
          ...k,
          ...seen,
          // Two right hands, say: their places alone tell them apart.
          confirmed: unclear ? k.confirmed || (!!both && near) : near,
          doubts: steady >= STEADY ? 0 : k.doubts,
          steady,
        };
      } else if (k.confirmed && k.doubts + 1 < BELIEVED)
        known[i] = { ...k, ...seen, doubts: k.doubts + 1, steady: 0 };
      else if (both) another();
      else {
        // Empty now, so the next hand comes to it by its label.
        another();
        known[i] = { ...fresh, inView: !k.confirmed };
        got[i] = null;
      }
    }
    // Never two pointers for the same side: a clear label of one hand settles both.
    if (a && !unclear && known[0]?.label === known[1]?.label) {
      for (const i of [0, 1] as const) {
        const k = known[i];
        const label = got[i]?.handedness ?? opposite(a.handedness);
        if (k) known[i] = { ...k, label, confirmed: k.confirmed && k.label === label, doubts: 0 };
      }
    }
    const out = (i: 0 | 1) =>
      got[i] ? { hand: got[i], sure: !!known[i]?.confirmed && !known[i].doubts } : null;
    return [out(0), out(1)];
  };
}
