import { afterEach, expect, it, vi } from 'vitest';
import { bootTestGame } from '../../game/testing';
import { OPEN_SUBJECTS } from '../../content/openSubjects';
import { ExperimentCatalog } from './ExperimentCatalog';
import { type FakeEl, fakeDocument } from './fakeDom';

afterEach(() => vi.unstubAllGlobals());

it('the catalog counts an experiment that stands in two topics once: all of them can be done', async () => {
  vi.stubGlobal('document', fakeDocument());
  const { game } = await bootTestGame({ openSubjects: OPEN_SUBJECTS });
  await game.newGame('researcher-male');
  await game.loadLab();
  const all = game.content.experiments.all().map((e) => e.id);
  const listed = game.content.topics.all().flatMap((t) => t.experiments);
  expect(listed.length).toBeGreaterThan(all.length); // Newton's second law, in two topics
  game.state.progression.completedExperiments.push(...all);
  expect(game.save()?.ok).toBe(true);

  const texts: (() => void)[] = [];
  const catalog = new ExperimentCatalog(
    game,
    (element, text) => {
      texts.push(() => (element.textContent = text()));
      return element;
    },
    () => undefined,
    () => texts.forEach((give) => give()),
  );
  await catalog.refresh();
  const progress = (catalog.root as unknown as FakeEl).all('menu-catalog-progress')[0];
  expect(progress?.textContent).toBe(
    `Your saved game: ${all.length} of ${all.length} experiments run to the end`,
  );
  game.dispose();
});
