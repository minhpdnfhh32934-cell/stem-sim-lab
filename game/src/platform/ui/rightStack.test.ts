import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ensureRightStack, releaseRightStack } from './rightStack';

class FakeEl {
  className = '';
  parentElement: FakeEl | null = null;
  readonly children: FakeEl[] = [];
  constructor(readonly tag: string) {}
  append(...nodes: FakeEl[]) {
    for (const node of nodes) {
      node.remove();
      node.parentElement = this;
      this.children.push(node);
    }
  }
  remove() {
    if (!this.parentElement) return;
    const i = this.parentElement.children.indexOf(this);
    if (i >= 0) this.parentElement.children.splice(i, 1);
    this.parentElement = null;
  }
  get childElementCount(): number {
    return this.children.length;
  }
  querySelector(selector: string): FakeEl | null {
    if (selector === ':scope > .hud-right-stack') {
      return (
        this.children.find((c) => c.className.split(/\s+/).includes('hud-right-stack')) ?? null
      );
    }
    return null;
  }
}

beforeAll(() => {
  vi.stubGlobal('document', { createElement: (tag: string) => new FakeEl(tag) });
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe('top-right HUD stack (task panel, guide box, docked objective)', () => {
  it('mounts task panel and docked objective in one shared flex stack and releases it when empty', () => {
    const app = new FakeEl('div');
    const taskPanel = new FakeEl('aside');
    taskPanel.className = 'task-panel';
    const objective = new FakeEl('section');
    objective.className = 'hud-objective docked';

    const stackForTasks = ensureRightStack(app as unknown as HTMLElement);
    const stackForObjective = ensureRightStack(app as unknown as HTMLElement);
    expect(stackForObjective).toBe(stackForTasks);

    stackForTasks.append(taskPanel as unknown as HTMLElement);
    stackForObjective.append(objective as unknown as HTMLElement);
    expect(app.children).toHaveLength(1);
    expect((stackForTasks as unknown as FakeEl).children).toEqual([taskPanel, objective]);

    objective.remove();
    releaseRightStack(app as unknown as HTMLElement);
    expect(app.children).toHaveLength(1); // still holds taskPanel

    taskPanel.remove();
    releaseRightStack(app as unknown as HTMLElement);
    expect(app.children).toHaveLength(0);
  });

  it('stacks task panel and docked objective in CSS with no hardcoded overlap offset and hides under Explain/Inspect', () => {
    const css = readFileSync('src/platform/ui/styles.css', 'utf8');
    const stackBlock = /\.hud-right-stack\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(stackBlock).toMatch(/display:\s*flex/);
    expect(stackBlock).toMatch(/flex-direction:\s*column/);
    expect(stackBlock).toMatch(/gap:/);

    const dockedBlock = /\.hud-objective\.docked\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(dockedBlock).toMatch(/position:\s*static/);
    expect(dockedBlock).not.toMatch(/top:\s*72px/);

    expect(css).toMatch(/#app:has\(\.explain:not\(\.hidden\)\)\s*\.hud-right-stack/);
    expect(css).toMatch(/#app:has\(\.inspect:not\(\.hidden\)\)\s*\.hud-right-stack/);
  });
});
