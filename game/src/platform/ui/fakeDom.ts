// A hand-made DOM for view tests (imported only by *.test.ts files): the project's tests run
// without a browser. Only what those views call; layout and focus do nothing.

export class FakeEl {
  className = '';
  textContent = '';
  value = '';
  disabled = false;
  hidden = false;
  placeholder = '';
  readonly dataset: Record<string, string> = {};
  children: FakeEl[] = [];
  readonly style: Record<string, unknown> = { setProperty() {} };
  private readonly handlers = new Map<string, (event: unknown) => void>();
  constructor(readonly tag: string) {}
  private names = () => this.className.split(/\s+/).filter(Boolean);
  readonly classList = {
    contains: (n: string) => this.names().includes(n),
    add: (n: string) => (this.className = [...new Set([...this.names(), n])].join(' ')),
    remove: (n: string) =>
      (this.className = this.names()
        .filter((x) => x !== n)
        .join(' ')),
    toggle: (n: string, on = !this.names().includes(n)) =>
      on ? this.classList.add(n) : this.classList.remove(n),
  };
  get lastElementChild(): FakeEl | null {
    return this.children.at(-1) ?? null;
  }
  append(...nodes: (FakeEl | string)[]) {
    for (const node of nodes) if (node instanceof FakeEl) this.children.push(node);
  }
  replaceChildren(...nodes: FakeEl[]) {
    this.children = nodes;
  }
  addEventListener(type: string, fn: (event: unknown) => void) {
    this.handlers.set(type, fn);
  }
  /** Runs the handler of an event as the browser would. */
  fire(type: string, event: object = {}) {
    this.handlers.get(type)?.({ stopPropagation() {}, preventDefault() {}, ...event });
  }
  setAttribute() {}
  removeEventListener() {}
  remove() {}
  getAnimations = () => [];
  focus() {}
  blur() {}
  querySelector(selector: string): FakeEl | null {
    return this.all(selector.replace(/^\./, ''))[0] ?? null;
  }
  /** Every element inside it with the class. */
  all(className: string): FakeEl[] {
    return this.children.flatMap((c) => [
      ...(c.classList.contains(className) ? [c] : []),
      ...c.all(className),
    ]);
  }
}

/** A `document` that makes them. */
export const fakeDocument = () =>
  Object.assign(new FakeEl('#document'), {
    createElement: (tag: string) => new FakeEl(tag),
    createElementNS: (_ns: string, tag: string) => new FakeEl(tag),
  });
