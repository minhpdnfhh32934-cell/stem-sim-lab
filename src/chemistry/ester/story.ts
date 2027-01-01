/**
 * The three reactions of an ester as groups of atoms that change partners (#495): the bond between
 * the C of C=O and its O is cut or made, as in the mechanisms the reaction library records for
 * ethyl acetate. Every group is a piece of the equation's own formulas.
 */
import { ease, lerp } from '@/biology/division/division3d/math';
import { storyClock } from '@/biology/storyClock';
import type { StoryStep } from '@/biology/view3d/primitives/story';
import { step } from '../common';
import { formatFormula } from '../formula';
import { L } from './card';
import type { Ester } from './model';
import { useEsterStore, type EsterState } from './store';

/** In the order of the page. */
export const RUNS = ['acid', 'base', 'esterification'] as const;
export type Run = (typeof RUNS)[number];

export interface Groups {
  pieces: readonly string[];
  /** The substances of each side, as lists of pieces. */
  before: readonly (readonly number[])[];
  after: readonly (readonly number[])[];
}

export function groupsOf(e: Ester, run: Run): Groups {
  const [acyl, alkoxy] = [`${e.acyl.condensed}CO`, `O${e.alkyl.condensed}`];
  if (run === 'base')
    return {
      pieces: [acyl, alkoxy, 'Na', 'O', 'H'],
      before: [
        [0, 1],
        [2, 3, 4],
      ],
      after: [
        [0, 3, 2],
        [4, 1],
      ],
    };
  const ester = [
    [0, 1],
    [2, 3],
  ];
  const acid = [
    [0, 3],
    [2, 1],
  ];
  return {
    pieces: [acyl, alkoxy, 'H', 'OH'],
    before: run === 'acid' ? ester : acid,
    after: run === 'acid' ? acid : ester,
  };
}

export const ROW = { height: 46, box: 24, gap: 34 } as const;
const widthOf = (piece: string) => 9 * formatFormula(piece).length + 14;

/** Each piece's box at `u` (0…1): a substance's pieces touch, substances stand apart. */
export function boxesAt({ pieces, before, after }: Groups, u: number) {
  const lay = (side: Groups['before']) => {
    const at: number[] = [];
    let x = 2;
    for (const substance of side) {
      for (const i of substance) {
        at[i] = x;
        x += widthOf(pieces[i] ?? '');
      }
      x += ROW.gap;
    }
    return at;
  };
  const [from, to] = [lay(before), lay(after)];
  return pieces.map((piece, i) => {
    const [a, b] = [from[i] ?? 0, to[i] ?? 0];
    // To the right over the others, to the left under them.
    const lift = Math.sign(a - b) * 10 * Math.sin(Math.PI * ease(u));
    return {
      piece,
      x: lerp(a, b, ease(u)),
      y: (ROW.height - ROW.box) / 2 + lift,
      width: widthOf(piece),
    };
  });
}

const STEPS: readonly StoryStep[] = [
  step(4, L('Thủy phân trong acid', 'Hydrolysis in acid')),
  step(4, L('Thủy phân trong base', 'Hydrolysis by a base')),
  step(4, L('Ester hóa', 'Esterification')),
];

export const esterStory = ({ tab }: Pick<EsterState, 'tab'>) =>
  tab === 'reactions' ? STEPS : null;

export const esterClock = storyClock<EsterState>(useEsterStore, esterStory, ({ course = null }) => {
  useEsterStore.setState({ course });
});
