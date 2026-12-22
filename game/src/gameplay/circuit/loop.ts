import {
  type BoardSpec,
  type BoardState,
  minusPost,
  nodeCount,
  partNodes,
  type PartSpec,
  plusPost,
} from './board';

/** How the load's resistors are joined: one alone, two one after the other, two side by side. */
export type LoadKind = 'single' | 'series' | 'parallel';

/**
 * The supply's loop a board makes (Phase N, ohms-law by hand), read from its parts and leads: one
 * path from the source's + to its − through every part but the meters across it. The source is
 * the board's supply posts, or (Phase N4, cell-emf) the one cell plugged into the board. Each map
 * is by the part's index on the board; its value is whether the part's + terminal faces the
 * source's + (its polarity).
 */
export interface SupplyLoop {
  /** The parts in the loop one after another, but the load's resistors (a switch, an ammeter). */
  readonly series: ReadonlyMap<number, boolean>;
  /** The load: how its resistors are joined, and which they are, in the order plugged in. */
  readonly load: { readonly kind: LoadKind; readonly resistors: readonly number[] } | null;
  /** The parts across the whole load (a voltmeter): + at the load's end nearer the supply's +. */
  readonly across: ReadonlyMap<number, boolean>;
  /** Phase N4: the cell that is the loop's source (its index), or null for the supply's posts. */
  readonly source: number | null;
  /** Phase N4: the parts across the source's terminals (a voltmeter): + at the source's +. */
  readonly acrossSource: ReadonlyMap<number, boolean>;
}

/**
 * The kinds of part such a loop may hold: anything else makes it no loop of this kind. A rheostat
 * is a resistor of the load, a cell the source, a capacitor a part in series (Phase N4).
 */
const LOOP_KINDS: readonly PartSpec['kind'][] = [
  'resistor',
  'switch',
  'ammeter',
  'voltmeter',
  'rheostat',
  'cell',
  'capacitor',
];

interface Link {
  readonly a: number;
  readonly b: number;
  readonly parts: number[];
  readonly resistors: boolean;
}

/**
 * Whether the board's leads join the two terminals of its part at `index` (Phase N4: a capacitor
 * shorted, so discharged). Pure; it allocates (on a circuit change, never per frame).
 */
export function partShorted(b: BoardSpec, state: BoardState, index: number): boolean {
  const part = state.parts[index];
  if (!part) return false;
  const [na, nb] = partNodes(b, part);
  const reached = new Set<number>([na]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [m, n] of state.wires) {
      if (reached.has(m) !== reached.has(n)) {
        reached.add(m);
        reached.add(n);
        grew = true;
      }
    }
  }
  return reached.has(nb);
}

/**
 * The supply's loop of a board, or null when its parts and leads make none: a part of another kind
 * (a lamp), two cells, a part shorted by a lead, two parts side by side that are not two
 * resistors, a part off the path (a resistor left hanging), the source's terminals joined (or a
 * cell's led to the supply's posts), or no path. The structure only: an open switch is still in
 * the loop (closing it is what the circuit does), a broken part is not (it carries nothing). A
 * voltmeter is never part of the path. Pure; it allocates (it runs when a circuit changes, never
 * per frame).
 */
export function supplyLoop(
  b: BoardSpec,
  state: BoardState,
  specOf: (itemId: string) => PartSpec | undefined,
): SupplyLoop | null {
  const parent = Array.from({ length: nodeCount(b) }, (_, i) => i);
  const find = (n: number): number => {
    let root = n;
    while (parent[root] !== root) root = parent[root] ?? root;
    while (parent[n] !== root) {
      const next = parent[n] ?? root;
      parent[n] = root;
      n = next;
    }
    return root;
  };
  for (const [m, n] of state.wires) parent[find(m)] = find(n);

  const links = new Map<string, Link>();
  const meters: number[] = [];
  let source: number | null = null;
  for (let i = 0; i < state.parts.length; i++) {
    const part = state.parts[i];
    const kind = part ? specOf(part.item)?.kind : undefined;
    if (!part || !kind || part.broken) continue;
    if (!LOOP_KINDS.includes(kind)) return null;
    if (kind === 'voltmeter') {
      meters.push(i);
      continue;
    }
    if (kind === 'cell') {
      if (source !== null) return null; // one cell is the source
      source = i;
      continue;
    }
    const [na, nb] = partNodes(b, part);
    const ra = find(na);
    const rb = find(nb);
    if (ra === rb) return null; // shorted by a lead
    const key = ra < rb ? `${ra}:${rb}` : `${rb}:${ra}`;
    const link = links.get(key);
    const resistor = kind === 'resistor' || kind === 'rheostat';
    if (link) {
      // Side by side: only two resistors in parallel.
      if (!link.resistors || !resistor || link.parts.length > 1) return null;
      link.parts.push(i);
    } else {
      links.set(key, { a: Math.min(ra, rb), b: Math.max(ra, rb), parts: [i], resistors: resistor });
    }
  }

  const around = new Map<number, Link[]>();
  for (const link of links.values()) {
    for (const node of [link.a, link.b]) {
      const list = around.get(node);
      if (list) list.push(link);
      else around.set(node, [link]);
    }
  }
  const cell = source === null ? undefined : state.parts[source];
  const ends = cell ? partNodes(b, cell) : ([plusPost(b), minusPost(b)] as const);
  const plus = find(ends[0]);
  const minus = find(ends[1]);
  if (plus === minus) return null;
  if (around.get(plus)?.length !== 1 || around.get(minus)?.length !== 1) return null;

  // The path, link by link from the + end: every node on it meets exactly two links.
  const path: { link: Link; from: number; to: number }[] = [];
  const seen = new Set<number>([plus]);
  let at = plus;
  let came: Link | null = null;
  while (at !== minus) {
    const here: Link[] = around.get(at) ?? [];
    if (at !== plus && here.length !== 2) return null;
    const next = here.find((l) => l !== came);
    if (!next) return null;
    const to = next.a === at ? next.b : next.a;
    if (seen.has(to)) return null;
    seen.add(to);
    path.push({ link: next, from: at, to });
    came = next;
    at = to;
  }
  if (path.length !== links.size) return null; // something hangs off the path
  // A cell's loop is its own: the supply's posts led into it would be a second source.
  if (cell && (seen.has(find(plusPost(b))) || seen.has(find(minusPost(b))))) return null;

  const series = new Map<number, boolean>();
  const loads: number[] = [];
  path.forEach(({ link, from }, k) => {
    if (link.resistors) {
      loads.push(k);
      return;
    }
    const index = link.parts[0] ?? -1;
    const part = state.parts[index];
    if (part) series.set(index, find(partNodes(b, part)[0]) === from);
  });

  let load: SupplyLoop['load'] = null;
  let span: [number, number] | null = null;
  const first = path[loads[0] ?? -1];
  const last = path[loads[loads.length - 1] ?? -1];
  if (first && last) {
    const parts = loads.flatMap((k) => path[k]?.link.parts ?? []).sort((x, y) => x - y);
    const kind: LoadKind | null =
      loads.length === 1
        ? parts.length === 2
          ? 'parallel'
          : 'single'
        : loads.length === 2 && loads[1] === (loads[0] ?? 0) + 1 && parts.length === 2
          ? 'series'
          : null;
    if (kind) {
      load = { kind, resistors: parts };
      span = [first.from, last.to];
    }
  }

  const across = new Map<number, boolean>();
  const acrossSource = new Map<number, boolean>();
  for (const index of meters) {
    const part = state.parts[index];
    if (!part) continue;
    const [na, nb] = partNodes(b, part);
    const ra = find(na);
    const rb = find(nb);
    if (span && ra === span[0] && rb === span[1]) across.set(index, true);
    else if (span && ra === span[1] && rb === span[0]) across.set(index, false);
    if (ra === plus && rb === minus) acrossSource.set(index, true);
    else if (ra === minus && rb === plus) acrossSource.set(index, false);
  }
  return { series, load, across, source, acrossSource };
}
