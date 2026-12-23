/**
 * What the HUD prompt offers on a target with empty hands, key by key (no DOM: the HUD renders it).
 * A part dragged with the left button held (a click-only action) comes first; E and the second key
 * keep their own actions beside it — with a drag on offer, the second key's action was left out and
 * E's refusal not said (GPU e2e 2026-12-04: at the projectile's tape measure, "Turn the Tape measure
 * up" and "No results yet" were not shown).
 */
export interface PromptAction {
  readonly label: string;
  /** Left click does it too (a paper taken or handed over). */
  readonly click?: boolean;
}

export interface PromptKey {
  /** The input it is bound to: the left button (a drag), E (interact) or the second key. */
  readonly key: 'throw' | 'interact' | 'secondary';
  readonly label: string;
  /** A left click does E's action too (shown as "E / LMB"). */
  readonly click: boolean;
  /** Why it would be refused now, or null. */
  readonly blocked: string | null;
}

/**
 * The prompt's keys for a target: `drag` (the click-only action offered first, or null), the
 * target's `primary` (E) and `secondary` (the second key) actions, and why each is refused now.
 */
export function promptKeys<A extends PromptAction>(
  drag: A | null,
  primary: A | null,
  secondary: A | null,
  blocked: (action: A) => string | null,
): PromptKey[] {
  const out: PromptKey[] = [];
  if (drag) out.push({ key: 'throw', label: drag.label, click: false, blocked: blocked(drag) });
  if (primary) {
    out.push({
      key: 'interact',
      label: primary.label,
      click: !drag && primary.click === true,
      blocked: blocked(primary),
    });
  }
  if (secondary) {
    out.push({ key: 'secondary', label: secondary.label, click: false, blocked: null });
  }
  return out;
}

/**
 * Whether the world prompt (what E and the second key do to the target aimed at) is shown: not
 * while a piece is dragged from the assembly view's tray (`assemblyDrag`, the drag under way or
 * null) — it named what the pointer passed over ("E Grab · G Inspect"), not the drag (owner's
 * decision 2026-12-05); nor while an action is acted out (`playing`, or null): a press waits for
 * it, and "E Drop · Holding: …" stayed under a two-handed fit's caption (Phú 2026-12-10).
 */
export const worldPromptShown = (
  assemblyDrag: object | null,
  playing: object | null = null,
): boolean => assemblyDrag === null && playing === null;
