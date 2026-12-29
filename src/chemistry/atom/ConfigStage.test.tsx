import { act, render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { usePeriodicStore } from '../periodic/store';
import { ConfigStage } from './ConfigStage';

it.each([
  [24, ['4s 1', '3d 5']], // Cr
  [29, ['4s 1', '3d 10']], // Cu
  [26, []], // Fe follows the rule
])('element %i: only the subshells that differ from the prediction are marked', (z, marked) => {
  act(() => {
    usePeriodicStore.setState({ selected: z });
  });
  const { container } = render(<ConfigStage />);
  const names = [...container.querySelectorAll('.is-exception [role="img"]')].map((e) =>
    (e.getAttribute('aria-label') ?? '').replace(' electron', ''),
  );
  expect(names.sort()).toEqual([...marked].sort());
});
