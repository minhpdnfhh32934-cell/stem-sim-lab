import { useMemo } from 'react';
import { lerp } from '@/biology/division/division3d/math';
import type { Molecule } from '../data/molecules';
import { lewisLayout } from './lewis';

const DOT_R = 2.6;
const DOT_AT = 21;
const TRIM = 15;
const LINE_GAP = 6;
/** Half the box of an "H6" label (22 px type): the widest letter or digit, and the capitals. */
const HALF_CHAR = 7.2;
const HALF_LINE = 9;
/** Between a bond's end and the label it ends at. */
const CLEAR = 4;
/** How far the outermost atom starts from its place, px: the margin of the drawing holds it. */
const APART = 20;
/** Half the distance between the two electrons of a shared pair, along its bond. */
const HALF_PAIR = 4;

/** How far from an atom's centre a bond in direction (ux, uy) stops, clear of a numbered label. */
function trimOf(chars: number, order: number, ux: number, uy: number): number {
  const side = ((order - 1) / 2) * LINE_GAP;
  const x = (HALF_CHAR * chars + side * Math.abs(uy)) / Math.abs(ux);
  const y = (HALF_LINE + side * Math.abs(ux)) / Math.abs(uy);
  return Math.max(TRIM, Math.min(x, y) + CLEAR);
}

/**
 * Lewis-style drawing (illustration) of a structure from data/molecules.json: bonds as 1–3 lines,
 * non-bonding electrons as dots (pairs and a lone unpaired electron), formal charges, and rings
 * around `highlight` atoms. `bondLabels` writes a short text at each bond's middle (σ/π);
 * `numbered` writes each atom's number ("C1"), as the bond table names it.
 *
 * On the way to the molecule: `near` 0…1 brings the atoms to their places, `share(i)` 0…1 the two
 * electrons of the i-th line of every bond from their atoms to the middle; there they are the line.
 */
export function LewisDrawing({
  molecule,
  label,
  highlight = [],
  bondLabels,
  numbered = false,
  ringMet = false,
  near = 1,
  share = () => 1,
}: {
  molecule: Molecule;
  label: string;
  highlight?: readonly number[];
  bondLabels?: readonly string[];
  numbered?: boolean;
  /** The ringed atom keeps the rule: not the colour of an exception. */
  ringMet?: boolean;
  near?: number;
  share?: (line: number) => number;
}) {
  const layout = useMemo(() => lewisLayout(molecule), [molecule]);
  const { width, height, dots } = layout;
  const spread = (1 - near) * Math.min(0.5, (2 * APART) / Math.max(width - 88, height - 88, 1));
  const points = layout.points.map((p) => ({
    x: p.x + (p.x - width / 2) * spread,
    y: p.y + (p.y - height / 2) * spread,
  }));
  return (
    <svg
      className="lewis"
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      width={Math.round(width * 1.6)}
      height={Math.round(height * 1.6)}
      role="img"
      aria-label={label}
    >
      {molecule.bonds.map((b, k) => {
        const p = points[b.a];
        const q = points[b.b];
        if (!p || !q) return null;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const trim = (atom: number) =>
          numbered
            ? trimOf(`${molecule.atoms[atom]?.el ?? ''}${String(atom + 1)}`.length, b.order, ux, uy)
            : TRIM;
        const [ta, tb] = [trim(b.a), trim(b.b)];
        const lines = Array.from({ length: b.order }, (_, i) => (i - (b.order - 1) / 2) * LINE_GAP);
        const text = bondLabels?.[k];
        // Far enough from the bond that a wide label beside a steep bond does not cross it.
        const labelOff = text ? 9 + Math.abs(uy) * text.length * 3.6 + Math.abs(ux) * 6 : 0;
        return (
          <g key={k}>
            {lines.map((off, i) => {
              const u = share(i);
              if (u >= 1)
                return (
                  <line
                    key={off}
                    className="lewis__bond"
                    x1={p.x + ux * ta - uy * off}
                    y1={p.y + uy * ta + ux * off}
                    x2={q.x - ux * tb - uy * off}
                    y2={q.y - uy * tb + ux * off}
                  />
                );
              const from = (trimmed: number) => Math.max(DOT_AT, trimmed);
              return [
                lerp(from(ta), len / 2 - HALF_PAIR, u),
                lerp(len - from(tb), len / 2 + HALF_PAIR, u),
              ].map((along, atom) => (
                <circle
                  key={`${String(off)} ${String(atom)}`}
                  className="lewis__dot lewis__dot--shared"
                  cx={p.x + ux * along - uy * off}
                  cy={p.y + uy * along + ux * off}
                  r={DOT_R}
                />
              ));
            })}
            {text && (
              <text
                className="lewis__bond-label"
                x={(p.x + q.x) / 2 + uy * labelOff}
                y={(p.y + q.y) / 2 - ux * labelOff}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {text}
              </text>
            )}
          </g>
        );
      })}
      {molecule.atoms.map((a, i) => {
        const p = points[i];
        if (!p) return null;
        return (
          <g key={i}>
            {highlight.includes(i) && (
              <circle
                className={ringMet ? 'lewis__ring lewis__ring--met' : 'lewis__ring'}
                cx={p.x}
                cy={p.y}
                r={30}
              />
            )}
            {(dots[i] ?? []).map((g, k) => {
              const cx = p.x + Math.cos(g.angle) * DOT_AT;
              const cy = p.y - Math.sin(g.angle) * DOT_AT;
              // A pair sits side by side, across the direction it points to.
              const tx = Math.sin(g.angle) * 3.4;
              const ty = Math.cos(g.angle) * 3.4;
              return g.electrons === 2 ? (
                <g key={k} className="lewis__pair">
                  <circle className="lewis__dot" cx={cx - tx} cy={cy - ty} r={DOT_R} />
                  <circle className="lewis__dot" cx={cx + tx} cy={cy + ty} r={DOT_R} />
                </g>
              ) : (
                <circle
                  key={k}
                  className="lewis__dot lewis__dot--single"
                  cx={cx}
                  cy={cy}
                  r={DOT_R + 0.6}
                />
              );
            })}
            <text
              className="lewis__atom"
              x={p.x}
              y={p.y}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {a.el}
              {numbered && <tspan className="lewis__number">{i + 1}</tspan>}
            </text>
            {a.charge !== 0 && (
              <text
                className="lewis__charge"
                x={p.x + Math.cos(layout.chargeAngle[i] ?? 0) * 22}
                y={p.y - Math.sin(layout.chargeAngle[i] ?? 0) * 22}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {a.charge > 0 ? '+' : '−'}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
