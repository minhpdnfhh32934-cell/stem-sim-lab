import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../game/Game';
import { HandCursor } from './handCursor';
import type { HandPlay } from './net/simlabHost';

/*
 * The game's tests run in Node: a page just big enough for the cursor, with no bubbling (each
 * element hears only the events sent to it).
 */
class Box extends EventTarget {
  parentElement: Box | null = null;
  disabled = false;
  focused = 0;
  selectedIndex = 0;
  options: unknown[] = [];
  scrollHeight = 0;
  clientHeight = 0;
  scrollTop = 0;
  overflowY = 'visible';
  readonly heard: string[] = [];

  constructor(
    readonly tag: string,
    kids: Box[] = [],
  ) {
    super();
    for (const kid of kids) kid.parentElement = this;
  }
  override dispatchEvent(event: Event): boolean {
    this.heard.push(event.type);
    return super.dispatchEvent(event);
  }
  contains(other: Box | null): boolean {
    for (let n = other; n; n = n.parentElement) if (n === this) return true;
    return false;
  }
  closest(selector: string): Box | null {
    const matches =
      selector === ':disabled' ? this.disabled : selector.split(', ').includes(this.tag);
    return matches ? this : (this.parentElement?.closest(selector) ?? null);
  }
  focus(): void {
    this.focused++;
  }
}

class FakeMouseEvent extends Event {
  readonly clientX: number;
  constructor(type: string, init: MouseEventInit = {}) {
    super(type, init);
    this.clientX = init.clientX ?? 0;
  }
}

const mark = {
  hidden: true,
  style: { transform: '' },
  pressed: false,
  classList: {
    toggle: (_: string, on: boolean) => {
      mark.pressed = on;
    },
  },
  setAttribute: () => undefined,
  remove: () => undefined,
};

let under: Box | null = null;
let asked: [number, number] | null = null;

beforeEach(() => {
  under = null;
  asked = null;
  vi.stubGlobal('window', { innerWidth: 1000, innerHeight: 500 });
  vi.stubGlobal('document', {
    createElement: () => mark,
    elementFromPoint: (x: number, y: number) => {
      asked = [x, y];
      return under;
    },
  });
  vi.stubGlobal('getComputedStyle', (box: Box) => ({ overflowY: box.overflowY }));
  vi.stubGlobal('MouseEvent', FakeMouseEvent);
  vi.stubGlobal('PointerEvent', FakeMouseEvent);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  const session = { phase: 'playing', paused: false };
  const game = { state: { session } } as unknown as Game;
  let panel = true;
  let cursor: HandPlay['cursor'] = null;
  const world = new Box('canvas');
  const told: string[] = [];
  const hand = new HandCursor(
    { append: () => undefined } as unknown as HTMLElement,
    game,
    world as unknown as HTMLElement,
    () => panel,
    (shows) => {
      told.push(shows);
      return cursor && ({ cursor } as HandPlay);
    },
  );
  /** One frame with the hand at (x, y) of the view, closed or not; null: no hand. */
  const frame = (at: { x: number; y: number; pressed: boolean; revision?: number } | null) => {
    cursor = at && { revision: 1, ...at };
    hand.update();
  };
  const openPanel = (open: boolean) => {
    panel = open;
  };
  return { frame, openPanel, session, world, told };
}

const AT = { x: 0.25, y: 0.5, pressed: false };
const CLOSED = { ...AT, pressed: true };
const PRESSED_THEN_CANCELLED = [
  'pointermove',
  'mousemove',
  'pointerdown',
  'mousedown',
  'pointercancel',
];

describe('the hand as a pointer over a panel', () => {
  it('shows where the hand points and moves over what lies there', () => {
    const { frame } = setup();
    const button = new Box('button');
    under = button;
    frame(AT);
    expect(mark.hidden).toBe(false);
    // 0..1 of the view, in its pixels.
    expect(asked).toEqual([250, 250]);
    expect(mark.style.transform).toBe('translate(250px, 250px)');
    expect(button.heard).toEqual(['pointermove', 'mousemove']);
    // Not moved: nothing more.
    frame(AT);
    expect(button.heard).toEqual(['pointermove', 'mousemove']);
  });

  it('a closed hand presses, and opening it over the same button clicks it', () => {
    const { frame } = setup();
    const button = new Box('button');
    const label = new Box('span');
    new Box('button', [label]);
    under = button;
    frame(AT);
    button.heard.length = 0;
    frame(CLOSED);
    expect(mark.pressed).toBe(true);
    expect(button.heard).toEqual(['pointerdown', 'mousedown']);
    expect(button.focused).toBe(1);
    frame(CLOSED);
    expect(button.heard).toEqual(['pointerdown', 'mousedown']);
    frame(AT);
    expect(button.heard).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);

    // Pressed on a button's word, let go on the button around it: the button is clicked.
    under = label;
    frame(CLOSED);
    expect(label.focused).toBe(0);
    expect(label.parentElement?.focused).toBe(1);
    under = label.parentElement;
    frame(AT);
    expect(label.parentElement?.heard.at(-1)).toBe('click');
    expect(label.heard).not.toContain('click');
  });

  it('a new pointer owner releases the old press without clicking', () => {
    const { frame } = setup();
    const button = new Box('button');
    under = button;
    const owned = (at: typeof AT, revision: number) => ({ ...at, revision });

    frame(owned(AT, 1));
    frame(owned(CLOSED, 1));
    expect(button.heard).toContain('mousedown');

    // The camera can read the new person's open hand several times before this game update.
    frame(owned(AT, 2));
    expect(button.heard).not.toContain('click');

    // Only B's own close and release can click the button.
    frame(owned(CLOSED, 2));
    frame(owned(AT, 2));
    expect(button.heard.at(-1)).toBe('click');
    expect(button.heard.filter((event) => event === 'click')).toHaveLength(1);
  });

  it('let go somewhere else, the button is not clicked', () => {
    const { frame } = setup();
    const [a, b] = [new Box('button'), new Box('button')];
    const row = new Box('div', [a, b]);
    under = a;
    frame(AT);
    frame(CLOSED);
    under = b;
    frame({ ...CLOSED, x: 0.6 });
    frame({ ...AT, x: 0.6 });
    // What was pressed hears the whole drag, as a view that captured the mouse does.
    expect(a.heard).toEqual([
      ...['pointermove', 'mousemove', 'pointerdown', 'mousedown'],
      ...['pointermove', 'mousemove', 'pointerup', 'mouseup'],
    ]);
    expect(b.heard).toEqual([]);
    // As with a mouse, the click goes to what both were on.
    expect(row.heard).toEqual(['click']);
  });

  it('a hand closed when the panel opens presses only once it has opened', () => {
    const { frame } = setup();
    const button = new Box('button');
    under = button;
    // The fist that pressed E to open the workspace.
    frame(CLOSED);
    frame(CLOSED);
    expect(mark.pressed).toBe(false);
    frame(AT);
    expect(button.heard).toEqual(['pointermove', 'mousemove']);
    frame(CLOSED);
    expect(button.heard.at(-1)).toBe('mousedown');
    // Lost from sight and back closed: it must open again first.
    frame(null);
    frame(CLOSED);
    frame(AT);
    expect(button.heard.filter((type) => type === 'mousedown')).toHaveLength(1);
    expect(button.heard).not.toContain('click');
  });

  it('a press the other hand takes over from is let go of, and the other hand must open first', () => {
    const { frame } = setup();
    const [a, b] = [new Box('button'), new Box('button')];
    const row = new Box('div', [a, b]);
    under = a;
    frame(AT);
    frame(CLOSED);
    // SimLab gives no pointer for the reading in which another hand takes it (gameHand.ts).
    frame(null);
    under = b;
    frame({ ...CLOSED, x: 0.9 });
    frame({ ...CLOSED, x: 0.9 });
    expect(a.heard).toEqual(PRESSED_THEN_CANCELLED);
    expect(b.heard).toEqual(['pointermove', 'mousemove']);
    expect(row.heard).toEqual([]);
    frame({ ...AT, x: 0.9 });
    frame({ ...CLOSED, x: 0.9 });
    expect(b.heard.at(-1)).toBe('mousedown');
  });

  it('a closed hand moved up or down scrolls the list it pressed, and clicks nothing', () => {
    const { frame } = setup();
    const button = new Box('button');
    const list = new Box('div', [button]);
    Object.assign(list, {
      scrollHeight: 900,
      clientHeight: 300,
      scrollTop: 100,
      overflowY: 'auto',
    });
    under = button;
    frame(AT);
    frame(CLOSED);
    // A hand that closes moves a little (10 px): no scroll, and the press still clicks.
    frame({ ...CLOSED, y: 0.48 });
    frame({ ...AT, y: 0.48 });
    expect(list.scrollTop).toBe(100);
    expect(button.heard.at(-1)).toBe('click');
    button.heard.length = 0;
    // Farther: the list follows the hand, 40 then 50 px up.
    frame({ ...CLOSED, y: 0.48 });
    frame({ ...CLOSED, y: 0.4 });
    frame({ ...CLOSED, y: 0.3 });
    expect(list.scrollTop).toBe(190);
    frame({ ...AT, y: 0.3 });
    expect(button.heard.slice(-2)).toEqual(['pointerup', 'mouseup']);
    expect([...button.heard, ...list.heard]).not.toContain('click');
  });

  it('a cancelled press takes no focus', () => {
    const { frame } = setup();
    const button = new Box('button');
    button.addEventListener('mousedown', (event) => event.preventDefault());
    under = button;
    frame(AT);
    frame(CLOSED);
    expect(button.focused).toBe(0);
  });

  it('a list takes its next option at each press', () => {
    const { frame } = setup();
    const select = new Box('select');
    select.options = ['a', 'b', 'c'];
    select.selectedIndex = 2;
    under = select;
    frame(AT);
    frame(CLOSED);
    frame(AT);
    expect(select.selectedIndex).toBe(0);
    expect(select.heard.slice(-3)).toEqual(['click', 'input', 'change']);
  });

  it('a disabled control, the world behind the panel and a paused game take nothing', () => {
    const { frame, session, world } = setup();
    const off = new Box('button');
    off.disabled = true;
    for (const target of [off, world]) {
      under = target;
      frame(AT);
      frame(CLOSED);
      frame(AT);
      expect(target.heard).toEqual([]);
    }
    const button = new Box('button');
    under = button;
    session.paused = true;
    frame({ ...AT, x: 0.7 });
    frame(CLOSED);
    frame(AT);
    expect(mark.hidden).toBe(true);
    expect(button.heard).toEqual([]);
  });

  it('no panel: the mark hides, the hands are not asked and nothing is sent', () => {
    const { frame, openPanel, told } = setup();
    const button = new Box('button');
    under = button;
    frame(AT);
    expect(told).toEqual(['panel']);
    frame(CLOSED);
    openPanel(false);
    frame(AT);
    frame(CLOSED);
    frame(AT);
    expect(mark.hidden).toBe(true);
    expect(told).toEqual(['panel', 'panel']);
    // Pressed when the panel closed: given up, no release, no click.
    expect(button.heard).toEqual(PRESSED_THEN_CANCELLED);
  });
});
