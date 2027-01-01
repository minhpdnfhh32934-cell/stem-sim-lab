/**
 * The structural mutation in 2D: the chromosomes before, and under them the same ones changing into
 * the result, piece by piece along the plan of the 3D view (`change.ts`) seen from the front.
 */
import { gone } from '../view3d/primitives/story';
import { planOf, smooth } from './chromosome3d/change';
import { CHROM_GAP, GENE_W, structure3d } from './chromosome3d/layout';
import type { Structure } from './model';
import { LOWEST, ROW, lowerRow, upperRow, type Placed } from './rows';

/** One size for the four kinds of change: the widest row and a lost piece beside a short one. */
const HALF = 7.6;
const SIZE = GENE_W * 0.92;

function Gene({ gene, at, marked }: { gene: string; at: Placed; marked: boolean }) {
  return (
    <g
      transform={`translate(${at.x.toFixed(3)} ${at.y.toFixed(3)}) scale(${at.scale.toFixed(3)})`}
      opacity={1 - at.fade}
    >
      <rect
        className={marked ? 'chromo__gene chromo__gene--moved' : 'chromo__gene'}
        x={-SIZE / 2}
        y={-SIZE / 2}
        width={SIZE}
        height={SIZE}
        rx={0.18}
        transform={`rotate(${at.turn.toFixed(1)})`}
      />
      <text dy="0.35em">{gene}</text>
    </g>
  );
}

export function ChromosomePicture({
  structure,
  course,
  label,
}: {
  structure: Structure;
  course: number | null;
  label: string;
}) {
  const d = structure3d(structure);
  const plan = planOf(structure);
  const changed = new Set(plan.pieces.filter((p) => p.role !== 'still').map((p) => p.gene));
  const pieces = lowerRow(structure, course);
  const cut = Math.sin(Math.PI * gone(course, 0));
  const linked = smooth(gone(course, 3) / 0.6);
  // Pieces on the move are drawn last, over the ones that stay.
  const order = [...pieces].sort((a, b) => Number(a.role !== 'still') - Number(b.role !== 'still'));
  return (
    <svg
      className="chromo"
      viewBox={`${String(-HALF)} -0.8 ${String(2 * HALF)} ${String(LOWEST + 0.8)}`}
      role="img"
      aria-label={label}
    >
      {linked > 0 &&
        d.links.map((l, i) => (
          <line
            key={i}
            className="chromo__link"
            x1={l.from[0]}
            y1={SIZE / 2}
            x2={l.from[0] + (l.to[0] - l.from[0]) * linked}
            y2={SIZE / 2 + (ROW - SIZE) * linked}
          />
        ))}
      {d.topWaists.map((w) => (
        <circle
          key={w.pair}
          className="chromo__waist"
          cx={w.x}
          cy={upperRow(w.x).y}
          r={CHROM_GAP / 4}
        />
      ))}
      {d.top.map((g) => (
        <Gene key={g.gene} gene={g.gene} at={upperRow(g.at[0])} marked={changed.has(g.gene)} />
      ))}
      {order.map((p, i) =>
        p.gene === null ? (
          <circle
            key={i}
            className="chromo__waist"
            cx={p.at.x}
            cy={p.at.y}
            r={(CHROM_GAP / 4) * p.at.scale}
          />
        ) : (
          <Gene key={i} gene={p.gene} at={p.at} marked={p.role !== 'still'} />
        ),
      )}
      {cut > 0.02 &&
        plan.cuts.map((x) => (
          <line
            key={x}
            className="chromo__cut"
            opacity={cut}
            x1={x}
            y1={ROW - 0.9}
            x2={x}
            y2={ROW + 0.9}
          />
        ))}
    </svg>
  );
}
