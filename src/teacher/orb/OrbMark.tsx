import { cx } from '@/ui/cx';
import { ORB_MARK } from './orbMarkShape';

/** The small AI Teacher icon: the orb at rest, drawn in the surrounding text colour. */
export function OrbMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={cx('orb-mark', className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={ORB_MARK.lines}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.45}
        strokeWidth={2.6}
        strokeLinecap="round"
      />
      <g fill="currentColor">
        {ORB_MARK.dots.map((d, i) => (
          <circle key={i} cx={d.x} cy={d.y} r={d.r} />
        ))}
      </g>
    </svg>
  );
}
