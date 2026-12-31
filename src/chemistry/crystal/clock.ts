import { storyClock } from '@/biology/storyClock';
import { gone, type StoryStep } from '@/biology/view3d/primitives/story';
import { L, step } from '../common';
import { shareText } from './count';
import { countTerms, unitCell, type CrystalId, type SiteKind } from './lattice';
import { useCrystalStore } from './store';

/** Where a particle with this share of itself in the cell sits. */
const PLACE: Record<string, [vi: string, en: string]> = {
  '1/8': ['ở đỉnh', 'at the corners'],
  '1/6': ['ở đỉnh', 'at the corners'],
  '1/4': ['ở giữa cạnh', 'on the edges'],
  '1/2': ['ở tâm mặt', 'on the faces'],
  '1': ['ở trong ô', 'inside'],
};
const WHO: Record<SiteKind, [vi: string, en: string]> = {
  M: ['Hạt', 'Those'],
  Na: ['Na⁺', 'Na⁺'],
  Cl: ['Cl⁻', 'Cl⁻'],
};

/** One step for each term of the count, then the parts outside the cell are cut away. */
export function crystalStory(id: CrystalId): readonly StoryStep[] {
  const terms = countTerms(unitCell(id)).map((t) => {
    const share = shareText(t.share);
    const [vi, en] = PLACE[share] ?? ['', ''];
    return step(3, L(`${WHO[t.kind][0]} ${vi}: góp ${share}`, `${WHO[t.kind][1]} ${en}: ${share}`));
  });
  return [...terms, step(3.5, L('Cắt bỏ phần ngoài ô', 'Cut to the cell'))];
}

/** How many sites are there at a place in the story, and how far the cutting has gone. */
export function crystalAt(id: CrystalId, course: number | null): { shown: number; cut: number } {
  const terms = countTerms(unitCell(id));
  return {
    shown: terms.reduce((n, t, i) => n + t.sites * gone(course, i), 0),
    cut: gone(course, terms.length),
  };
}

export const crystalClock = storyClock(
  useCrystalStore,
  (s) => crystalStory(s.id),
  ({ course = null }) => {
    useCrystalStore.setState({ course });
  },
);
