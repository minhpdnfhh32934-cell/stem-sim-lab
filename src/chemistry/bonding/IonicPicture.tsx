import { useLocalized } from '@/app/i18n/localized';
import { ease, lerp } from '@/biology/division/division3d/math';
import { gone } from '@/biology/view3d/primitives/story';
import { electronsPerShell } from '../data/elements';
import { L } from '../common';
import { ionLabel, rowOf, type IonicCompound } from './ionic';

/** Radius of the first shell and distance between shells, in the drawing's units. */
const R0 = 14;
const DR = 9;
const LABEL = 20;
/** Room between two atoms at first, and between the ions once they have come together. */
const APART = 30;
const TOGETHER = 4;

/** Place `k` of `n` on a ring, from the top. */
const turn = (k: number, n: number) => (n === 0 ? 0 : (2 * Math.PI * k) / n) - Math.PI / 2;

/**
 * The atoms of one formula unit with all their electrons (from the configuration table), on one
 * scale. `course`: 0…1 the electrons go from the metal to the non-metal (hollow dots), 1…2 the ions
 * come together, null: the end. The electrons in the picture are always the same ones.
 */
export function IonicPicture({ k, course }: { k: IonicCompound; course: number | null }) {
  const Lz = useLocalized();
  const f = ease(gone(course, 0));
  const gap = lerp(APART, TOGETHER, ease(gone(course, 1)));
  const shells = { metal: electronsPerShell(k.metal), nonmetal: electronsPerShell(k.nonmetal) };
  const gives = k.cationCharge;
  const takes = -k.anionCharge;
  const rings = Math.max(shells.metal.length, shells.nonmetal.length);
  const size = 2 * (R0 + DR * (rings - 1)) + 8;
  const row = rowOf(k.cations, k.anions);
  const width = row.length * size + (row.length - 1) * APART;
  const left = (width - row.length * size - (row.length - 1) * gap) / 2;
  const cy = size / 2;
  const centres = row.map((kind, i) => ({ kind, cx: left + size / 2 + i * (size + gap) }));
  const metals = centres.filter((a) => a.kind === 'metal');
  const nonmetals = centres.filter((a) => a.kind === 'nonmetal');
  const radius = (s: number) => R0 + DR * s;
  const at = (cx: number, s: number, angle: number) => ({
    x: cx + radius(s) * Math.cos(angle),
    y: cy + radius(s) * Math.sin(angle),
  });
  const outerM = shells.metal.length - 1;
  const outerX = shells.nonmetal.length - 1;
  const stay = (shells.metal[outerM] ?? 0) - gives;
  const own = shells.nonmetal[outerX] ?? 0;
  const metalName = f > 0 ? ionLabel(k.metal.symbol, k.cationCharge) : k.metal.symbol;
  const nonmetalName = f >= 1 ? ionLabel(k.nonmetal.symbol, k.anionCharge) : k.nonmetal.symbol;
  const flying = Array.from({ length: k.electrons }, (_, j) => {
    const from = at(
      metals[Math.floor(j / gives)]?.cx ?? 0,
      outerM,
      turn(stay + (j % gives), stay + gives),
    );
    const to = at(
      nonmetals[Math.floor(j / takes)]?.cx ?? 0,
      outerX,
      turn(own + (j % takes), own + takes),
    );
    return { x: lerp(from.x, to.x, f), y: lerp(from.y, to.y, f) };
  });
  const now = (n: readonly number[], outer: number) =>
    n.map((e, s) => (s === n.length - 1 ? outer : e)).filter((e) => e > 0);
  const metalNow = now(shells.metal, f > 0 ? stay : stay + gives);
  const nonmetalNow = now(shells.nonmetal, f >= 1 ? own + takes : own);
  return (
    <svg
      className="shells"
      viewBox={`0 0 ${String(width)} ${String(size + LABEL)}`}
      role="img"
      aria-label={`${String(k.cations)} ${metalName} (${metalNow.join(', ')}) · ${String(k.anions)} ${nonmetalName} (${nonmetalNow.join(', ')})${
        f > 0 && f < 1
          ? ` · ${Lz(L(`${String(k.electrons)} electron đang chuyển`, `${String(k.electrons)} electron(s) on the way`))}`
          : ''
      }`}
    >
      {centres.map(({ kind, cx }, i) => {
        const metal = kind === 'metal';
        const list = shells[kind];
        return (
          <g key={i} data-atom={kind}>
            <circle className="shells__core" cx={cx} cy={cy} r={6} />
            {list.map((n, s) => {
              const outer = s === list.length - 1;
              const here = !outer ? n : metal ? stay : own;
              // The electrons that stay move up as the others leave or arrive.
              const then = !outer ? n : metal ? stay : own + takes;
              return (
                <g key={s}>
                  <circle
                    className={`shells__ring${metal && outer && stay === 0 && f >= 1 ? ' shells__ring--empty' : ''}`}
                    cx={cx}
                    cy={cy}
                    r={radius(s)}
                  />
                  {Array.from({ length: here }, (_, e) => {
                    const p = at(cx, s, lerp(turn(e, n), turn(e, then), f));
                    return <circle key={e} className="shells__e" cx={p.x} cy={p.y} r={2.6} />;
                  })}
                </g>
              );
            })}
            <text className="shells__name" x={cx} y={size + LABEL / 2} textAnchor="middle">
              {metal ? metalName : nonmetalName}
            </text>
          </g>
        );
      })}
      {flying.map((p, j) => (
        <circle key={j} className="shells__e shells__e--moving" cx={p.x} cy={p.y} r={2.6} />
      ))}
    </svg>
  );
}
