import type { GameSystem } from '../core/SystemRunner';
import type { Game } from '../game/Game';
import { simlabGame, type SimlabHand } from './net/simlabHost';
import { el } from './ui/dom';

/** The hand's own pointer: the mouse's (1) stays the mouse's. */
const POINTER_ID = 2;
/** What a press gives the focus to, as a mouse's does. */
const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]';
/** A closed hand moved farther up or down than this (px) scrolls what it pressed, and clicks nothing. */
const SCROLL_SLOP = 24;

/** The nearest box around `el` that scrolls up and down. */
function scrollerOf(el: Element): Element | null {
  for (let at: Element | null = el; at; at = at.parentElement) {
    if (at.scrollHeight <= at.clientHeight) continue;
    const { overflowY } = getComputedStyle(at);
    if (overflowY === 'auto' || overflowY === 'scroll') return at;
  }
  return null;
}

/**
 * While a panel is open (an experiment's workspace, the inventory, a dialogue…) the hand is a mouse
 * (user request 18/12/2026: gestures of its own in the lab, nothing mistaken for walking). SimLab
 * gives where one hand points on the view and whether it is closed (`HandPlay.cursor`,
 * src/app/game/gameHand.ts), never a picture. A round mark shows it; closing the hand presses what
 * lies under it, opening it lets go, and a press let go over the same thing clicks it, as with a
 * mouse button. Moved up or down while closed, it scrolls the list or page it pressed, as a finger
 * on a touch screen does, and clicks nothing; a 3D model it pressed turns with it. A hand already closed when the panel opened (the fist
 * that pressed E) presses only once it has been seen open. No panel: the mark hides and nothing is
 * sent. The world is never touched: walking, looking and E are handInput.ts's, which leaves it alone
 * meanwhile, and the world's view takes nothing from the hand.
 */
export class HandCursor implements GameSystem {
  readonly id = 'hand-cursor';
  private readonly mark = el('div', 'hand-cursor');
  private x = Number.NaN;
  private y = Number.NaN;
  /** The hand is closed on a press, and what it pressed (null: nothing that takes one). */
  private pressing = false;
  private down: Element | null = null;
  /** What the press may scroll, where it began (px down the view), and whether it has scrolled. */
  private scroller: Element | null = null;
  private pressY = 0;
  private scrolled = false;
  /** Seen open since the panel opened, or the hand came back. */
  private armed = false;
  /** Which hand/person owns the pointer last frame; camera readings can skip game frames. */
  private revision: number | undefined;

  constructor(
    app: HTMLElement,
    private readonly game: Game,
    /** The world's view, under the panels. */
    private readonly world: HTMLElement,
    private readonly panelOpen: () => boolean,
    private readonly read: SimlabHand['play'] = (shows) => simlabGame()?.hand?.play(shows) ?? null,
  ) {
    this.mark.hidden = true;
    this.mark.setAttribute('aria-hidden', 'true');
    app.append(this.mark);
  }

  update(): void {
    const { phase, paused } = this.game.state.session;
    const cursor =
      phase === 'playing' && !paused && this.panelOpen() ? this.read('panel')?.cursor : null;
    if (!cursor) {
      this.letGo();
      return;
    }
    if (
      cursor.revision !== undefined &&
      this.revision !== undefined &&
      cursor.revision !== this.revision
    )
      this.letGo();
    this.revision = cursor.revision;
    const x = cursor.x * window.innerWidth;
    const y = cursor.y * window.innerHeight;
    this.mark.hidden = false;
    const under = document.elementFromPoint(x, y);
    // A disabled control takes no mouse events, nor the hand's.
    const target =
      under && !this.world.contains(under) && !under.closest(':disabled') ? under : null;
    if (x !== this.x || y !== this.y) {
      const dy = y - this.y;
      this.x = x;
      this.y = y;
      this.mark.style.transform = `translate(${x}px, ${y}px)`;
      // As a mouse that a view has captured (a 3D model turned): the drag stays with what was pressed.
      const moved = this.down ?? target;
      if (moved) this.fire(moved, 'move');
      if (this.pressing && this.scroller) {
        this.scrolled ||= Math.abs(y - this.pressY) > SCROLL_SLOP;
        // The content follows the hand, as under a finger.
        if (this.scrolled) this.scroller.scrollTop -= dy;
      }
    }
    if (!cursor.pressed) {
      this.armed = true;
      if (this.pressing) this.release(target);
    } else if (this.armed && !this.pressing) {
      this.pressing = true;
      this.down = target;
      this.scroller = target && scrollerOf(target);
      this.pressY = y;
      this.scrolled = false;
      if (target && this.fire(target, 'down')) {
        target.closest<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
      }
    }
    // Filled while it presses: a closed hand that must open first is not shown pressing.
    this.mark.classList.toggle('pressed', this.pressing);
  }

  dispose(): void {
    this.mark.remove();
  }

  private release(target: Element | null): void {
    this.pressing = false;
    const down = this.down;
    this.down = null;
    this.scroller = null;
    const held = down ?? target;
    if (held) this.fire(held, 'up');
    if (!target || this.scrolled) return;
    // As a mouse button: the click goes to what both the press and the release were on.
    let both = down;
    while (both && !both.contains(target)) both = both.parentElement;
    if (!both) return;
    both.dispatchEvent(new MouseEvent('click', this.eventInit()));
    // A list's options open only for a real click: each press of the hand takes the next one.
    const select = both.closest('select');
    if (select && select.options.length > 0) {
      select.selectedIndex = (select.selectedIndex + 1) % select.options.length;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  /** A pointer and a mouse event, as a mouse sends; false if the mouse event was cancelled. */
  private fire(target: Element, kind: 'move' | 'down' | 'up'): boolean {
    const init = this.eventInit();
    target.dispatchEvent(
      new PointerEvent(`pointer${kind}`, { ...init, pointerId: POINTER_ID, pointerType: 'mouse' }),
    );
    return target.dispatchEvent(new MouseEvent(`mouse${kind}`, init));
  }

  private eventInit(): MouseEventInit {
    return {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: this.x,
      clientY: this.y,
      button: 0,
      buttons: this.pressing ? 1 : 0,
    };
  }

  /** No panel, no hand, or paused: nothing stays pressed, and a closed hand must open first. */
  private letGo(): void {
    this.pressing = false;
    this.down?.dispatchEvent(
      new PointerEvent('pointercancel', { ...this.eventInit(), pointerId: POINTER_ID }),
    );
    this.down = null;
    this.scroller = null;
    this.armed = false;
    this.revision = undefined;
    this.x = Number.NaN;
    this.y = Number.NaN;
    this.mark.hidden = true;
  }
}
