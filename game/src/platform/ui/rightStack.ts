import { el } from './dom';

/**
 * Shared top-right stack for HUD cards (`TaskPanel` and the docked experiment objective):
 * a single flex column so cards stack vertically with a gap and never overlap at any viewport
 * size, regardless of how tall the task/guide card grows.
 */
export function ensureRightStack(parent: HTMLElement): HTMLElement {
  const existing = parent.querySelector<HTMLElement>(':scope > .hud-right-stack');
  if (existing) return existing;
  const stack = el('div', 'hud-right-stack');
  parent.append(stack);
  return stack;
}

/** Removes the shared top-right stack once nothing lives in it. */
export function releaseRightStack(parent: HTMLElement): void {
  const stack = parent.querySelector<HTMLElement>(':scope > .hud-right-stack');
  if (stack && stack.childElementCount === 0) stack.remove();
}
