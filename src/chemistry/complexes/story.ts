/**
 * Ligands that change places around the central atom (#495): the new ones come from the left, the
 * old ones leave to the right, as the equation is read. Only their numbers are the book's; the
 * flat ring is no geometry and the order no mechanism.
 */
import { ease, lerp } from '@/biology/division/division3d/math';
import { storyClock } from '@/biology/storyClock';
import type { StoryStep } from '@/biology/view3d/primitives/story';
import { step } from '../common';
import { L } from './card';
import { complex, SUBSTITUTIONS, type Complex } from './model';
import { useComplexReactionStore, type ComplexReactionState } from './store';

/** The Cu²⁺ experiments of tr. 138–139, in order. */
export const CU_STEPS = [
  { id: 'cu_h2o_6', how: L('Dung dịch CuSO₄', 'CuSO₄ solution') },
  { id: 'cu_oh_2_h2o_4', how: L('Nhỏ vài giọt dung dịch NH₃', 'A few drops of NH₃') },
  { id: 'cu_nh3_4_h2o_2', how: L('Nhỏ dung dịch NH₃ đến dư', 'NH₃ until in excess') },
] as const;

const each = (c: Complex) =>
  c.ligands.flatMap((l) => Array.from({ length: l.count }, () => l.ligand));

/** The next complex's ligands place by place: one that both have stays where it is. */
function follow(ring: readonly string[], next: Complex): string[] {
  const left = each(next);
  if (left.length !== ring.length) return left;
  const kept = ring.map((l) => {
    const j = left.indexOf(l);
    return j < 0 ? null : (left.splice(j, 1)[0] ?? null);
  });
  return kept.map((l) => l ?? left.shift() ?? '');
}

/** The complexes of the open part, first to last. */
export const shownComplexes = ({
  tab,
  substitution,
}: Pick<ComplexReactionState, 'tab' | 'substitution'>): Complex[] => {
  const s = SUBSTITUTIONS.find((x) => x.id === substitution);
  if (tab === 'signs' || !s) return CU_STEPS.map((x) => complex(x.id));
  return [complex(s.before), complex(s.after)];
};

export const complexStory = (s: Pick<ComplexReactionState, 'tab'>): readonly StoryStep[] =>
  s.tab === 'signs'
    ? CU_STEPS.slice(1).map((x) => step(5, x.how))
    : [step(5, L('Phối tử mới thế phối tử cũ', 'New ligands replace the old'))];

/**
 * Which complex of the row is whole at `course` (null: none, its ligands are changing). A ligand is
 * bound for the first quarter of a step (an old one) or the last (a new one), see `ligandsAt`.
 */
export function complexAt(course: number | null, count: number): number | null {
  if (course === null) return count - 1;
  const k = Math.min(count - 2, Math.floor(course));
  const u = course - k;
  return u < 0.25 ? k : u > 0.75 ? k + 1 : null;
}

export const RING = { width: 360, height: 156, x: 180, y: 78, r: 52, side: 26, gap: 25 } as const;

export interface Ligand {
  ligand: string;
  x: number;
  y: number;
  bound: boolean;
}

/** Every ligand on the picture at `course`. */
export function ligandsAt(row: readonly Complex[], course: number | null): Ligand[] {
  const rings: string[][] = [];
  for (const c of row) rings.push(rings.length ? follow(rings.at(-1) ?? [], c) : each(c));
  const last = rings.length - 2;
  const k = course === null ? last : Math.min(last, Math.max(0, Math.floor(course)));
  const u = course === null ? 1 : Math.min(1, course - k);
  const [old, next] = [rings[k] ?? [], rings[k + 1] ?? []];
  const slot = (i: number, n: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { x: RING.x + RING.r * Math.cos(a), y: RING.y + RING.r * Math.sin(a) };
  };
  const stays = (i: number) => old.length === next.length && old[i] === next[i];
  const queue = (ring: readonly string[]) => ring.map((_, i) => i).filter((i) => !stays(i));
  const move = (ring: readonly string[], x: number, away: number): Ligand[] => {
    const q = queue(ring);
    return q.map((i, j) => {
      const at = slot(i, ring.length);
      return {
        ligand: ring[i] ?? '',
        x: lerp(at.x, x, away),
        y: lerp(at.y, RING.y + (j - (q.length - 1) / 2) * RING.gap, away),
        bound: away < 0.5,
      };
    });
  };
  return [
    ...old.flatMap((ligand, i) =>
      stays(i) ? [{ ligand, ...slot(i, old.length), bound: true }] : [],
    ),
    ...move(old, RING.width - RING.side, ease(Math.min(1, 2 * u))),
    ...move(next, RING.side, 1 - ease(Math.max(0, 2 * u - 1))),
  ];
}

export const complexReactionClock = storyClock<ComplexReactionState>(
  useComplexReactionStore,
  complexStory,
  ({ course = null }) => {
    useComplexReactionStore.setState({ course });
  },
);
