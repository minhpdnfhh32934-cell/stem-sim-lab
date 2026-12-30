import { afterEach, describe, expect, it, vi } from 'vitest';
import strings from '../../content/strings.json';
import { createTexts } from '../../core/i18n';
import type { StationView } from '../../gameplay/experiment/StationSystem';
import { fakeDocument } from './fakeDom';
import type { FakeEl } from './fakeDom';
import { LiveGraph } from './LiveGraph';

afterEach(() => vi.unstubAllGlobals());

describe('the graph title', () => {
  it('calls the graph live only while a run is going, in both languages', () => {
    vi.stubGlobal('document', fakeDocument());
    const definition = {
      graphs: [{ id: 'force-extension', title: 'Force vs extension' }],
      monitor: 'force-extension',
    };
    const states = ['configured', 'running', 'completed', 'stopped'] as const;

    for (const language of ['en', 'vi'] as const) {
      const texts = createTexts(strings, () => language);
      const labels =
        language === 'en'
          ? { live: 'Live graph', ended: 'Graph' }
          : { live: 'Đồ thị trực tiếp', ended: 'Đồ thị' };
      const graph = new LiveGraph(texts);
      for (const state of states) {
        graph.show({ definition, session: { state, run: null } } as unknown as StationView);
        const title = (graph.root.children[0] as unknown as FakeEl).textContent;
        expect(title).toBe(
          `${state === 'running' ? labels.live : labels.ended}: Force vs extension`,
        );
      }
    }
  });
});
