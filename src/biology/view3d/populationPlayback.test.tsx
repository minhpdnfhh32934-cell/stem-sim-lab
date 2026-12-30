import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Profiler, type ComponentType } from 'react';
import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModuleTimeline } from '@/app/layout/ModuleTimeline';
import { useSettingsStore } from '@/app/settings/settingsStore';
import type { BenchmarkResult } from '@/perf/benchmark';
import { usePerfStore } from '@/perf/perfStore';
import { withReducedMotion } from '@/ui/three/testing';
import { chromosomeClock } from '../chromosome/clock';
import { Chromosome3DView } from '../chromosome/chromosome3d/Chromosome3DView';
import { logisticClock, lvClock } from '../ecology/clock';
import { Logistic3DView } from '../ecology/logistic3d/Logistic3DView';
import { useLogistic3D } from '../ecology/logistic3d/store';
import { Lv3DView } from '../ecology/lv3d/Lv3DView';
import { useLv3D } from '../ecology/lv3d/store';
import { driftClock, hwClock } from '../genetics/clock';
import { Drift3DView } from '../genetics/drift3d/Drift3DView';
import { HardyWeinberg3DView } from '../genetics/hw3d/HardyWeinberg3DView';
import { linkageClock } from '../linkage/clock';
import { Linkage3DView } from '../linkage/linkage3d/Linkage3DView';
import { operonClock } from '../operon/clock';
import { Operon3DView } from '../operon/operon3d/Operon3DView';
import { crossClock } from '../sexlinked/clock';
import { SexLinked3DView } from '../sexlinked/sexlinked3d/SexLinked3DView';
import { useBio3DHealth } from './prefs';
import type { SpanClock } from './spanClock';
import { resetWebgl2Cache } from './support';

vi.mock('@/ui/charts/uplot', () => ({
  SERIES_VARS: ['--chart-1', '--chart-2', '--chart-3', '--chart-4'],
  loadUPlot: () => new Promise(() => undefined),
}));
/** Pictures drawn so far. */
let pictures = 0;
// jsdom has no WebGL.
vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof THREE>();
  function WebGLRenderer() {
    return {
      domElement: document.createElement('canvas'),
      localClippingEnabled: false,
      setPixelRatio: () => undefined,
      setSize: () => undefined,
      render: () => {
        pictures++;
      },
      dispose: () => undefined,
      info: {
        memory: { geometries: 0, textures: 0 },
        programs: [],
        render: { calls: 0, triangles: 0 },
      },
    };
  }
  return { ...three, WebGLRenderer };
});

/** The page's frames, by hand. Beats of one `act` run before React can show anything (a slow page). */
let queue = new Map<number, FrameRequestCallback>();
let id = 0;
let now = 0;
function beat(ms = 1000 / 60) {
  now += ms;
  const due = [...queue.values()];
  queue = new Map();
  for (const cb of due) cb(now);
}
const beats = (n: number, ms?: number) => {
  for (let i = 0; i < n; i++)
    act(() => {
      beat(ms);
    });
};

const benchmark: BenchmarkResult = {
  cpuScore: 1,
  drawScore: 1,
  webgl2: true,
  cores: 4,
  tier: 'medium',
  measuredAt: '2026-12-25T00:00:00.000Z',
  durationMs: 1,
};

beforeEach(() => {
  queue = new Map();
  now = performance.now();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    queue.set(++id, cb);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((k) => {
    queue.delete(k);
  });
  useSettingsStore.setState({ uiMode: 'advanced', locale: 'vi' });
  usePerfStore.setState({ preference: 'medium', benchmark, degraded: false, coarse: false });
  useBio3DHealth.setState({ failed: false });
  resetWebgl2Cache();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** What the picture shows now (the scene itself). */
interface Drawn {
  t: number;
  generation: number;
  /** Figures drawn: one herd (logistic growth), or the prey and the predators. */
  drawn: number | Record<string, number>;
  /** Genetic drift: one per island. */
  fates: string[];
  /** The gauges' liquid heights and signed arrows: one, or one per species. */
  fill: number | Record<string, number>;
  arrow: number | Record<string, number>;
  /** Predator and prey: the bright point on the phase board, as shares of its x and y axes. */
  bead?: [number, number];
}
const drawn = <K extends keyof Drawn>(key: K): Drawn[K] => {
  const s = window.__simlabBio3d?.state() as Drawn | null | undefined;
  if (!s) throw new Error('no scene');
  return s[key];
};
/** The generation written under the picture. */
const written = () =>
  Number(
    /Thế hệ (\d+)\//.exec(document.querySelector('.bio3d__player output')?.textContent ?? '')?.[1],
  );

interface Lesson {
  name: string;
  View: ComponentType;
  clock: SpanClock;
  /** The picture's moment, and the time bar's (generations: the one written under the picture). */
  picture: () => number;
  page: () => number;
}
/** Both ecology lessons play spans of 30 time units; the predator–prey picture is at a sample. */
const runTime = (store: typeof useLogistic3D | typeof useLv3D) => {
  const { t, page } = store.getState();
  return page * 30 + t;
};
const LESSONS: Lesson[] = [
  {
    name: 'Hardy–Weinberg',
    View: HardyWeinberg3DView,
    clock: hwClock,
    picture: () => drawn('generation'),
    page: written,
  },
  {
    name: 'genetic drift',
    View: Drift3DView,
    clock: driftClock,
    picture: () => drawn('generation'),
    page: written,
  },
  {
    name: 'logistic growth',
    View: Logistic3DView,
    clock: logisticClock,
    picture: () => drawn('t'),
    page: () => runTime(useLogistic3D),
  },
  {
    name: 'predator and prey',
    View: Lv3DView,
    clock: lvClock,
    picture: () => drawn('t'),
    page: () => runTime(useLv3D),
  },
];

const playButton = () => screen.queryByRole('button', { name: /^Chạy \(/ });
const PAUSE = /^Tạm dừng/;
const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
/** Opens the lesson as the shell does, over its time bar, and lets it play. */
function open(View: ComponentType, clock: SpanClock, onRender: () => void = () => undefined) {
  clock.reset();
  clock.open();
  render(
    <>
      <Profiler id="lesson" onRender={onRender}>
        <View />
      </Profiler>
      <ModuleTimeline clock={clock} />
    </>,
  );
  beats(3);
  const play = playButton();
  if (play) fireEvent.click(play);
}

/** `n` beats, each read while the page still shows the last answer of React (one every `slow` beats). */
function everyBeat(n: number, slow: number, read: () => void) {
  for (let i = 0; i < n; i += slow)
    act(() => {
      for (let k = 0; k < slow; k++) {
        beat();
        read();
      }
    });
}

describe.each(LESSONS.slice(0, 2))(
  '$name counts its generations (#481)',
  ({ View, clock, picture }) => {
    it.each([1, 7])(
      'the picture is never at another generation than the page (React: %i)',
      (slow) => {
        open(View, clock);
        const seen: number[] = [];
        everyBeat(300, slow, () => {
          expect(picture()).toBe(written());
          if (seen.at(-1) !== written()) seen.push(written());
        });
        expect(seen.length).toBeGreaterThan(2);
        // The page follows at once: with React answering every beat, no generation is passed over.
        if (slow === 1) expect(seen).toEqual(seen.map((_, i) => (seen[0] ?? 0) + i));
      },
    );

    it('React renders for a new generation, and only then', () => {
      let commits = 0;
      open(View, clock, () => {
        commits++;
      });
      beats(6);
      commits = 0;
      const from = written();
      beats(200);
      expect(written()).toBeGreaterThan(from);
      expect(commits).toBe(written() - from);
    });
  },
);

it('genetic drift: as many fixed and lost islands in the picture as in the chips, every beat', () => {
  open(Drift3DView, driftClock);
  const chip = (fate: string) =>
    Number(
      /\d+/.exec(
        document.querySelector(`[data-chip="fates"] [data-fate="${fate}"]`)?.textContent ?? '',
      )?.[0],
    );
  let fixed = 0;
  everyBeat(400, 1, () => {
    const fates = drawn('fates');
    for (const fate of ['fixed', 'lost'])
      expect(chip(fate), `${fate}, generation ${String(written())}`).toBe(
        fates.filter((f) => f === fate).length,
      );
    fixed = chip('fixed');
  });
  expect(fixed).toBeGreaterThan(0);
});

describe.each([
  { ...LESSONS[2], View: Logistic3DView, clock: logisticClock, tags: ['.logi3d__moment'] },
  {
    ...LESSONS[3],
    View: Lv3DView,
    clock: lvClock,
    tags: ['.lv3d__value--prey', '.lv3d__value--predators'],
  },
])('$name runs on without a count (#481)', ({ View, clock, picture = () => NaN, tags }) => {
  it('moves the picture every beat and the page at most ten times a second', () => {
    let commits = 0;
    open(View, clock, () => {
      commits++;
    });
    beats(6);
    commits = 0;
    const start = now;
    beats(60);
    expect(now - start).toBeCloseTo(1000, 6);
    expect(commits).toBeGreaterThan(0);
    expect(commits).toBeLessThanOrEqual(10);
    let moved = 0;
    let last = picture();
    everyBeat(60, 1, () => {
      if (picture() > last) moved++;
      last = picture();
    });
    expect(moved).toBeGreaterThan(20);
  });

  it.each([1, 7])('writes and counts what the page says, every beat (React: %i)', (slow) => {
    open(View, clock);
    const output = () => document.querySelector('.bio3d__player output')?.textContent ?? '';
    const said = new Set<string>();
    const each = (v: number | Record<string, number>) =>
      typeof v === 'number' ? [v] : Object.values(v);
    const read = (text: string | undefined) =>
      Number((text ?? '').split(' = ')[1]?.replace(',', '.').replace('−', '-'));
    /** Liquid height per unit written beside it, one per gauge: the same at every beat. */
    const scale: number[] = [];
    const axes: number[] = [];
    const arrows = new Set<string>();
    everyBeat(300, slow, () => {
      const [fill, arrow] = [each(drawn('fill')), each(drawn('arrow'))];
      tags.forEach((tag, k) => {
        const [number, rate] = (document.querySelector(tag)?.textContent ?? '').split('\n');
        expect(number).toMatch(/^[Nxy] = \d/);
        expect(output()).toContain(` · ${String(number)}`);
        const height = (fill[k] ?? NaN) / read(number);
        expect(height / (scale[k] ??= height)).toBeCloseTo(1, 2);
        // The bright point stands at the coordinates written, not at the next ones.
        const share = drawn('bead')?.[k];
        if (share !== undefined) {
          const axis = share / read(number);
          expect(axis / (axes[k] ??= axis)).toBeCloseTo(1, 2);
        }
        // A short arrow is hidden (0); one that shows points the way the rate written says.
        if (!arrow[k]) return;
        expect(Math.sign(arrow[k])).toBe(Math.sign(read(rate)));
        arrows.add(tag);
      });
      const figures = drawn('drawn');
      const label = screen.getByRole('img').getAttribute('aria-label') ?? '';
      expect([...label.matchAll(/(\d+) hình(?! =)/g)].map((m) => Number(m[1]))).toEqual(
        typeof figures === 'number' ? [figures] : Object.values(figures),
      );
      said.add(output());
    });
    expect([...arrows].sort()).toEqual([...tags].sort());
    expect(said.size).toBeGreaterThan(20);
  });
});

describe.each(LESSONS)('$name while it plays (#481)', ({ View, clock, picture, page }) => {
  /** The time of the bar and of the picture: exact, or the nearest sample (0.0375 apart). */
  const same = () => {
    expect(Math.abs(page() - picture())).toBeLessThan(0.02);
  };

  it('the picture and the page show the same moment as soon as it is paused', () => {
    open(View, clock);
    for (let round = 0; round < 4; round++) {
      // Paused on the very beat the picture moved on.
      const before = picture();
      for (let i = 0; i < 200 && picture() === before; i++) beats(1);
      expect(picture()).toBeGreaterThan(before);
      press(PAUSE);
      same();
      const shown = [page(), picture()];
      beats(3);
      expect([page(), picture()]).toEqual(shown);
      press(/^Chạy \(/);
    }
  });

  it('a scrub while it plays, and the start again, show exactly that moment', () => {
    open(View, clock);
    beats(100);
    const slider = screen.getByRole<HTMLInputElement>('slider');
    fireEvent.change(slider, { target: { value: slider.min } });
    beats(3);
    expect(playButton()).not.toBeNull();
    expect([page(), picture()]).toEqual([0, 0]);
    press(/^Chạy \(/);
    beats(130);
    expect(picture()).toBeGreaterThan(0);
    press(/^Đặt lại \(/);
    beats(3);
    expect(playButton()).not.toBeNull();
    expect([page(), picture()]).toEqual([0, 0]);
  });

  it('with reduced motion the picture still follows the time, and stands exact', () => {
    const restore = withReducedMotion();
    try {
      open(View, clock);
      const before = picture();
      beats(130);
      expect(picture()).toBeGreaterThan(before);
      press(PAUSE);
      same();
    } finally {
      restore();
    }
  });
});

it.each([
  { name: 'lac operon', View: Operon3DView, clock: operonClock },
  { name: 'chromosome mutation', View: Chromosome3DView, clock: chromosomeClock },
  { name: 'sex linkage', View: SexLinked3DView, clock: crossClock },
  { name: 'gene linkage', View: Linkage3DView, clock: linkageClock },
])(
  '$name: its story moves every beat, the page at most ten times a second (#481)',
  ({ View, clock }) => {
    let commits = 0;
    clock.reset();
    clock.play(true);
    render(
      <>
        <Profiler
          id="lesson"
          onRender={() => {
            commits++;
          }}
        >
          <View top={null} label="" />
        </Profiler>
        <ModuleTimeline clock={clock} />
      </>,
    );
    beats(10);
    commits = 0;
    pictures = 0;
    beats(60);
    expect(pictures).toBeGreaterThanOrEqual(59);
    expect(commits).toBeGreaterThan(0);
    expect(commits).toBeLessThanOrEqual(10);
    // It stands: the page and the picture say the same moment, and nothing is drawn any more.
    act(() => {
      clock.play(false);
    });
    beats(5);
    pictures = 0;
    beats(10);
    expect(pictures).toBe(0);
  },
);

it('genetic drift stops at its last generation, in the picture and on the page', () => {
  open(Drift3DView, driftClock);
  beats(140, 100);
  expect(playButton()).not.toBeNull();
  expect([written(), drawn('generation')]).toEqual([150, 150]);
});

describe.each([
  { ...LESSONS[2], View: Logistic3DView, clock: logisticClock, store: useLogistic3D, seconds: 10 },
  { ...LESSONS[3], View: Lv3DView, clock: lvClock, store: useLv3D, seconds: 45 },
])('$name past the end of a span (#205 C5)', ({ View, clock, store, seconds }) => {
  it('goes on into the next one, never back, even when React answers late', () => {
    open(View, clock);
    const end = Number(screen.getByRole<HTMLInputElement>('slider').max);
    const { page } = store.getState();
    // Beats of 100 ms, three before each answer of React.
    let last = 0;
    for (let i = 0; i < (seconds * 10) / 3 + 12 && store.getState().page === page; i++)
      act(() => {
        for (let k = 0; k < 3; k++) {
          beat(100);
          const t = drawn('t');
          expect(t).toBeGreaterThanOrEqual(last);
          last = t;
        }
      });
    expect(store.getState().page).toBe(1);
    beats(5, 100);
    press(PAUSE);
    expect(Math.abs(end + store.getState().t - drawn('t'))).toBeLessThan(0.02);
    expect(drawn('t')).toBeGreaterThan(end);
  });
});
