import type { SetupStep } from '../../simulation/experiment';

/**
 * The one fit API (Phase N8a, docs/phase-n8-real-lab.md §"N8a as built"), pure: whether a held
 * piece offered at a socket (a mount of the apparatus or of a piece on it) goes on there, and how —
 * right, or fitted WRONG (a wrong socket it physically fits, or the wrong way round) — or why it is
 * refused; and which finishing actions it still needs once it is on. Used for E at the aim and for
 * the assembly view's click alike (both are a `PieceRequested` `attach`); the StationSystem keeps
 * the state (entity states `mount`, `fit`, `fit.turn`, `finish`) and decides with these.
 *
 * Only a step with `fit` data is fitted in detail; every other step keeps the Phase N fit (the
 * step's mount, any heading, nothing to finish).
 */

export type FitData = NonNullable<SetupStep['fit']>;
export type FinishAction = FitData['finish'][number];
export type Orient = FitData['orient'];

/** What a wrong fit got wrong: its place (a socket it physically fits) or its heading. */
export type FitMistake = 'socket' | 'turned';

/** Why a piece cannot go on: that socket does not take it, or it does not go in turned so. */
export type FitRefusal = 'socket' | 'across' | 'keyed';

export type FitVerdict =
  | {
      readonly ok: true;
      /** Null: fitted right. */
      readonly mistake: FitMistake | null;
      /** The quarter turns (0–3) from its right heading it sits at on the mount. */
      readonly quarter: number;
    }
  | { readonly ok: false; readonly why: FitRefusal };

/** Entity state of a fitted piece: '' fitted right (or not fitted), else its `FitMistake`. */
export const FIT_KEY = 'fit';
/** Entity state of a fitted piece: the quarter turns (0–3) it sits at from its right heading. */
export const FIT_TURN_KEY = 'fit.turn';
/** Entity state of a fitted piece: how many of its finishing actions are done (in order). */
export const FINISH_KEY = 'finish';
/**
 * Entity state of a fitted piece (Phase N8b): which of its finishing actions were done the wrong
 * way (`FinishAction.wrong`), as bits (action i: 2^i); 0 or absent none.
 */
export const FINISH_WRONG_KEY = 'finish.wrong';

const QUARTER = Math.PI / 2;

/**
 * The nearest quarter turn (0–3) of a heading `rad` (any sign, any size): 0 within 45° of none,
 * 1 a quarter turn anticlockwise seen from above, 2 half a turn, 3 a quarter clockwise.
 */
export function quarterOf(rad: number): number {
  const q = Math.round(rad / QUARTER) % 4;
  return (q + 4) % 4;
}

/**
 * How a heading `quarter` turns off its right one counts for `orient`: right, fitted wrong (the
 * wrong way round), or refused (it does not go in turned so).
 */
export function orientVerdict(
  orient: Orient,
  quarter: number,
): 'right' | 'wrong' | 'across' | 'keyed' {
  const q = ((quarter % 4) + 4) % 4;
  switch (orient) {
    case 'any':
      return 'right';
    case 'free':
      return q === 0 ? 'right' : 'wrong';
    case 'reversible':
      return q === 0 ? 'right' : q === 2 ? 'wrong' : 'across';
    case 'symmetric':
      return q === 0 || q === 2 ? 'right' : 'across';
    case 'keyed':
      return q === 0 ? 'right' : 'keyed';
  }
}

/** What a piece is offered at: the socket, whether it is the piece's own, whether it takes it. */
export interface FitOffer {
  /** The mount offered at (the one aimed at, or the step's own when none is). */
  readonly socket: string;
  /** The step's own mount: the piece's place. */
  readonly own: string;
  /**
   * The heading (rad) of the piece about the vertical relative to its holder's, as the hand holds
   * it now (the wheel turns it): 0 when it would sit as the holder's frame is turned.
   */
  readonly relativeYaw: number;
}

/**
 * The verdict for a piece offered as `offer` under its step's `fit`: refused when its socket
 * neither is its own nor is one it physically goes on (`alsoFits`), or when its heading does not go
 * in (`orient`); else fitted, wrong at a socket that is not its own (whatever its heading), wrong
 * turned the wrong way round, else right.
 */
export function fitVerdict(fit: FitData, offer: FitOffer): FitVerdict {
  const own = offer.socket === offer.own;
  if (!own && !fit.alsoFits.includes(offer.socket)) return { ok: false, why: 'socket' };
  const quarter = quarterOf(offer.relativeYaw - (fit.yaw * Math.PI) / 180);
  const turned = orientVerdict(fit.orient, quarter);
  if (turned === 'across' || turned === 'keyed') return { ok: false, why: turned };
  const mistake: FitMistake | null = !own ? 'socket' : turned === 'wrong' ? 'turned' : null;
  return { ok: true, mistake, quarter };
}

/** The finishing action a piece still needs after `done` of them, or null when it is finished. */
export function nextFinish(fit: FitData | undefined, done: number): FinishAction | null {
  if (!fit) return null;
  return fit.finish[Math.max(0, Math.floor(done))] ?? null;
}

/** How many finishing actions are left after `done` of them (0: finished, or none needed). */
export function finishLeft(fit: FitData | undefined, done: number): number {
  return fit ? Math.max(0, fit.finish.length - Math.max(0, Math.floor(done))) : 0;
}

/** A heading difference (rad) brought into (−π, π]. */
export function wrapAngle(rad: number): number {
  const turn = 2 * Math.PI;
  let a = rad % turn;
  if (a <= -Math.PI) a += turn;
  else if (a > Math.PI) a -= turn;
  return a;
}
