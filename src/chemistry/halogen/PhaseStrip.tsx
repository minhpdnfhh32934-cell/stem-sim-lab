import { sweepRange, type Points } from '../temperature';

/**
 * One substance on its lesson's temperature axis: solid, liquid and gas from its own recorded
 * points (without a melting point: not boiled, boiled), and the line at t°.
 */
export function PhaseStrip({
  t,
  marks,
  of: { mp_C, bp_C },
}: {
  t: number;
  marks: readonly number[];
  of: Points & { bp_C: number };
}) {
  const { from, to } = sweepRange(marks);
  const left = (v: number) => ({ left: `${String((100 * (v - from)) / (to - from))}%` });
  return (
    <span className="hal-strip" aria-hidden="true">
      <span className="hal-strip__liquid" style={left(mp_C ?? from)} />
      <span className="hal-strip__gas" style={left(bp_C)} />
      <span className="hal-strip__line" style={left(t)} />
    </span>
  );
}
