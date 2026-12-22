/**
 * The window this needs: its navigator's automation flag, its document and the prototypes the lock
 * lives on (a browser window; a stand-in in the unit test).
 */
export interface LockWindow {
  readonly navigator: { readonly webdriver?: boolean };
  readonly document: Document;
  readonly Document: { readonly prototype: Document };
  readonly Element: { readonly prototype: Element };
  readonly Event: typeof Event;
  readonly MouseEvent: { readonly prototype: MouseEvent };
  setTimeout(handler: () => void, ms: number): unknown;
  addEventListener(type: 'mousemove', listener: (event: MouseEvent) => void, capture: true): void;
}

/**
 * Pointer lock as the page sees it, without the operating system's (2026-12-01). Under automation
 * (`navigator.webdriver`: Playwright, the e2e suite, the probes and benches) Edge's real lock
 * confines the machine's own cursor to the test browser's window — a headless one too: its hidden
 * window stands in the screen's top-left corner — and keeps pulling it there (Phú's cursor, caught
 * in that quarter of the screen while the suite ran). The page gets the same API instead:
 * `requestPointerLock` locks an element, `document.pointerLockElement` reports it (while it is in
 * the page), `exitPointerLock` frees it, and `pointerlockchange` fires on the document after each
 * change, a task later, as a browser's does. Mouse moves keep their own movementX/Y, except the
 * first after a lock: a real lock measures it from the locked element's middle, not from where the
 * mouse last was unlocked (a click at the middle taking the lock turns nothing). A player's
 * browser (no webdriver) is left as it is, and so is a lock a test put there first. Returns whether
 * it was installed.
 */
export function emulatePointerLockUnderAutomation(win: LockWindow): boolean {
  if (win.navigator.webdriver !== true) return false;
  // A test that brings its own lock (e2e/pointer-lock.spec.ts holds the grants back) keeps it.
  const own: unknown = Object.getOwnPropertyDescriptor(
    win.Element.prototype,
    'requestPointerLock',
  )?.value;
  if (typeof own === 'function' && !isNative(own)) return false;
  const doc = win.document;
  const lock: { element: Element | null } = { element: null };
  const changed = () =>
    win.setTimeout(() => doc.dispatchEvent(new win.Event('pointerlockchange')), 0);
  // The first move under a new lock, measured from the element's middle (`fresh` until it comes).
  const first = { fresh: false, event: null as MouseEvent | null, x: 0, y: 0 };
  win.addEventListener(
    'mousemove',
    (event) => {
      if (!first.fresh || lock.element === null) return;
      first.fresh = false;
      const box = lock.element.getBoundingClientRect();
      first.event = event;
      first.x = event.clientX - (box.left + box.width / 2);
      first.y = event.clientY - (box.top + box.height / 2);
    },
    true,
  );
  measuredFromMiddle(
    win.MouseEvent.prototype,
    'movementX',
    () => first.event,
    () => first.x,
  );
  measuredFromMiddle(
    win.MouseEvent.prototype,
    'movementY',
    () => first.event,
    () => first.y,
  );
  Object.defineProperty(win.Document.prototype, 'pointerLockElement', {
    configurable: true,
    get(this: Document) {
      return this === doc && lock.element?.isConnected === true ? lock.element : null;
    },
  });
  win.Element.prototype.requestPointerLock = function (this: Element) {
    if (lock.element !== this) {
      lock.element = this;
      first.fresh = true;
      changed();
    }
    return Promise.resolve();
  };
  win.Document.prototype.exitPointerLock = function () {
    if (lock.element === null) return;
    lock.element = null;
    changed();
  };
  return true;
}

/** A movement getter that gives the measured value for the one event measured, its own otherwise. */
function measuredFromMiddle(
  proto: MouseEvent,
  key: 'movementX' | 'movementY',
  event: () => MouseEvent | null,
  value: () => number,
): void {
  const own = Object.getOwnPropertyDescriptor(proto, key);
  Object.defineProperty(proto, key, {
    configurable: true,
    get(this: MouseEvent) {
      return this === event() ? value() : ((own?.get?.call(this) as number | undefined) ?? 0);
    },
  });
}

/** Whether a function is the browser's own (its source is not given), not one a page or test made. */
function isNative(fn: unknown): boolean {
  return /\{\s*\[native code\]\s*\}/.test(Function.prototype.toString.call(fn));
}
