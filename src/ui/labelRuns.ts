/** "a_ht, F_ht" → runs [a][ht sub][, F][ht sub]: canvas text has no subscripts. */
export function labelRuns(value: string): { text: string; sub: boolean }[] {
  return value
    .split(/(_[^\s,;)]+)/)
    .filter((s) => s !== '')
    .map((s) => (s.startsWith('_') ? { text: s.slice(1), sub: true } : { text: s, sub: false }));
}
