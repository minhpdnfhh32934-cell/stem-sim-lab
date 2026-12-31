import { useLocalized } from '@/app/i18n/localized';
import { L } from '../common';
import { signed } from './oxidation';
import { transferAt, type AtomNow } from './transfer';

const R = 20;
const PITCH = 54;
const GAP = 120;

/** Two rows once there are more than four atoms. */
const place = (i: number, n: number) => {
  const cols = n > 4 ? Math.ceil(n / 2) : n;
  return { col: i % cols, row: Math.floor(i / cols), cols, rows: Math.ceil(n / cols) };
};

/** The atoms that give electrons on the left, those that take them on the right. */
export function ElectronTransfer({
  changes,
  u,
}: {
  changes: Parameters<typeof transferAt>[0];
  u: number;
}) {
  const Lz = useLocalized();
  const { givers, takers, electrons } = transferAt(changes, u);
  const [gl, tl] = [place(0, givers.length), place(0, takers.length)];
  const width = (gl.cols + tl.cols) * PITCH + GAP;
  const height = Math.max(gl.rows, tl.rows) * PITCH;
  const centre = (i: number, side: 'giver' | 'taker') => {
    const n = side === 'giver' ? givers.length : takers.length;
    const p = place(i, n);
    const left = side === 'giver' ? 0 : gl.cols * PITCH + GAP;
    return {
      x: left + (p.col + 0.5) * PITCH,
      y: height / 2 + (p.row + 0.5 - p.rows / 2) * PITCH,
    };
  };
  const rim = (i: number, side: 'giver' | 'taker', slot: number, share: number) => {
    const c = centre(i, side);
    const a = (2 * Math.PI * slot) / share - Math.PI / 2;
    return { x: c.x + R * Math.cos(a), y: c.y + R * Math.sin(a) };
  };
  const taken = electrons.filter((e) => e.at >= 1).length;
  const names = (list: readonly AtomNow[]) =>
    list.map((a) => `${a.el} ${signed(a.now)}`).join(', ');
  return (
    <figure className="redox-move">
      <svg
        viewBox={`0 0 ${String(width)} ${String(height)}`}
        style={{ maxWidth: width }}
        role="img"
        aria-label={`${names(givers)} → ${names(takers)}`}
      >
        {(
          [
            ['giver', givers],
            ['taker', takers],
          ] as const
        ).map(([side, list]) =>
          list.map((a, i) => {
            const c = centre(i, side);
            return (
              <g key={`${side}${String(i)}`} className={`redox-move__${side}`}>
                <circle cx={c.x} cy={c.y} r={R} />
                <text className="redox-move__n" x={c.x} y={c.y - 4} textAnchor="middle">
                  {signed(a.now)}
                </text>
                <text x={c.x} y={c.y + 12} textAnchor="middle">
                  {a.el}
                </text>
              </g>
            );
          }),
        )}
        {electrons.map((e, k) => {
          const a = rim(e.from, 'giver', e.fromSlot, givers[e.from]?.share ?? 1);
          const b = rim(e.to, 'taker', e.toSlot, takers[e.to]?.share ?? 1);
          return (
            <circle
              key={k}
              className="redox-move__e"
              cx={a.x + (b.x - a.x) * e.at}
              cy={a.y + (b.y - a.y) * e.at}
              r={4}
            />
          );
        })}
      </svg>
      <figcaption>
        <strong className="mono">
          {Lz(
            L(
              `Đã nhận ${String(taken)}/${String(electrons.length)} electron`,
              `${String(taken)}/${String(electrons.length)} electrons taken`,
            ),
          )}
        </strong>
        {' · '}
        {Lz(
          L(
            'Minh họa cách đếm electron theo số oxi hóa (một quy ước), không phải đường đi thật của electron.',
            'An illustration of counting electrons by oxidation numbers (a convention), not the real path of an electron.',
          ),
        )}
      </figcaption>
    </figure>
  );
}
