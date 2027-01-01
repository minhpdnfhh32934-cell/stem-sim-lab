/** Controls and chips over the drift lesson's 2D and 3D pictures (the same text in both). */
import { Dices } from 'lucide-react';
import { useLocalized } from '@/app/i18n/localized';
import { prefersReducedMotion } from '@/ui/three/availability';
import { L } from '../common';
import { useFmt } from '../fmt';
import { driftClock, useDriftGeneration } from './clock';
import { useDriftRuns } from './driftData';
import { useDrift } from './store';

/** New runs of every population, played from generation 0 (reduced motion: the same generation). */
export function RunAgain() {
  const Lz = useLocalized();
  return (
    <button
      type="button"
      className="btn btn--accent"
      onClick={() => {
        useDrift.setState((s) => ({ seed: s.seed + 1 }));
        if (prefersReducedMotion()) return;
        driftClock.reset();
        driftClock.play(true);
      }}
    >
      <Dices size={15} aria-hidden="true" /> {Lz(L('Chạy lại', 'Run again'))}
    </button>
  );
}

export function DriftChips() {
  const Lz = useLocalized();
  const fmt = useFmt();
  const st = useDrift();
  const runs = useDriftRuns();
  const g = useDriftGeneration();
  const fixed = runs.filter((r) => r[g] === 1).length;
  const lost = runs.filter((r) => r[g] === 0).length;
  return (
    <>
      <RunAgain />
      <span className="chem-chip">
        {Lz(L('Cố định A', 'A fixed'))}: {fixed} · {Lz(L('mất A', 'A lost'))}: {lost} ·{' '}
        {Lz(L('còn đa hình', 'still polymorphic'))}: {runs.length - fixed - lost}
      </span>
      <span className="chem-chip">
        {Lz(
          L('Lí thuyết: xác suất cố định A = p₀ = ', 'Theory: fixation probability of A = p₀ = '),
        )}
        {fmt(st.p0)}
      </span>
    </>
  );
}
