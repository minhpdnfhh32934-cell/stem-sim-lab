import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePerfStore } from '@/perf/perfStore';
import { MachineInfoDialog } from './MachineInfo';

/** The value next to a row's name. */
const value = (name: string) => screen.getByText(name).nextElementSibling?.textContent;

/** Manual requestAnimationFrame queue on the test's own clock. */
let queue = new Map<number, FrameRequestCallback>();
let id = 0;
let now = 0;
function frames(n: number, ms: number) {
  for (let i = 0; i < n; i++) {
    now += ms;
    const due = [...queue.values()];
    queue = new Map();
    act(() => {
      for (const cb of due) cb(now);
    });
  }
}

beforeEach(() => {
  queue = new Map();
  now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    id += 1;
    queue.set(id, cb);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((k) => {
    queue.delete(k);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  usePerfStore.setState({ benchmark: null, preference: 'auto' });
});

describe('Tệp → Thông tin máy (#201, #402)', () => {
  it('shows the start-up benchmark when there is one', () => {
    usePerfStore.setState({
      benchmark: {
        cpuScore: 12.5,
        drawScore: 150,
        webgl2: true,
        cores: 8,
        tier: 'medium',
        measuredAt: '2026-12-09T08:00:00.000Z',
        durationMs: 1300,
      },
    });
    render(<MachineInfoDialog onClose={() => undefined} />);
    expect(value('Điểm đo hiệu năng')).toBe('CPU 12,5 · Vẽ 2D 150 · WebGL2: có · 8 luồng');
    // The pixel ratio names the cap of the tier in effect (Medium draws at most 1.5).
    expect(value('Tỉ lệ điểm ảnh')).toBe('1mức này vẽ tối đa 1,5');
  });

  it('shows a dash for every number it does not have', () => {
    render(<MachineInfoDialog onClose={() => undefined} />);
    expect(value('Điểm đo hiệu năng')).toBe('—');
    // jsdom has no WebGL: no renderer string, kind unknown.
    expect(value('GPU')).toBe('chưa rõ loại—');
    // Nothing counted yet.
    expect(value('Tần số vẽ màn hình')).toBe('—');
    // jsdom's user agent names no Chrome.
    expect(value('Chrome / WebView')).toBe('—');
    expect(value('Cửa sổ')).toBe(`${window.innerWidth} × ${window.innerHeight} px`);
  });

  it("counts the screen's frames over each second while it is open", () => {
    const { unmount } = render(<MachineInfoDialog onClose={() => undefined} />);
    frames(59, 1000 / 60);
    expect(value('Tần số vẽ màn hình')).toBe('—');
    frames(1, 1000 / 60);
    expect(value('Tần số vẽ màn hình')).toBe('60 Hz');
    frames(120, 1000 / 120);
    expect(value('Tần số vẽ màn hình')).toBe('120 Hz');
    unmount();
    expect(queue.size).toBe(0);
  });
});

describe('Chrome / WebView row', () => {
  const versionFor = (ua: string) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
    const { unmount } = render(<MachineInfoDialog onClose={() => undefined} />);
    const v = value('Chrome / WebView');
    unmount();
    return v;
  };

  it('reads Android WebView and desktop WebView2 user agents (a reduced one: major only)', () => {
    expect(
      versionFor(
        'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36',
      ),
    ).toBe('131.0.6778.39');
    expect(
      versionFor(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0',
      ),
    ).toBe('142');
  });
});
