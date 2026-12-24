import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTrailingRedraw } from './useTrailingRedraw';

const drawn: number[] = [];

function Harness(props: { revision: number; graph: string; urgent?: boolean }) {
  const { revision, graph, urgent } = props;
  useTrailingRedraw(
    () => {
      drawn.push(revision);
    },
    revision,
    10,
    graph,
    urgent,
  );
  return null;
}

afterEach(() => {
  drawn.length = 0;
  vi.useRealTimers();
});

describe('useTrailingRedraw', () => {
  it('draws immediately when allowed and schedules one trailing draw with the latest data', async () => {
    vi.useFakeTimers();
    const view = render(<Harness revision={0} graph="speed" />);
    expect(drawn).toEqual([0]);

    view.rerender(<Harness revision={1} graph="speed" />);
    await act(() => vi.advanceTimersByTime(20));
    view.rerender(<Harness revision={2} graph="speed" />);
    expect(drawn).toEqual([0]);
    expect(vi.getTimerCount()).toBe(1);

    await act(() => vi.advanceTimersByTime(79));
    expect(drawn).toEqual([0]);
    await act(() => vi.advanceTimersByTime(1));
    expect(drawn).toEqual([0, 2]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('draws every change at once while the learner drags the time bar', () => {
    vi.useFakeTimers();
    const view = render(<Harness revision={0} graph="speed" />);
    view.rerender(<Harness revision={1} graph="speed" urgent />);
    view.rerender(<Harness revision={2} graph="speed" urgent />);
    expect(drawn).toEqual([0, 1, 2]);
  });

  it('a draw at once takes the place of the one that was waiting', async () => {
    vi.useFakeTimers();
    const view = render(<Harness revision={0} graph="speed" />);
    view.rerender(<Harness revision={1} graph="speed" />);
    expect(vi.getTimerCount()).toBe(1);
    view.rerender(<Harness revision={2} graph="speed" urgent />);
    await act(() => vi.advanceTimersByTime(200));
    expect(drawn).toEqual([0, 2]);
  });

  it('replaces a pending draw on graph change and cancels it on unmount', async () => {
    vi.useFakeTimers();
    const view = render(<Harness revision={0} graph="speed" />);
    view.rerender(<Harness revision={1} graph="speed" />);
    await act(() => vi.advanceTimersByTime(20));
    view.rerender(<Harness revision={2} graph="position" />);
    expect(drawn).toEqual([0]);
    expect(vi.getTimerCount()).toBe(1);

    await act(() => vi.advanceTimersByTime(79));
    expect(drawn).toEqual([0]);
    await act(() => vi.advanceTimersByTime(1));
    expect(drawn).toEqual([0, 2]);

    view.rerender(<Harness revision={3} graph="position" />);
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    await act(() => vi.advanceTimersByTime(100));
    expect(drawn).toEqual([0, 2]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
