import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSimStore } from '@/app/sim/simStore';
import { KIND } from './model';
import { travellingWave } from './scenes';
import Travel3DView from './Travel3DView';

vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: ({ caption }: { caption?: string }) => <p data-testid="caption">{caption}</p>,
}));
vi.mock('../view3d/place', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../view3d/place')>()),
  usePlace: () => null,
}));

afterEach(() => {
  useSimStore.setState({ params: {} });
});

it('the caption of the longitudinal wave speaks of its spring, never of a string', () => {
  useSimStore.setState({ params: { ...travellingWave.defaults, kind: KIND.longitudinal } });
  render(<Travel3DView />);
  const caption = screen.getByTestId('caption').textContent;
  expect(caption).toContain('lò xo');
  expect(caption).not.toContain('dây');
});
