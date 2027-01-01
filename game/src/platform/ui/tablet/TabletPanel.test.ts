import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENGLISH } from '../../../core/i18n';
import type { Game } from '../../../game/Game';
import type { StationView } from '../../../gameplay/experiment/StationSystem';
import { FakeEl } from '../fakeDom';
import { TabletPanel } from './TabletPanel';

const attributes = new WeakMap<FakeEl, Map<string, string>>();

function element(tag: string): FakeEl {
  const node = new FakeEl(tag);
  const values = new Map<string, string>();
  attributes.set(node, values);
  Object.defineProperty(node, 'setAttribute', {
    value: (name: string, value: string) => values.set(name, value),
  });
  return node;
}

function guide(view: StationView): FakeEl {
  const document = element('#document') as FakeEl & {
    createElement: (tag: string) => FakeEl;
  };
  Object.defineProperty(document, 'createElement', { value: element });
  vi.stubGlobal('document', document);
  const panel = new TabletPanel(
    undefined as unknown as HTMLElement,
    { texts: ENGLISH } as unknown as Game,
    undefined as unknown as HTMLElement,
    () => Promise.resolve(),
  ) as unknown as {
    body: FakeEl;
    renderGuide: (view: StationView) => void;
  };
  panel.renderGuide(view);
  return panel.body;
}

afterEach(() => vi.unstubAllGlobals());

describe('the tablet guide', () => {
  it('uses the station next step and shows a completed continue as done', () => {
    const view = (next: number, run: object | null = {}) =>
      ({
        definition: { name: "Hooke's law" },
        setup: [{ step: { instruction: 'Fit the optional clamp.' }, done: false }],
        checklist: [
          { instruction: 'Check the apparatus.', done: true },
          { instruction: 'Run the experiment.', done: true },
          { instruction: 'Read the board.', done: false },
        ],
        next,
        session: { run },
      }) as unknown as StationView;

    // Nothing run yet: the setup step still open is the one to do.
    const before = guide(view(0, null)).children[1]!.children;
    expect(attributes.get(before[0]!)?.get('aria-current')).toBe('step');

    const afterRun = guide(view(2));
    const rows = afterRun.children[1]!.children;
    expect(attributes.get(rows[0]!)?.has('aria-current')).toBe(false);
    expect(attributes.get(rows[3]!)?.get('aria-current')).toBe('step');

    const continued = guide(view(3, null));
    const continuedRows = continued.children[1]!.children;
    expect(continuedRows.some((row) => attributes.get(row)?.has('aria-current'))).toBe(false);
    expect(continued.children[2]?.className).toBe('lab-tablet-done');
  });
});
