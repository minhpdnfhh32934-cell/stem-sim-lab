import { afterEach, expect, it } from 'vitest';
import { useGemmaPrefs } from './gemmaPrefs';

const KEY = 'stemsim.gemma-prefs';
const saved = (version: number, unloadAfterMin: number) => {
  const state = { answerLength: 'short', unloadAfterMin };
  localStorage.setItem(KEY, JSON.stringify({ state, version }));
};

afterEach(() => {
  localStorage.removeItem(KEY);
  useGemmaPrefs.setState(useGemmaPrefs.getInitialState());
});

it('Gemma leaves the memory after 5 idle minutes unless the learner keeps it (#481)', async () => {
  expect(useGemmaPrefs.getInitialState().unloadAfterMin).toBe(5);
  // The old default, saved along with another setting, was never a choice; 15 minutes was.
  saved(1, 0);
  await useGemmaPrefs.persist.rehydrate();
  expect(useGemmaPrefs.getState()).toMatchObject({ answerLength: 'short', unloadAfterMin: 5 });
  saved(1, 15);
  await useGemmaPrefs.persist.rehydrate();
  expect(useGemmaPrefs.getState().unloadAfterMin).toBe(15);
  // "Giữ luôn" chosen from now on stays.
  saved(2, 0);
  await useGemmaPrefs.persist.rehydrate();
  expect(useGemmaPrefs.getState().unloadAfterMin).toBe(0);
});
