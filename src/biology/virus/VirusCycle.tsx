import { HOST, PICTURE, R, cycleAt, type Point } from './cycle';

const HEXAGON = Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 3) * i + Math.PI / 6;
  return `${(R * Math.cos(a)).toFixed(2)},${(R * Math.sin(a)).toFixed(2)}`;
}).join(' ');
const move = ([x, y]: Point) => `translate(${x.toFixed(2)} ${y.toFixed(2)})`;

/** The five stages as a small picture that follows the time bar (`cycle.ts`). */
export function VirusCycle({ at, label }: { at: number; label: string }) {
  const { coat, cores, coats } = cycleAt(at);
  return (
    <svg
      className="virus-cycle"
      viewBox={`0 0 ${String(PICTURE[0])} ${String(PICTURE[1])}`}
      role="img"
      aria-label={label}
    >
      <rect
        className="virus-cycle__host"
        x={HOST.x}
        y={HOST.y}
        width={HOST.w}
        height={HOST.h}
        rx={30}
      />
      <polygon className="virus-cycle__coat" points={HEXAGON} transform={move(coat)} />
      {coats.map(
        ({ at: p, built }, i) =>
          built > 0 && (
            <polygon
              key={i}
              className="virus-cycle__coat"
              points={HEXAGON}
              transform={`${move(p)} scale(${built.toFixed(3)})`}
            />
          ),
      )}
      {cores.map((p, i) => (
        <path
          key={i}
          className="virus-cycle__core"
          d="M-6 -2q2 -6 4 0t4 0t4 0M-4 4q2 -5 4 0t4 0"
          transform={move(p)}
        />
      ))}
    </svg>
  );
}
