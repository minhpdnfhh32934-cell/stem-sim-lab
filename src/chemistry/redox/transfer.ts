import { hops } from '../electrons';
import type { Change } from './redox';

export interface AtomNow {
  el: string;
  /** Its oxidation number, by the electrons it has given or taken so far. */
  now: number;
  /** Electrons it gives or takes in all. */
  share: number;
}

/**
 * The atoms of the balanced equation that change, at `u` of the way (0…1): every electron belongs to
 * one giver and one taker, so what has been given is taken or on the way at every moment.
 */
export function transferAt(
  changes: { oxidised: readonly Change[]; reduced: readonly Change[]; electrons: number },
  u: number,
): {
  givers: AtomNow[];
  takers: AtomNow[];
  electrons: { from: number; fromSlot: number; to: number; toSlot: number; at: number }[];
} {
  const atoms = (list: readonly Change[]): AtomNow[] =>
    list.flatMap((c) =>
      Array.from({ length: c.atoms }, () => ({
        el: c.el,
        now: c.from,
        share: Math.abs(c.to - c.from),
      })),
    );
  const slots = (list: readonly AtomNow[]) =>
    list.flatMap((a, i) => Array.from({ length: a.share }, (_, slot) => ({ i, slot })));
  const givers = atoms(changes.oxidised);
  const takers = atoms(changes.reduced);
  const [out, into] = [slots(givers), slots(takers)];
  const electrons = hops(changes.electrons, u).map((at, k) => ({
    from: out[k]?.i ?? 0,
    fromSlot: out[k]?.slot ?? 0,
    to: into[k]?.i ?? 0,
    toSlot: into[k]?.slot ?? 0,
    at,
  }));
  for (const e of electrons) {
    const [g, t] = [givers[e.from], takers[e.to]];
    if (g && e.at > 0) g.now += 1;
    if (t && e.at >= 1) t.now -= 1;
  }
  return { givers, takers, electrons };
}
