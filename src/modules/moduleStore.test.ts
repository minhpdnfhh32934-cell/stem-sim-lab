import { afterEach, expect, it } from 'vitest';
import { usePerfStore } from '@/perf/perfStore';
import { closeModule, openModule } from './moduleStore';

afterEach(() => {
  closeModule();
  usePerfStore.setState({ coarse: false, degraded: false });
});

it('a lesson opens at the learner’s quality, however slow the one before it was to the end (#481)', async () => {
  const opening = openModule('levelsOfLife');
  // The lesson being left still runs behind the skeleton, and is still measured.
  usePerfStore.setState({ coarse: true, degraded: true });
  await opening;
  expect(usePerfStore.getState()).toMatchObject({ coarse: false, degraded: false });
});
