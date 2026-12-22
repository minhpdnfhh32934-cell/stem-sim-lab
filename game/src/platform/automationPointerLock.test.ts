import { describe, expect, it } from 'vitest';
import { emulatePointerLockUnderAutomation, type LockWindow } from './automationPointerLock';

/** A window of stand-ins: a document and elements on their own prototypes, timers run by hand. */
function fakeWindow(webdriver: boolean | undefined) {
  class FakeElement {
    isConnected = true;
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1280, height: 720 };
    }
  }
  /** A mouse move as the browser makes it: its movement from where the mouse last was. */
  class FakeMouseEvent {
    constructor(
      readonly clientX: number,
      readonly clientY: number,
      private readonly moved: [number, number],
    ) {}
    get movementX() {
      return this.moved[0];
    }
    get movementY() {
      return this.moved[1];
    }
  }
  const moveListeners: ((event: MouseEvent) => void)[] = [];
  class FakeDocument {
    readonly events: string[] = [];
    dispatchEvent(event: { type: string }) {
      this.events.push(event.type);
      return true;
    }
  }
  const timers: (() => void)[] = [];
  const document = new FakeDocument();
  const win = {
    navigator: webdriver === undefined ? {} : { webdriver },
    document,
    Document: FakeDocument,
    Element: FakeElement,
    MouseEvent: FakeMouseEvent,
    addEventListener: (_type: string, listener: (event: MouseEvent) => void) =>
      moveListeners.push(listener),
    Event: class {
      constructor(readonly type: string) {}
    },
    setTimeout: (handler: () => void) => timers.push(handler),
  } as unknown as LockWindow;
  const run = () => timers.splice(0).forEach((t) => t());
  const doc = document as unknown as Document & { events: string[] };
  const element = () => new FakeElement() as unknown as Element;
  /** A move to (x, y) that the browser measured as `moved`, seen first by the window's listener. */
  const move = (x: number, y: number, moved: [number, number]) => {
    const event = new FakeMouseEvent(x, y, moved) as unknown as MouseEvent;
    for (const listener of moveListeners) listener(event);
    return event;
  };
  return { win, doc, element, run, move };
}

describe('pointer lock under automation', () => {
  it('locks and frees in the page, a change event a task later, never asking the system', async () => {
    const { win, doc, element, run } = fakeWindow(true);
    expect(emulatePointerLockUnderAutomation(win)).toBe(true);
    const canvas = element();
    expect(doc.pointerLockElement).toBeNull();
    await canvas.requestPointerLock();
    expect(doc.pointerLockElement).toBe(canvas);
    expect(doc.events).toEqual([]); // not yet: a task later
    run();
    expect(doc.events).toEqual(['pointerlockchange']);
    await canvas.requestPointerLock(); // already locked: no change
    doc.exitPointerLock();
    run();
    expect(doc.pointerLockElement).toBeNull();
    expect(doc.events).toEqual(['pointerlockchange', 'pointerlockchange']);
    doc.exitPointerLock(); // nothing locked: no change
    run();
    expect(doc.events).toHaveLength(2);
  });

  it('reports no lock once the locked element has left the page', async () => {
    const { win, doc, element } = fakeWindow(true);
    emulatePointerLockUnderAutomation(win);
    const canvas = element() as Element & { isConnected: boolean };
    await canvas.requestPointerLock();
    canvas.isConnected = false;
    expect(doc.pointerLockElement).toBeNull();
  });

  it('measures the first move under a lock from the element’s middle, the rest as they come', async () => {
    const { win, element, move } = fakeWindow(true);
    emulatePointerLockUnderAutomation(win);
    const canvas = element();
    expect(move(151, 400, [-148, -88]).movementX).toBe(-148); // unlocked: its own
    await canvas.requestPointerLock();
    // A click at the middle taking the mouse from the menu, 489 px away: no turn.
    const click = move(640, 360, [489, -40]);
    expect([click.movementX, click.movementY]).toEqual([0, 0]);
    const next = move(650, 355, [10, -5]);
    expect([next.movementX, next.movementY]).toEqual([10, -5]);
    expect([click.movementX, click.movementY]).toEqual([0, 0]); // read again: still measured
    await canvas.requestPointerLock(); // already locked: not a new lock
    expect(move(660, 355, [10, 0]).movementX).toBe(10);
    win.document.exitPointerLock();
    await canvas.requestPointerLock();
    expect(move(700, 400, [40, 45]).movementX).toBe(60);
  });

  it('keeps a lock a test put there first', () => {
    const { win } = fakeWindow(true);
    const theirs = () => Promise.resolve();
    win.Element.prototype.requestPointerLock = theirs;
    expect(emulatePointerLockUnderAutomation(win)).toBe(false);
    expect(
      Object.getOwnPropertyDescriptor(win.Element.prototype, 'requestPointerLock')?.value,
    ).toBe(theirs);
  });

  it('leaves a player’s browser alone', () => {
    for (const webdriver of [false, undefined]) {
      const { win } = fakeWindow(webdriver);
      expect(emulatePointerLockUnderAutomation(win)).toBe(false);
      expect(Object.hasOwn(win.Element.prototype, 'requestPointerLock')).toBe(false);
      expect(Object.hasOwn(win.Document.prototype, 'pointerLockElement')).toBe(false);
    }
  });
});
