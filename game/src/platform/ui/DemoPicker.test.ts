import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTexts } from '../../core/i18n';
import type { Game } from '../../game/Game';
import { DemoPicker } from './DemoPicker';

// The "Thầy làm mẫu" button of the task panel: opens the picker (the followed experiment first),
// starts the demonstration of the chosen one, shows why when the teacher cannot. A hand-made DOM
// (the project's tests run without a browser).

class FakeEl {
  className = '';
  textContent = '';
  type = '';
  value = '';
  disabled = false;
  children: FakeEl[] = [];
  private readonly handlers = new Map<string, () => void>();
  constructor(readonly tag: string) {}
  private names = () => this.className.split(/\s+/).filter(Boolean);
  readonly classList = {
    contains: (n: string) => this.names().includes(n),
    add: (n: string) => (this.className = [...new Set([...this.names(), n])].join(' ')),
    remove: (n: string) =>
      (this.className = this.names()
        .filter((x) => x !== n)
        .join(' ')),
    toggle: (n: string, on?: boolean) => {
      const want = on ?? !this.names().includes(n);
      if (want) this.classList.add(n);
      else this.classList.remove(n);
      return want;
    },
  };
  get firstElementChild(): FakeEl | null {
    return this.children[0] ?? null;
  }
  append(...nodes: FakeEl[]) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: FakeEl[]) {
    this.children = nodes;
    if (this.tag === 'select') this.value = nodes[0]?.value ?? '';
  }
  addEventListener(type: string, fn: () => void) {
    this.handlers.set(type, fn);
  }
  click() {
    this.handlers.get('click')?.();
  }
  remove() {}
}

const find = (root: FakeEl, className: string): FakeEl => {
  if (root.className.split(/\s+/).includes(className)) return root;
  for (const child of root.children) {
    const found = child.children.length || child.className ? tryFind(child, className) : null;
    if (found) return found;
  }
  throw new Error(`no .${className}`);
};
const tryFind = (root: FakeEl, className: string): FakeEl | null => {
  try {
    return find(root, className);
  } catch {
    return null;
  }
};

describe('the teacher demo button', () => {
  beforeAll(() => {
    vi.stubGlobal('document', { createElement: (tag: string) => new FakeEl(tag) });
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  function picker(why: string | null) {
    const started: string[] = [];
    const guide = (id: string) => ({ definition: { id, name: `name ${id}` } });
    const game = {
      state: { player: { roomId: 'lab' } },
      content: { scenes: { all: () => [{ id: 'scene', kind: 'world', rooms: ['lab'] }] } },
      tasks: { active: { task: { id: 'guide.second' } } },
      wallScreen: { topics: () => [{ guides: [guide('first'), guide('second')] }] },
      texts: {
        ...createTexts({ vi: {}, en: {} }, () => 'en'),
        of: (o: { name: string }) => o.name,
      },
      language: 'en',
      volumes: { master: 100, voice: 100 },
      muted: true,
      demo: {
        current: null,
        start: (id: string) => {
          started.push(id);
          return why;
        },
      },
    } as unknown as Game;
    const p = new DemoPicker(game);
    return { p, started, root: p.root as unknown as FakeEl };
  }

  it('opens the picker with the followed experiment first, and starts the chosen one', () => {
    const { p, started, root } = picker(null);
    expect(find(root, 'demo-button').textContent).toBe('Teacher demo');
    expect(p.picking).toBe(false);
    find(root, 'demo-button').click();
    expect(p.picking).toBe(true);
    const select = find(root, 'demo-select');
    expect(select.children.map((o) => o.value)).toEqual(['second', 'first']);
    expect(select.value).toBe('second');
    find(root, 'demo-go').click();
    expect(started).toEqual(['second']);
    expect(p.picking).toBe(false);
  });

  it('says why when the teacher cannot, and keeps the picker open', () => {
    const { p, root } = picker('The teacher cannot demonstrate this one here.');
    find(root, 'demo-button').click();
    find(root, 'demo-go').click();
    expect(p.picking).toBe(true);
    expect(find(root, 'demo-note').textContent).toBe(
      'The teacher cannot demonstrate this one here.',
    );
    expect(find(root, 'demo-note').className).not.toContain('hidden');
  });
});
