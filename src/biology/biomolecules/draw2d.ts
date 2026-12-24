/**
 * The 2D picture of a biomolecule (canvas), for a device without the 3D view: the same atoms seen
 * from the front of `posed` (every atom in view), drawn back to front; bonds as lines, atoms as
 * discs in their Jmol colour with the element letter, the selected part ringed in the accent
 * colour. The parts' names stand beside the molecule, each with a line to its part.
 */
import type { DrawContext } from '@/ui/canvas/useCanvas';
import { boxCovers, leaderCrosses, type PlacedLabel, type Rect } from '@/ui/three/labels';
import { drawSideNames, layoutSideNames, nameBox, pictureArea, type SideName } from '../sideNames';
import { partOfAtom, type Biomolecule, type PartId } from './data';
import { atomColor, atomRadius } from './look';
import { partAtom, posed } from './pose';

export type PartNames = Readonly<Partial<Record<PartId, string>>>;

export interface MoleculePicture {
  /** Pixels per ångström. */
  u: number;
  /** Disc of each atom (px), in the data's order. */
  discs: { x: number; y: number; r: number }[];
  names: SideName[];
  placed: PlacedLabel[];
}

type Disc = MoleculePicture['discs'][number];

const around = (c: Disc, by: number): Rect => ({
  left: c.x - c.r - by,
  right: c.x + c.r + by,
  top: c.y - c.r - by,
  bottom: c.y + c.r + by,
});

/** Whether the line from a name to its atom runs over another atom. */
export const crossesAtom = (p: PlacedLabel, discs: readonly Disc[]): boolean =>
  discs.some((c) => leaderCrosses(p, around(c, 2)));

/**
 * A name whose line would run over an atom (read as naming that atom) moves to the nearest place
 * beside its own atom that is free of atoms, bonds and other names.
 */
function clearLeaders(
  d: DrawContext,
  m: Biomolecule,
  names: readonly SideName[],
  placed: readonly PlacedLabel[],
  discs: readonly Disc[],
  area: Rect,
): PlacedLabel[] {
  const out = [...placed];
  const taken = discs.map((c) => around(c, 4));
  for (const b of m.bonds) {
    const [a, c] = [discs[b.a], discs[b.b]];
    if (!a || !c) continue;
    for (let k = 0; k <= 1; k += 0.05) {
      const [x, y] = [a.x + k * (c.x - a.x), a.y + k * (c.y - a.y)];
      taken.push({ left: x - 8, right: x + 8, top: y - 8, bottom: y + 8 });
    }
  }
  out.forEach((p, i) => {
    const name = names[Number(p.id)];
    if (!name || !crossesAtom(p, discs)) return;
    const box = nameBox(d, name.text);
    const boxOf = (q: PlacedLabel): Rect => {
      const b = nameBox(d, names[Number(q.id)]?.text ?? '');
      return { left: q.x - 4, right: q.x + b.w + 4, top: q.y - 4, bottom: q.y + b.h + 4 };
    };
    const blocked = [...taken, ...out.filter((q) => q !== p).map(boxOf)];
    let best = Infinity;
    for (const side of ['left', 'right'] as const)
      for (let reach = (name.r ?? 0) + 12; reach < 260; reach += 8)
        for (let dy = -160; dy <= 160; dy += 8) {
          const lx = p.ax + (side === 'left' ? -reach : reach);
          const ly = p.ay + dy;
          const at = { x: side === 'left' ? lx - box.w : lx, y: ly - box.h / 2 };
          const next: PlacedLabel = { ...p, ...at, side, lx, ly };
          const far = Math.hypot(reach, dy);
          if (
            far >= best ||
            at.x < area.left ||
            at.x + box.w > area.right ||
            at.y < area.top ||
            at.y + box.h > area.bottom ||
            crossesAtom(next, discs) ||
            blocked.some((r) => boxCovers(next, box, r))
          )
            continue;
          best = far;
          out[i] = next;
        }
  });
  return out;
}

/** Where everything goes: as large as the canvas allows with a free place for every name. */
export function layoutMolecule(
  d: DrawContext,
  m: Biomolecule,
  names: PartNames | null,
): MoleculePicture {
  const p = posed(m);
  const area = pictureArea(d);
  const pad = 0.9;
  const span = (k: 0 | 1) => {
    const v = p.atoms.map((a) => a.xyz[k]);
    return [Math.min(...v) - pad, Math.max(...v) + pad] as const;
  };
  const [x0, x1] = span(0);
  const [y0, y1] = span(1);
  const full = Math.min((area.right - area.left) / (x1 - x0), (area.bottom - area.top) / (y1 - y0));
  const at = (u: number): MoleculePicture => {
    const cx = (area.left + area.right) / 2 - ((x0 + x1) / 2) * u;
    const cy = (area.top + area.bottom) / 2 + ((y0 + y1) / 2) * u;
    const discs = p.atoms.map((a) => ({
      x: cx + a.xyz[0] * u,
      y: cy - a.xyz[1] * u,
      r: atomRadius(a.el) * u,
    }));
    const list: SideName[] = m.parts.flatMap((part) => {
      const text = names?.[part.id];
      const disc = discs[partAtom(p, part.id)];
      return text && disc ? [{ text, ...disc }] : [];
    });
    const avoid: Rect[] = discs.map((c) => ({
      left: c.x - c.r,
      right: c.x + c.r,
      top: c.y - c.r - 2,
      bottom: c.y + c.r + 2,
    }));
    const placed = layoutSideNames(d, list, area, avoid);
    return { u, discs, names: list, placed: clearLeaders(d, m, list, placed, discs, area) };
  };
  let pic = at(full);
  for (let k = 0; k < 10 && pic.placed.length < pic.names.length; k++) pic = at(pic.u * 0.93);
  return pic;
}

export function drawMolecule(
  d: DrawContext,
  m: Biomolecule,
  names: PartNames | null,
  selected: PartId | null,
): void {
  const { ctx, width, height, css } = d;
  ctx.clearRect(0, 0, width, height);
  const { u, discs, names: list, placed } = layoutMolecule(d, m, names);

  ctx.strokeStyle = css('--text-muted');
  ctx.lineWidth = Math.max(1.5, 0.09 * u);
  for (const b of m.bonds) {
    const a = discs[b.a];
    const c = discs[b.b];
    if (!a || !c) continue;
    const dx = c.x - a.x;
    const dy = c.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    // The strokes of a double bond stand apart by twice their width: two lines, not a thick one.
    const gap = 2 * ctx.lineWidth;
    for (let k = 0; k < b.order; k++) {
      const f = (k - (b.order - 1) / 2) * gap;
      ctx.beginPath();
      ctx.moveTo(a.x - (dy / len) * f, a.y + (dx / len) * f);
      ctx.lineTo(c.x - (dy / len) * f, c.y + (dx / len) * f);
      ctx.stroke();
    }
  }

  const k = Number(css('--font-scale')) || 1;
  const p = posed(m);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const order = p.atoms
    .map((_, i) => i)
    .sort((i, j) => (p.atoms[i]?.xyz[2] ?? 0) - (p.atoms[j]?.xyz[2] ?? 0));
  for (const i of order) {
    const el = p.atoms[i]?.el;
    const c = discs[i];
    if (!el || !c) continue;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.fillStyle = atomColor(el) ?? css('--text-muted');
    ctx.fill();
    const lit = selected !== null && partOfAtom(m, i) === selected;
    ctx.lineWidth = lit ? 4 : 1;
    ctx.strokeStyle = css(lit ? '--stage-accent' : '--text-muted');
    ctx.stroke();
    // Hydrogens too: a learner counts the formula on the picture.
    if (c.r > 6) {
      ctx.font = `600 ${String(Math.round(Math.max(12, Math.min(c.r, 16)) * k))}px ${css('--font-sans') || 'sans-serif'}`;
      // Discs keep their Jmol colours in both themes, so the letters keep one dark ink.
      ctx.fillStyle = css('--place-ink');
      ctx.fillText(el, c.x, c.y);
    }
  }
  drawSideNames(d, list, placed);
}
