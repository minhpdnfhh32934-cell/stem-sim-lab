/**
 * The meiotic cell of the testcross in 2D, at the same moments as the 3D view (`linkage3d/layout.ts`
 * seen from the front): the homologues pair, the two inner chromatids exchange a part or do not,
 * the four chromatids part into gametes and the bv gamete of the tester joins each.
 */
import {
  CROSS_Y,
  LOCUS_B,
  LOCUS_V,
  TIP,
  chromatidAt,
  chromatids,
  gameteOf,
  hasCrossed,
  leaving,
  meeting,
  type Chromatid,
  type Origin,
  type Vec3,
} from './linkage3d/layout';

/** Where the gamete of chromatid k ends (y down): the two of the outer chromatids on top. */
const PLACES = [
  [-1.75, -1.6],
  [-1.75, 1.6],
  [1.75, 1.6],
  [1.75, -1.6],
] as const;
/** A chromatid's size in its gamete, and how far the tester's lies beside it. */
const SMALL = 0.42;
const BESIDE = 0.62;
const DOTS = 24;
const TESTER: Chromatid = { x: 0, top: 'paternal', bottom: 'paternal' };

const letter = (locus: 'b' | 'v', o: Origin) => (o === 'maternal' ? locus.toUpperCase() : locus);
const points = (at: (y: number) => readonly [number, number], from: number, to: number) =>
  Array.from({ length: DOTS + 1 }, (_, i) => {
    const [x, y] = at(from + ((to - from) * i) / DOTS);
    return `${x.toFixed(3)},${y.toFixed(3)}`;
  }).join(' ');

/** One chromatid: the part above the crossover, the part below, its two loci. */
function Rod({
  at,
  top,
  bottom,
}: {
  at: (y: number) => readonly [number, number];
  top: Origin;
  bottom: Origin;
}) {
  const loci = [
    { y: LOCUS_B, name: letter('b', top) },
    { y: LOCUS_V, name: letter('v', bottom) },
  ];
  return (
    <>
      <polyline
        className={`meiosis__rod meiosis__rod--${bottom}`}
        points={points(at, CROSS_Y, -TIP)}
      />
      <polyline className={`meiosis__rod meiosis__rod--${top}`} points={points(at, TIP, CROSS_Y)} />
      {loci.map(({ y, name }) => {
        const [cx, cy] = at(y);
        return (
          <g key={y}>
            <circle className="meiosis__locus" cx={cx} cy={cy} r={0.27} />
            <text x={cx} y={cy} dy="0.35em">
              {name}
            </text>
          </g>
        );
      })}
    </>
  );
}

export function MeiosisPicture({ f, t, label }: { f: number; t: number; label: string }) {
  const crossed = hasCrossed(t, f);
  const spot: Vec3 = [0, 0, 0];
  return (
    <svg className="meiosis" viewBox="-4 -3.35 8 6.7" role="img" aria-label={label}>
      <circle className="meiosis__cell" r={3.25} opacity={1 - leaving(t, 0)} />
      {chromatids(f).map((c, k) => {
        const u = leaving(t, k);
        const [px, py] = PLACES[k] ?? PLACES[0];
        const size = 1 + (SMALL - 1) * u;
        // The locus of B/b keeps the chromatid's own side: it is the middle of its gamete.
        const [mid] = chromatidAt(k, LOCUS_B, t, f, spot);
        const m = meeting(t, k);
        const own = (y: number) => {
          const [x] = chromatidAt(k, y, t, f, spot);
          // Loose in its gamete it straightens: the two rods side by side never cross.
          const near = x + (0.3 * (x - mid) * size - x) * u;
          return [near + (px - (BESIDE / 2) * m) * u, -y * size + py * u] as const;
        };
        const tester = (y: number) =>
          [px + (BESIDE / 2) * m + 1.2 * (1 - m), -y * SMALL + py] as const;
        return (
          <g key={k}>
            {u > 0 && <circle className="meiosis__cell" cx={px} cy={py} r={1.5} opacity={u} />}
            <Rod at={own} top={c.top} bottom={crossed ? c.bottom : c.top} />
            {m > 0 && (
              <g opacity={m}>
                <Rod at={tester} top={TESTER.top} bottom={TESTER.bottom} />
              </g>
            )}
            {u === 1 && (
              <text x={px + (px < 0 ? -1 : 1) * 1.5} y={py + 1.35}>
                {m === 1 ? `${gameteOf(c)}/bv` : gameteOf(c)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
