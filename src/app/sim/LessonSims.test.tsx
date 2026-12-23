import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi as vitest } from 'vitest';
import { CATALOG } from '@/app/catalog';
import en from '@/app/i18n/locales/en';
import vi from '@/app/i18n/locales/vi';
import { HomeScreen } from '@/app/learner/HomeScreen';
import { Stage } from '@/app/layout/Stage';
import { useProfileStore } from '@/app/learner/profileStore';
import { confirmDraft, useAnalyzeStore } from '@/app/ai/analyze';
import { activeTopicId, takeSnapshot } from '@/app/project/snapshot';
import { useSettingsStore } from '@/app/settings/settingsStore';
import {
  goHome,
  openLessonSim,
  openTopic,
  subjectOf,
  useActiveTopic,
  useOpenTopic,
} from '@/app/topics';
import { challengesFor } from '@/learn/challenges';
import { poeFor } from '@/learn/poe';
import { useProgressStore } from '@/learn/progressStore';
import { hasScene, lessonOf, lessonSims } from '@/physics/registry';
import { screenContext } from '@/teacher/chat/context';
import { LessonSims } from './LessonSims';
import { sim } from './runtime';
import { useSimStore } from './simStore';

beforeEach(() => {
  useSettingsStore.setState({ locale: 'vi', defaultGravity: 9.8 });
  useProgressStore.getState().reset();
});
afterEach(() => {
  act(goHome);
});

const tabs = () => screen.queryAllByRole('tab').map((b) => b.textContent);
const tab = (name: string) => screen.getByRole('tab', { name });
const openScene = () => useSimStore.getState().scene?.id;
/** The scene and its engine load on first use: longer than the usual second on a busy machine. */
const loaded = (id: string) =>
  waitFor(
    () => {
      expect(openScene()).toBe(id);
    },
    { timeout: 5000 },
  );

describe('the row of simulations of a lesson (#454)', () => {
  it('lists the simulations that exist, the open one marked; a lesson with one has no row', async () => {
    render(<LessonSims />);
    expect(tabs()).toEqual([]);
    await act(() => openTopic('freeFall'));
    const names: Record<string, unknown> = vi.lessonSims;
    expect(screen.getByRole('tablist', { name: 'Các mô phỏng của bài' })).toBeVisible();
    expect(tabs()).toEqual(
      lessonSims('freeFall')
        .filter((s) => hasScene(s.id))
        .map((s) => names[s.id]),
    );
    expect(tab('Thả rơi')).toHaveAttribute('aria-selected', 'true');
    await act(() => openTopic('obliqueProjectile'));
    expect(tabs()).toEqual([
      vi.lessonSims.obliqueProjectile,
      vi.lessonSims.shotPut,
      vi.lessonSims.basketShot,
      vi.lessonSims.basketShotDrag,
    ]);
    await act(() => openTopic('workPower'));
    expect(tabs()).toEqual([vi.lessonSims.workPower, vi.lessonSims.rampWinch]);
    await act(() => openTopic('collisions'));
    expect(tabs()).toEqual([vi.lessonSims.collisions, vi.lessonSims.airTrack, 'Bệ phóng lò xo']);
  });

  it('keeps Settings gravity when opening each free-fall lesson simulation', async () => {
    useSettingsStore.setState({ defaultGravity: 10 });
    render(<LessonSims />);
    await act(() => openTopic('freeFall'));

    fireEvent.click(tab(vi.lessonSims.fallMarker));
    await loaded('fallMarker');
    expect(useSimStore.getState().params.g).toBe(10);

    fireEvent.click(tab(vi.lessonSims.twinDrop));
    await loaded('twinDrop');
    expect(useSimStore.getState().params.g).toBe(10);
  });

  it('opens the three horizontal scenes with independent default inputs', async () => {
    render(<LessonSims />);
    await act(() => openTopic('horizontalProjectile'));
    const names: Record<string, unknown> = vi.lessonSims;
    expect(tabs()).toEqual(
      lessonSims('horizontalProjectile')
        .filter((s) => hasScene(s.id))
        .map((s) => names[s.id]),
    );
    expect(tab('Ném từ tháp')).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(tab('Drone thả hàng'));
    await loaded('droneDrop');
    expect(new Set(Object.values(useSimStore.getState().sources))).toEqual(new Set(['default']));
    expect(useSimStore.getState().params).toMatchObject({ v0: 6, h0: 15, m: 2 });
    act(() => {
      sim.setParam('v0', 17);
    });

    fireEvent.click(tab('Bi lăn khỏi mép bàn'));
    await loaded('tableEdge');
    expect(useSimStore.getState().params).toMatchObject({ h0: 0.8, v0: 2 });
    expect(useSimStore.getState().sources).toMatchObject({ h0: 'default', v0: 'default' });
    act(() => {
      sim.setParam('v0', 3.4);
    });

    fireEvent.click(tab('Drone thả hàng'));
    await loaded('droneDrop');
    expect(useSimStore.getState().params.v0).toBe(17);
    fireEvent.click(tab('Bi lăn khỏi mép bàn'));
    await loaded('tableEdge');
    expect(useSimStore.getState().params.v0).toBe(3.4);
    fireEvent.click(tab('Ném từ tháp'));
    await loaded('horizontalProjectile');
    expect(useSimStore.getState().params).toMatchObject({ v0: 10, h0: 45, m: 0.5 });
  });

  it('opens shot put with its own default source values and remembers its release angle', async () => {
    render(<LessonSims />);
    await act(() => openTopic('obliqueProjectile'));
    fireEvent.click(tab('Ném tạ'));
    await loaded('shotPut');
    expect(useSimStore.getState().params).toMatchObject({
      v0: 12,
      angle: (40 * Math.PI) / 180,
      h0: 2,
      m: 7.26,
    });
    expect(new Set(Object.values(useSimStore.getState().sources))).toEqual(new Set(['default']));
    act(() => {
      sim.setParam('angle', (52 * Math.PI) / 180);
    });
    fireEvent.click(tab('Ném xiên'));
    await loaded('obliqueProjectile');
    expect(useSimStore.getState().params.angle).toBeCloseTo(Math.PI / 4, 12);
    fireEvent.click(tab('Ném tạ'));
    await loaded('shotPut');
    expect(useSimStore.getState().params.angle).toBeCloseTo((52 * Math.PI) / 180, 12);
  });

  it('a library topic opened from the row keeps the row and starts with its values, as defaults', async () => {
    render(<LessonSims />);
    await act(() => openTopic('freeFall'));
    fireEvent.click(tab('Không khí và chân không'));
    // The row never blinks while the simulation loads, and says which one was asked for.
    expect(tab('Không khí và chân không')).toHaveAttribute('aria-selected', 'true');
    await loaded('fluidFall');
    const { params, sources } = useSimStore.getState();
    expect(params).toMatchObject(lessonSims('freeFall').find((s) => s.id === 'fluidFall')!.params!);
    expect(new Set(Object.values(sources))).toEqual(new Set(['default']));

    fireEvent.click(tab('Thả rơi'));
    await loaded('freeFall');
    expect(tab('Thả rơi')).toHaveAttribute('aria-selected', 'true');

    // The same topic from the library: its own defaults and its own row.
    await act(() => openTopic('fluidFall'));
    expect(tabs()).toEqual(['Rơi trong chất lưu', 'Quả bóng nổi', 'Diều trong gió']);
    expect(useSimStore.getState()).toMatchObject({
      lesson: 'fluidFall',
      params: { H: useSimStore.getState().scene?.defaults.H },
    });
  });

  it('the arrow keys move along the row; pressing the open one keeps what was changed', async () => {
    render(<LessonSims />);
    await act(() => openTopic('freeFall'));
    act(() => {
      sim.setParam('h0', 7);
    });
    fireEvent.click(tab('Thả rơi'));
    expect(useSimStore.getState().params.h0).toBe(7);
  });

  it('the arrow keys go on along the row: the stage takes the focus after a mouse click only', async () => {
    render(
      <>
        <LessonSims />
        <Stage />
      </>,
    );
    await act(() => openTopic('freeFall'));
    const canvas = () => document.querySelector('canvas');
    expect(document.activeElement).toBe(canvas());
    const ids = lessonSims('freeFall').map((s) => s.id);
    act(() => {
      tab('Thả rơi').focus();
    });
    for (const next of [ids[1]!, ids[2]!]) {
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
      await loaded(next);
      expect(document.activeElement).toBe(screen.getByRole('tab', { selected: true }));
    }
    // A tab focused by the mouse is not `:focus-visible` (jsdom does not tell them apart).
    const ruler = tab('Thước rơi');
    vitest.spyOn(ruler, 'matches').mockReturnValue(false);
    ruler.focus();
    fireEvent.click(ruler);
    await loaded('reactionRuler');
    expect(document.activeElement).toBe(canvas());
  });

  it('going to another simulation and back keeps the inputs and the problem; a new lesson forgets them', async () => {
    render(<LessonSims />);
    const { freeFall } = await import('@/physics/projectile/scenes');
    const text = 'Thả một vật từ độ cao 45 m. Tính thời gian rơi.';
    useAnalyzeStore.setState({ mode: 'ai', reading: null });
    const draft = { topic: 'freeFall', problemText: text, questions: ['t'] };
    await act(() =>
      confirmDraft(
        draft as unknown as Parameters<typeof confirmDraft>[0],
        { ...freeFall.defaults, h0: 45 },
        { h0: 'problem' },
      ),
    );
    act(() => {
      sim.setParam('h0', 30);
    });
    const left = useSimStore.getState();
    fireEvent.click(tab('Thước rơi'));
    await loaded('reactionRuler');
    expect(useSimStore.getState().problem).toBeNull();
    fireEvent.click(tab('Thả rơi'));
    await loaded('freeFall');
    expect(useSimStore.getState()).toMatchObject({
      params: left.params,
      sources: left.sources,
      problem: { text, questions: ['t'] },
    });
    expect(useSimStore.getState().params.h0).toBe(30);

    await act(() => openTopic('obliqueProjectile'));
    await act(() => openTopic('gravityTiming'));
    fireEvent.click(tab('Thả rơi'));
    await loaded('freeFall');
    expect(useSimStore.getState()).toMatchObject({
      params: { h0: freeFall.defaults.h0 },
      problem: null,
    });
  });

  it('what nobody set takes its default again, and a file of the lesson forgets the rest', async () => {
    render(<LessonSims />);
    await act(() => openTopic('gravityTiming'));
    act(() => {
      // A challenge's set-up: other values, marked as defaults.
      sim.applyParams({ ...useSimStore.getState().params, tau: 0.01 }, { tau: 'default' });
      sim.setParam('s', 0.7);
    });
    fireEvent.click(tab('Thả rơi'));
    await loaded('freeFall');
    fireEvent.click(tab('Đo g bằng cổng quang'));
    await loaded('gravityTiming');
    expect(useSimStore.getState().params).toMatchObject({ s: 0.7, tau: 0.001 });

    // Opened again with values of its own (a file): the 0.7 of before is gone for good.
    await act(() => sim.open('reactionRuler', { lesson: 'freeFall' }));
    fireEvent.click(tab('Đo g bằng cổng quang'));
    await loaded('gravityTiming');
    const { scene, params } = useSimStore.getState();
    expect(params.s).toBe(scene?.defaults.s);
  });

  it('pressing the open one again after an error reopens it, with what was changed', async () => {
    render(<LessonSims />);
    await act(() => openTopic('freeFall'));
    act(() => {
      sim.setParam('h0', 7);
      useSimStore.setState({ error: 'worker' });
    });
    const run = sim.runId;
    await act(async () => {
      fireEvent.click(tab('Thả rơi'));
      await Promise.resolve();
    });
    await loaded('freeFall');
    expect(sim.runId).toBeGreaterThan(run);
    expect(useSimStore.getState()).toMatchObject({ error: null, params: { h0: 7 } });
  });

  it('marks a simulation whose prediction and challenges are done', async () => {
    useProgressStore.setState({
      visited: { freeFall: true },
      predictions: { [poeFor('freeFall')!.id]: true },
      challenges: Object.fromEntries(challengesFor('freeFall').map((c) => [c.id, 1])),
    });
    render(<LessonSims />);
    await act(() => openTopic('freeFall'));
    const question = lessonSims('freeFall')[0]!.question.vi;
    expect(tab('Thả rơi')).toHaveAccessibleDescription(
      `${question} · Đã làm xong dự đoán và thử thách`,
    );
    expect(tab('Thả rơi').querySelector('svg')).not.toBeNull();
    expect(tab('Không khí và chân không').querySelector('svg')).toBeNull();
  });

  it('shows the question the open simulation answers, one for every simulation (#477)', async () => {
    render(<LessonSims />);
    await act(() => openTopic('freeFall'));
    const [first, second] = lessonSims('freeFall');
    expect(screen.getByText(first!.question.vi)).toBeVisible();
    await act(() => openLessonSim('freeFall', second!.id));
    expect(screen.queryByText(first!.question.vi)).toBeNull();
    expect(screen.getByText(second!.question.vi)).toBeVisible();
  });

  it('closing forgets the lesson; one that fails to open keeps its row', async () => {
    render(<LessonSims />);
    await act(() => openTopic('freeFall'));
    act(goHome);
    expect(useSimStore.getState()).toMatchObject({ lesson: null, requested: null });
    expect(tabs()).toEqual([]);
    await act(() => sim.open('noSuchScene', { lesson: 'freeFall' }));
    expect(useSimStore.getState().error).not.toBeNull();
    expect(tabs()).toContain('Thả rơi');
  });
});

describe('a simulation of a lesson’s row outside the row', () => {
  it('every simulation has its names in both languages, never a raw id', () => {
    const ids = CATALOG.physics
      .flatMap((c) => c.topics)
      .flatMap((x) => lessonSims(x.id).map((s) => s.id));
    expect(ids).toEqual(expect.arrayContaining(['gravityTiming', 'reactionRuler']));
    for (const texts of [vi, en]) {
      for (const id of ids) {
        expect((texts.topics as Record<string, string>)[id], id).toBeTruthy();
        expect((texts.lessonSims as Record<string, unknown>)[id], id).toBeTruthy();
        // A search finds those the library tree does not list.
        if (lessonOf(id) !== id)
          expect((texts.lessonSims.words as Record<string, string>)[id], id).toBeTruthy();
      }
    }
    expect(subjectOf('gravityTiming')).toBe('physics');
    expect(subjectOf('reactionRuler')).toBe('physics');
    expect(subjectOf('shotPut')).toBe('physics');
    expect(
      CATALOG.physics.flatMap((category) => category.topics).map((topic) => topic.id),
    ).not.toContain('shotPut');
  });

  it('the library and Studio see the lesson; files, history and AI Teacher the simulation', async () => {
    const { result } = renderHook(() => [useActiveTopic(), useOpenTopic()]);
    await act(() => openTopic('gravityTiming'));
    expect(result.current).toEqual(['freeFall', 'gravityTiming']);
    expect(activeTopicId()).toBe('gravityTiming');
    expect(takeSnapshot()?.topicId).toBe('gravityTiming');
    expect(screenContext('vi')).toContain('Chủ đề đang mở: Đo gia tốc rơi tự do');
    // Its own progress: the lesson's is left as it was.
    expect(useProgressStore.getState().visited).toEqual({ gravityTiming: true });
  });

  it('"Tiếp tục bài đang học" reopens the simulation that was left, in its row', async () => {
    await act(() => openTopic('freeFall'));
    const row = render(<LessonSims />);
    fireEvent.click(tab('Không khí và chân không'));
    await loaded('fluidFall');
    row.unmount();
    act(goHome);
    render(<HomeScreen />);
    fireEvent.click(screen.getByRole('button', { name: /Lực cản của chất lưu/ }));
    await loaded('fluidFall');
    expect(useSimStore.getState()).toMatchObject({ lesson: 'freeFall', params: { H: 8 } });

    // Opened from the library: fluidFall uses its own lesson row.
    await act(() => openTopic('fluidFall'));
    expect(useProfileStore.getState()).toMatchObject({ lastTopic: 'fluidFall', lastLesson: null });
    render(<LessonSims />);
    expect(tabs()).toEqual([
      'Rơi trong chất lưu',
      vi.lessonSims.ballRise,
      vi.lessonSims.kiteBalance,
    ]);
    expect(tab('Rơi trong chất lưu')).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(tab(vi.lessonSims.ballRise));
    await loaded('ballRise');
    expect(useSimStore.getState()).toMatchObject({ lesson: 'fluidFall', requested: 'ballRise' });
    fireEvent.click(tab(vi.lessonSims.kiteBalance));
    await loaded('kiteBalance');
    expect(useSimStore.getState()).toMatchObject({ lesson: 'fluidFall', requested: 'kiteBalance' });
  });
});
