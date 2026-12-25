import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCanvas, type DrawContext } from './useCanvas';

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);

let queue = new Map<number, FrameRequestCallback>();
let nextId = 0;
let now = 0;
/** A 60 Hz screen. */
function frames(n: number) {
  act(() => {
    for (let i = 0; i < n; i++) {
      const due = [...queue.values()];
      queue = new Map();
      now = Math.max(now, performance.now()) + 1000 / 60;
      for (const cb of due) cb(now);
    }
  });
}

beforeEach(() => {
  queue = new Map();
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    queue.set(++nextId, cb);
    return nextId;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
    queue.delete(id);
  });
  const ctx = { setTransform() {}, clearRect() {} };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function Canvas({
  animate,
  data,
  draw,
}: {
  animate: boolean;
  data: number;
  draw: (d: DrawContext) => void;
}) {
  const ref = useCanvas(draw, animate, [data]);
  return <canvas ref={ref} />;
}

describe('useCanvas (#402)', () => {
  it('without animate: no frame loop, one picture, and a new one when its data change', () => {
    const draw = vi.fn();
    const { rerender } = render(<Canvas animate={false} data={1} draw={draw} />);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
    frames(30);
    expect(draw).toHaveBeenCalledTimes(1);
    rerender(<Canvas animate={false} data={2} draw={draw} />);
    expect(draw).toHaveBeenCalledTimes(2);
    expect(queue.size).toBe(0);
  });

  it('a canvas taken away and brought back is drawn, and drawn again when its data change', () => {
    const draw = vi.fn();
    function Lesson({ valid, data }: { valid: boolean; data: number }) {
      const ref = useCanvas(draw, false, [data]);
      return valid ? <canvas ref={ref} /> : <p>Hãy sửa lại số liệu.</p>;
    }
    const { rerender } = render(<Lesson valid data={1} />);
    rerender(<Lesson valid={false} data={2} />);
    expect(draw).toHaveBeenCalledTimes(1);
    rerender(<Lesson valid data={3} />);
    expect(draw).toHaveBeenCalledTimes(2);
    rerender(<Lesson valid data={4} />);
    expect(draw).toHaveBeenCalledTimes(3);
  });

  it('reads each theme colour once a picture, and again for the next one', () => {
    let accent = 'red';
    const getPropertyValue = vi.fn(() => accent);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ getPropertyValue } as never);
    const seen: string[] = [];
    const draw = ({ css }: DrawContext) => {
      for (let i = 0; i < 50; i++) seen.push(css('--accent'));
    };
    const { rerender } = render(<Canvas animate={false} data={1} draw={draw} />);
    expect(getPropertyValue).toHaveBeenCalledTimes(1);
    accent = 'blue';
    rerender(<Canvas animate={false} data={2} draw={draw} />);
    expect(seen.at(-1)).toBe('blue');
    expect(getPropertyValue).toHaveBeenCalledTimes(2);
  });

  it('with animate: a picture every frame; turned off, the loop stops on a last picture', () => {
    const draw = vi.fn();
    const { rerender } = render(<Canvas animate data={1} draw={draw} />);
    frames(10);
    expect(draw).toHaveBeenCalledTimes(10);
    rerender(<Canvas animate={false} data={1} draw={draw} />);
    expect(draw).toHaveBeenCalledTimes(11);
    frames(10);
    expect(draw).toHaveBeenCalledTimes(11);
    expect(queue.size).toBe(0);
  });
});
