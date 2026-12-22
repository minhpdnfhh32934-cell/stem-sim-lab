import { afterEach, expect, it, vi } from 'vitest';
import { usePerfStore } from '@/perf/perfStore';
import { closeModule, openModule } from './moduleStore';
import type { ModuleView } from './types';

let arrive: (view: ModuleView) => void = () => undefined;
vi.mock('./registry', () => ({
  loadModule: () =>
    new Promise<ModuleView>((done) => {
      arrive = done;
    }),
}));

afterEach(() => {
  closeModule();
  usePerfStore.setState({ coarse: false, degraded: false });
});

it('a lesson opens at the learner’s quality, however slow the one before it was to the end (#481)', async () => {
  const opening = openModule('levelsOfLife');
  // The lesson being left still runs behind the skeleton, and is still measured.
  usePerfStore.setState({ coarse: true, degraded: true });
  arrive({ title: { vi: 'Bài', en: 'Lesson' }, Stage: () => null });
  await opening;
  expect(usePerfStore.getState()).toMatchObject({ coarse: false, degraded: false });
});
