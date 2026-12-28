import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { SceneKit } from '@/biology/view3d/kit';
import { Gas3DView } from './Gas3DView';
import type { GasSceneOptions } from './scene3d';
import { useGasStore } from './store';

const built: GasSceneOptions[] = [];
vi.mock('./scene3d', () => ({
  buildGasScene: (_: SceneKit, o: GasSceneOptions) => {
    built.push(o);
  },
}));
vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: ({ scene }: { scene: { build: (kit: SceneKit) => unknown; label: string } }) => {
    scene.build({} as SceneKit);
    return <p data-testid="label">{scene.label}</p>;
  },
}));
vi.mock('../view3d/place', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../view3d/place')>()),
  usePlace: () => null,
}));

afterEach(() => {
  cleanup();
  useGasStore.setState(useGasStore.getInitialState());
});

it('the description tells the state the picture is in, not the one it will end in', () => {
  render(<Gas3DView top={null} />);
  const said = (along: number) => {
    act(() => {
      useGasStore.setState({ along });
    });
    return screen.getByTestId('label').textContent.replace('Hai xi lanh: ', '').split('; ');
  };
  const [first, start] = said(0);
  expect(first).toMatch(/^Trạng thái 1: p₁ = .* Pa, V₁ = .* L, T₁ = .* K$/);
  expect(start).toBe(first);
  expect(said(0.5)).toEqual([first, expect.stringMatching(/^Đang đổi: p = /)]);
  expect(said(1)).toEqual([first, expect.stringMatching(/^Trạng thái 2: p₂ = /)]);
});

it('the second cylinder is called what the time bar calls it: state 1, changing, state 2', () => {
  render(<Gas3DView top={null} />);
  const [first] = built[0]?.texts ?? [];
  const texts = (along: number) => built[0]?.at?.(along).texts ?? [];
  // At the start it holds the very same gas as the first one, and says so.
  expect(texts(0)).toEqual(first);
  expect(texts(0)[0]).toBe('Trạng thái 1');
  expect(texts(0.5)[0]).toBe('Đang đổi');
  expect(texts(1)[0]).toBe('Trạng thái 2');
});
