import { expect, it } from 'vitest';
import { useProgressStore } from './progressStore';

const KEY = 'stemsim.progress';

it('a save from before the practice problems still loads, and keeps version 1', async () => {
  const old = {
    visited: { freeFall: true },
    challenges: { 'freeFall.t2': 5 },
    predictions: { 'freeFall.h0': false },
  };
  useProgressStore.getState().reset();
  localStorage.setItem(KEY, JSON.stringify({ state: old, version: 1 }));
  await useProgressStore.persist.rehydrate();
  expect(useProgressStore.getState()).toMatchObject({ ...old, practice: {} });

  useProgressStore.getState().solvePractice('freeFall.rt-01');
  expect(JSON.parse(localStorage.getItem(KEY) ?? '')).toEqual({
    state: { ...old, practice: { 'freeFall.rt-01': true } },
    version: 1,
  });
  await useProgressStore.persist.rehydrate();
  expect(useProgressStore.getState().practice).toEqual({ 'freeFall.rt-01': true });
  useProgressStore.getState().reset();
  expect(useProgressStore.getState().practice).toEqual({});
});
