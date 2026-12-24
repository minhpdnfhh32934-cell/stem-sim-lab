import type { ReactNode } from 'react';

/** A table of the bottom panel; the first cell of a row names it. `className`: the lesson's own. */
export function DataTable({
  className,
  caption,
  head,
  rows,
}: {
  className: string;
  caption: string;
  head: readonly ReactNode[];
  rows: readonly (readonly ReactNode[])[];
}) {
  return (
    <table className={className}>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={i} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, i) => (
          <tr key={i}>
            {cells.map((c, k) =>
              k === 0 ? (
                <th key={k} scope="row">
                  {c}
                </th>
              ) : (
                <td key={k} className="mono">
                  {c}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
