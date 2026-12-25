import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatNumber } from '@/app/i18n';
import en from '@/app/i18n/locales/en';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { usePerfStore } from '@/perf/perfStore';
import * as projectile3d from './projectile3d';
import {
  basketBlocked,
  basketDopriAnalysis,
  basketDragCenterSpeed,
  basketNoDragAnalysis,
  basketNoDragCenterSpeed,
  basketRun,
} from './basketPhysics';
import type { SceneSpec } from '@/biology/view3d/Bio3DView';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import type { ReactNode } from 'react';
import { PS, ProjectileEngine } from './engine';
import {
  basketShot,
  basketShotDrag,
  droneDrop,
  freeFall,
  obliqueProjectile,
  shotPut,
  tableEdge,
} from './scenes';

const placeState = vi.hoisted(() => ({ id: null as 'field' | 'workshop' | 'court' | null }));

vi.mock('@/biology/view3d/Bio3DView', async () => {
  const React = await import('react');
  const { SceneKit: RealSceneKit } = await import('@/biology/view3d/kit');
  return {
    Bio3DView: ({
      scene,
      top,
      tools,
      caption,
      captionSummary,
    }: {
      scene: SceneSpec & { cameraMode?: string };
      top?: ReactNode;
      tools?: ReactNode;
      caption?: ReactNode;
      captionSummary?: ReactNode;
    }) => {
      const active = React.useRef<{
        buildKey: string;
        built: Bio3DScene;
        kit: SceneKit;
        frame: number | undefined;
        time: number | undefined;
      } | null>(null);
      const [, refresh] = React.useState(0);

      React.useEffect(() => {
        const current = active.current;
        if (current?.buildKey !== scene.buildKey) {
          current?.kit.dispose();
          const kit = new RealSceneKit({
            tier: 'medium',
            segments: 16,
            maxParticles: 4000,
            token: () => '#808080',
          });
          const built = scene.build(kit);
          active.current = {
            buildKey: scene.buildKey,
            built,
            kit,
            frame: scene.frame,
            time: scene.time,
          };
          built.setTime?.(scene.time ?? 0);
          refresh((revision) => revision + 1);
          return;
        }
        if (current.frame !== scene.frame || current.time !== scene.time) {
          current.built.setTime?.(scene.time ?? 0);
          current.built.tick?.(0);
          current.frame = scene.frame;
          current.time = scene.time;
          refresh((revision) => revision + 1);
        }
      }, [scene]);

      React.useEffect(
        () => () => {
          active.current?.kit.dispose();
          active.current = null;
        },
        [],
      );
      const groundMarkStep = active.current
        ? (
            active.current.built as Bio3DScene & {
              drawingState: () => { groundMarkStep?: number };
            }
          ).drawingState().groundMarkStep
        : undefined;
      const basketLabels = [
        'basket-label-rim',
        'basket-label-backboard',
        'basket-label-pole',
        'basket-label-net',
        'basket-label-free-throw-line',
        'basket-label-distance-marks',
        'basket-no-drag-path-label',
        'throw-label-H',
        'throw-label-L',
      ].filter((name) => active.current?.kit.scene.getObjectByName(name));

      return (
        <>
          <div data-testid="camera-mode">{scene.cameraMode ?? 'overview'}</div>
          <div data-testid="view-direction">{scene.viewDir?.join(',') ?? ''}</div>
          <div data-testid="top">{top}</div>
          {tools}
          <div data-testid="caption">{caption}</div>
          <div data-testid="caption-summary">{captionSummary}</div>
          <div data-testid="basket-drawn-labels">
            {active.current ? basketLabels.join(',') : 'not-built'}
          </div>
          <div data-testid="drawn-ground-spacing">{groundMarkStep ?? ''}</div>
          <div data-testid="acceleration-arrow">
            {String(active.current?.kit.scene.getObjectByName('throw-a')?.visible ?? false)}
          </div>
        </>
      );
    },
  };
});

vi.mock('../view3d/place', () => ({
  EYE: 1.6,
  usePlace: () => (placeState.id ? { id: placeState.id, things: {} } : null),
  enterPlace: () => {},
}));

import Throw3DView from './Throw3DView';

describe('Throw3DView resolved reduced motion', () => {
  afterEach(() => {
    cleanup();
    useSettingsStore.setState({ ...DEFAULT_SETTINGS });
    useSimStore.setState({ scene: null, params: {}, intervened: false, scrubTime: null, tick: 0 });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    usePerfStore.setState({ preference: 'high', degraded: false });
    placeState.id = null;
    sim.renderState = null;
    sim.renderTime = 0;
    vi.restoreAllMocks();
  });

  it('changes the production camera mode when the system reduced-motion preference changes', () => {
    let reduced = false;
    const events = new EventTarget();
    const media = {
      get matches() {
        return reduced;
      },
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
      dispatchEvent: events.dispatchEvent.bind(events),
    } as unknown as MediaQueryList;
    const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => media),
    });
    useSettingsStore.setState({ motion: 'system', locale: 'en' });
    useSimStore.setState({ scene: freeFall, params: { h0: 45, v0: 0, g: 9.8 } });
    useWorkspaceStore.setState({ simTime: 1, playing: false });
    sim.renderTime = 1;

    try {
      render(<Throw3DView />);
      // The whole fall is shown until the learner asks for the close view.
      expect(screen.getByTestId('camera-mode')).toHaveTextContent('overview');
      fireEvent.click(screen.getByRole('button', { name: en.sim3d.camera.follow }));
      expect(screen.getByTestId('camera-mode')).toHaveTextContent('follow');

      act(() => {
        reduced = true;
        media.dispatchEvent(new Event('change'));
      });
      expect(screen.getByTestId('camera-mode')).toHaveTextContent('overview');

      act(() => {
        reduced = false;
        media.dispatchEvent(new Event('change'));
      });
      expect(screen.getByTestId('camera-mode')).toHaveTextContent('follow');
    } finally {
      if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia);
      else Reflect.deleteProperty(window, 'matchMedia');
    }
  });

  it('keeps both new throw overviews side-on during playback', () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    useWorkspaceStore.setState({ simTime: 1, playing: true });
    sim.renderTime = 1;
    for (const [throwScene, params] of [
      [droneDrop, { v0: 6, angle: 0, h0: 15, g: 9.81 }],
      [tableEdge, { v0: 2, angle: 0, h0: 0.8, g: 9.8 }],
    ] as const) {
      useSimStore.setState({
        scene: throwScene,
        params,
        intervened: false,
        scrubTime: null,
        tick: 1,
      });
      render(<Throw3DView />);

      expect(screen.getByTestId('camera-mode')).toHaveTextContent('overview');
      expect(screen.getByTestId('view-direction')).toHaveTextContent('0,0,1');
      cleanup();
    }
  });

  it('keeps the caption matched to the acceleration arrow after hold, release, reset and hold again', () => {
    const input = { v0: 0, angle: 0, h0: 3, g: 9.8 };
    const engine = new ProjectileEngine();
    engine.reset(input);
    const renderState = new Float64Array(engine.stateSize);
    const publish = (tick: number, intervened: boolean) => {
      engine.readState(renderState);
      sim.renderState = renderState;
      useSimStore.setState({
        scene: freeFall,
        params: input,
        intervened,
        scrubTime: null,
        tick,
      });
    };
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    publish(0, false);
    render(<Throw3DView />);

    const expectCaptionToMatchArrow = (visible: boolean) => {
      expect(screen.getByTestId('acceleration-arrow')).toHaveTextContent(String(visible));
      expect(screen.getByTestId('caption').textContent.toLowerCase().includes('acceleration')).toBe(
        visible,
      );
    };

    expectCaptionToMatchArrow(true);

    act(() => {
      engine.input({ kind: 'dragStart', body: 0, x: 0, y: input.h0 });
      engine.step();
      publish(1, true);
    });
    expectCaptionToMatchArrow(false);

    act(() => {
      engine.input({ kind: 'dragEnd', body: 0 });
      engine.step();
      publish(2, true);
    });
    expectCaptionToMatchArrow(true);

    act(() => {
      engine.reset(input);
      publish(3, false);
    });
    expectCaptionToMatchArrow(true);

    act(() => {
      engine.input({ kind: 'dragStart', body: 0, x: 0, y: input.h0 });
      engine.step();
      publish(4, true);
    });
    expectCaptionToMatchArrow(false);
  });

  it('translates the real-place captions for both new throw scenes', () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    placeState.id = 'field';
    useSimStore.setState({
      scene: droneDrop,
      params: droneDrop.defaults,
      intervened: false,
      scrubTime: null,
      tick: 0,
    });
    const parcelView = render(<Throw3DView />);
    const parcelCaption = screen.getByTestId('caption').textContent;
    expect(parcelCaption).toContain('The drone and parcel');
    expect(parcelCaption).toContain('bottom-centre');
    expect(parcelCaption).not.toContain('sim3d.placeCaption.');
    expect(parcelCaption).not.toContain('{factor}');
    const parcelSummary = screen.getByTestId('caption-summary').textContent;
    expect(parcelSummary).toBe('Illustration \u00b7 Background: real photo');
    expect(parcelSummary.length).toBeLessThanOrEqual(60);
    parcelView.unmount();

    placeState.id = 'workshop';
    useSimStore.setState({
      scene: tableEdge,
      params: tableEdge.defaults,
      intervened: false,
      scrubTime: null,
      tick: 0,
    });
    render(<Throw3DView />);
    const marbleCaption = screen.getByTestId('caption').textContent;
    expect(marbleCaption).toContain('marble');
    expect(marbleCaption).toContain('bench');
    expect(marbleCaption).toContain('floor ruler');
    expect(marbleCaption).not.toContain('sim3d.placeCaption.');
    expect(marbleCaption).not.toContain('{factor}');
    expect(screen.getByTestId('caption-summary').textContent).toBe(
      'Illustration \u00b7 Background: real photo',
    );
  });

  it('describes the drone set and table marble on the plain-stage fallback', () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    useSimStore.setState({
      scene: droneDrop,
      params: droneDrop.defaults,
      intervened: false,
      scrubTime: null,
      tick: 0,
    });
    const parcelView = render(<Throw3DView />);
    const parcelCaption = screen.getByTestId('caption').textContent;
    expect(parcelCaption).toContain('drone');
    expect(parcelCaption).toContain('parcel');
    expect(parcelCaption).toContain('target mat');
    expect(parcelCaption).toContain('drawn');
    parcelView.unmount();

    useSimStore.setState({
      scene: tableEdge,
      params: tableEdge.defaults,
      intervened: false,
      scrubTime: null,
      tick: 0,
    });
    render(<Throw3DView />);
    const marbleCaption = screen.getByTestId('caption').textContent;
    expect(marbleCaption).toContain('bench');
    expect(marbleCaption).toContain('marble');
    expect(marbleCaption).toContain('floor ruler');
    expect(marbleCaption).toMatch(/\d+× its assumed size/);
  });

  it.each([
    ['en', 'Near the ground it is drawn a little higher.'],
    ['vi', 'Sát đất, bóng được vẽ cao hơn một chút.'],
  ] as const)(
    'shows the shot ground-offset caption only while it applies (%s)',
    async (locale, text) => {
      useSettingsStore.setState({ motion: 'reduce', locale });
      useWorkspaceStore.setState({ simTime: 0, playing: false });
      placeState.id = 'field';
      const renderState = new Float64Array(7);
      renderState[PS.y] = 2;
      sim.renderState = renderState;
      useSimStore.setState({
        scene: shotPut,
        params: shotPut.defaults,
        intervened: false,
        scrubTime: null,
        tick: 0,
      });
      render(<Throw3DView />);
      await waitFor(() => {
        expect(screen.getByTestId('caption').textContent).not.toContain(text);
      });

      act(() => {
        renderState[PS.y] = 0;
        sim.renderTime = 1;
        useSimStore.setState({ tick: 1 });
      });
      await waitFor(() => {
        expect(screen.getByTestId('caption').textContent).toContain(text);
      });

      act(() => {
        renderState[PS.y] = 2;
        sim.renderTime = 2;
        useSimStore.setState({ tick: 2 });
      });
      await waitFor(() => {
        expect(screen.getByTestId('caption').textContent).not.toContain(text);
      });
    },
  );

  it.each([
    ['defaults', shotPut.defaults.g ?? 9.81, 5],
    ['minimum gravity', 1, null],
  ] as const)(
    'keeps the drawn ground-mark spacing in the expanded caption at %s',
    async (_label, g, expected) => {
      useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
      useWorkspaceStore.setState({ simTime: 0, playing: false });
      placeState.id = 'field';
      useSimStore.setState({
        scene: shotPut,
        params: { ...shotPut.defaults, g },
        intervened: false,
        scrubTime: null,
        tick: 0,
      });
      render(<Throw3DView />);

      await waitFor(() => {
        const step = Number(screen.getByTestId('drawn-ground-spacing').textContent);
        expect(Number.isFinite(step) && step > 0).toBe(true);
        if (expected !== null) expect(step).toBe(expected);
        else expect(step).toBeGreaterThan(5);
        const spacing = `${formatNumber('en', step)} m`;
        expect(screen.getByTestId('caption').textContent).toContain(`${spacing} apart`);
        expect(screen.getByTestId('caption-summary').textContent.length).toBeLessThanOrEqual(60);
      });
    },
  );

  it('uses the field place and discloses the shot, circle, sector, ruler and release-point range', () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    placeState.id = 'field';
    useSimStore.setState({
      scene: shotPut,
      params: shotPut.defaults,
      intervened: false,
      scrubTime: null,
      tick: 0,
    });
    render(<Throw3DView />);
    const caption = screen.getByTestId('caption').textContent;
    const summary = screen.getByTestId('caption-summary').textContent;
    expect(screen.getByTestId('view-direction')).toHaveTextContent('0,0,1');
    expect(caption).toContain('2.135 m inside diameter');
    expect(caption).toContain('34.92°');
    expect(caption).toContain('5 m apart');
    expect(caption).toContain('release point');
    expect(caption).toContain('stop board’s inside edge');
    expect(caption).toMatch(/drawn \d+× its assumed diameter/);
    expect(caption).not.toContain('tower');
    expect(summary).toBe('Illustration \u00b7 Background: real photo');
    expect(summary.length).toBeLessThanOrEqual(60);
    expect(caption.match(/\bshot\b/gi)).toHaveLength(1);

    act(() => {
      useSettingsStore.setState({ locale: 'vi' });
    });
    const vietnameseCaption = screen.getByTestId('caption').textContent;
    const vietnameseSummary = screen.getByTestId('caption-summary').textContent;
    expect(vietnameseSummary).toBe('Hình minh họa \u00b7 Nền: ảnh chụp thật');
    expect(vietnameseCaption.match(/\btạ(?=\s|$)/gi)).toHaveLength(1);
    expect(vietnameseSummary.length).toBeLessThanOrEqual(60);
  });

  it('uses the plain direction and keeps the enlarged-ball note when the field photo is absent', () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    placeState.id = null;
    useSimStore.setState({
      scene: obliqueProjectile,
      params: obliqueProjectile.defaults,
      intervened: false,
      scrubTime: null,
      tick: 0,
    });

    render(<Throw3DView />);

    expect(screen.getByTestId('view-direction')).toHaveTextContent('0,0,1');
    expect(screen.getByTestId('caption').textContent).toContain('×');
  });

  it('does not describe a real-photo background when the basketball court photo is absent', () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    placeState.id = null;
    useSimStore.setState({
      scene: basketShot,
      params: basketShot.defaults,
      intervened: false,
      scrubTime: null,
      tick: 0,
    });

    render(<Throw3DView />);

    expect(screen.getByTestId('caption').textContent).not.toMatch(/background|photo/i);
    expect(screen.getByTestId('caption-summary')).toHaveTextContent(
      'Illustration · expand for details',
    );
  });

  it('describes the basketball court drawing and the drag comparison path', async () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    placeState.id = 'court';
    useSimStore.setState({
      scene: basketShot,
      params: basketShot.defaults,
      intervened: false,
      scrubTime: null,
      tick: 0,
    });
    const noDragView = render(<Throw3DView />);
    await waitFor(() => {
      expect(screen.getByTestId('caption').textContent).toContain('size 7 ball diameter');
    });
    const noDragCaption = screen.getByTestId('caption').textContent;
    const noDragSummary = screen.getByTestId('caption-summary').textContent;
    await waitFor(() => {
      expect(screen.getByTestId('basket-drawn-labels').textContent).not.toBe('not-built');
    });
    expect(screen.getByTestId('basket-drawn-labels').textContent).toBe('');
    for (const text of [
      'rim',
      'net',
      'backboard',
      'pole and board support',
      'free-throw line',
      'Metre marks',
    ])
      expect(noDragCaption).toContain(text);
    expect(noDragCaption).not.toMatch(/enlarged|enlargement|drawn \d+×/i);
    expect(noDragCaption).toContain(
      'lines in the background photo are not basketball court markings',
    );
    expect(noDragCaption).not.toContain('no-drag path');
    expect(noDragSummary).toBe('Illustration \u00b7 Background: real photo');
    expect(noDragSummary.length).toBeLessThanOrEqual(60);
    noDragView.unmount();

    useSimStore.setState({
      scene: basketShotDrag,
      params: basketShotDrag.defaults,
      intervened: false,
      scrubTime: null,
      tick: 1,
    });
    render(<Throw3DView />);
    await waitFor(() => {
      expect(screen.getByTestId('caption').textContent).toContain('(RK4)');
      expect(screen.getByTestId('basket-drawn-labels').textContent).not.toBe('not-built');
    });
    const dragCaption = screen.getByTestId('caption').textContent;
    const dragSummary = screen.getByTestId('caption-summary').textContent;
    expect(dragCaption).toContain('faint dotted path');
    expect(dragCaption).toContain('without drag');
    expect(dragCaption).toContain(
      'lines in the background photo are not basketball court markings',
    );
    expect(screen.getByTestId('basket-drawn-labels').textContent).toBe('');
    expect(dragSummary).toBe('Illustration \u00b7 Background: real photo');
  });

  it('does not name the hidden no-drag path after a live intervention', async () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    placeState.id = 'court';
    useSimStore.setState({
      scene: basketShotDrag,
      params: basketShotDrag.defaults,
      intervened: true,
      scrubTime: 0,
      tick: 1,
    });
    render(<Throw3DView />);
    await waitFor(() => {
      expect(screen.getByTestId('caption').textContent).toContain('size 7 ball diameter');
    });
    expect(screen.getByTestId('caption').textContent).not.toContain('faint dotted path');
    expect(screen.getByTestId('caption').textContent).not.toContain('without drag');
    expect(screen.getByTestId('caption-summary').textContent).not.toContain('faint no-drag path');
  });

  it('restores the Vietnamese adaptive-path caption', async () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'vi' });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    placeState.id = 'court';
    useSimStore.setState({
      scene: basketShotDrag,
      params: basketShotDrag.defaults,
      intervened: false,
      scrubTime: null,
      tick: 0,
    });
    render(<Throw3DView />);
    await waitFor(() => {
      expect(screen.getByTestId('caption').textContent).toContain(
        'Các chấm trên quỹ đạo có cản lấy từ chính phép tính của lượt chạy (RK4)',
      );
    });
  });

  it('hides an earned basket result after a live gravity intervention instead of changing it', () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'vi' });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    placeState.id = 'court';
    const scene = basketShot;
    const analysis = basketNoDragAnalysis({
      v0: scene.defaults.v0 ?? 0,
      angle: scene.defaults.angle ?? 0,
      h0: scene.defaults.h0 ?? 0,
      g: scene.defaults.g ?? 9.81,
    });
    if (!analysis.crossing || !analysis.scores) throw new Error('default should score');
    sim.renderState = new Float64Array(7);
    useSimStore.setState({
      scene,
      params: scene.defaults,
      intervened: false,
      scrubTime: analysis.crossing.time,
      tick: 0,
    });
    render(<Throw3DView />);
    expect(screen.getByTestId('basket-result')).toHaveTextContent('Vào rổ');

    act(() => {
      useSimStore.setState({
        params: { ...scene.defaults, g: 15 },
        intervened: true,
        tick: 1,
      });
    });
    expect(screen.queryByTestId('basket-result')).toBeNull();
  });

  it('discloses the basketball ground offset when its centre rests on the court', async () => {
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    useWorkspaceStore.setState({ simTime: 1, playing: false });
    sim.renderTime = 1;
    placeState.id = 'court';
    const renderState = new Float64Array(7);
    renderState[PS.y] = 0;
    renderState[PS.landed] = 1;
    sim.renderState = renderState;
    useSimStore.setState({
      scene: basketShot,
      params: basketShot.defaults,
      intervened: false,
      scrubTime: null,
      tick: 1,
    });
    render(<Throw3DView />);
    await waitFor(() => {
      expect(screen.getByTestId('caption').textContent).toContain(
        'Near the ground it is drawn a little higher.',
      );
    });
  });

  it('reuses the 81-point throw path when only the renderer frame changes', () => {
    const spy = vi.spyOn(projectile3d, 'throw3d');
    useSettingsStore.setState({ motion: 'reduce', locale: 'en' });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    useSimStore.setState({
      scene: basketShot,
      params: basketShot.defaults,
      intervened: false,
      scrubTime: null,
      tick: 0,
    });
    render(<Throw3DView />);
    const initialCalls = spy.mock.calls.length;
    act(() => {
      useSimStore.setState({ tick: 1 });
    });
    expect(spy).toHaveBeenCalledTimes(initialCalls);
  });

  it('keeps DATA_REVIEW aligned with the true-size basketball drawing', () => {
    const dataReview = readFileSync('docs/DATA_REVIEW.md', 'utf8');
    const placeEntry = dataReview.split('\n').find((line) => line.startsWith('| PLACE-L10A-4 '));
    expect(placeEntry).toBeDefined();
    expect(placeEntry).not.toContain('1.55×');
    expect(placeEntry).toContain('đúng kích thước giả định');
  });

  it.each([
    ['no drag', basketShot, false],
    ['drag', basketShotDrag, true],
  ] as const)(
    'shows the computed basket result after the downward crossing (%s)',
    (_label, scene, drag) => {
      useSettingsStore.setState({ motion: 'reduce', locale: 'vi' });
      useWorkspaceStore.setState({ simTime: 0, playing: false });
      placeState.id = 'court';
      const angle = scene.defaults.angle ?? (52 * Math.PI) / 180;
      const h0 = scene.defaults.h0 ?? 2.1;
      const g = scene.defaults.g ?? 9.81;
      const launch = { angle, h0, g };
      const centerSpeed = drag ? basketDragCenterSpeed(launch) : basketNoDragCenterSpeed(launch);
      if (centerSpeed === null) throw new Error('the default drag shot must reach the hoop');

      for (const [offset, expectedKind] of [
        [-0.8, 'short'],
        [0, 'made'],
        // Over the board and down behind it: the one long shot nothing stops.
        [null, 'long'],
      ] as const) {
        const input =
          offset === null
            ? { ...launch, angle: ((drag ? 46 : 44) * Math.PI) / 180, v0: drag ? 10 : 9.8 }
            : { ...launch, v0: centerSpeed + offset };
        const analysis = drag ? basketDopriAnalysis(input) : basketNoDragAnalysis(input);
        if (!analysis.crossing) throw new Error('expected a downward ring crossing');
        expect(basketBlocked(input, analysis, drag ? 1 : 0)).toBe(false);
        const crossingTime = analysis.crossing.time;
        expect(analysis.outcome).toBe(
          expectedKind === 'short' ? -1 : expectedKind === 'long' ? 1 : 0,
        );
        const renderState = new Float64Array(7);
        renderState[PS.y] = h0;
        renderState[PS.vx] = input.v0 * Math.cos(angle);
        renderState[PS.vy] = input.v0 * Math.sin(angle);
        renderState[PS.ay] = -g;
        sim.renderState = renderState;
        useSimStore.setState({
          scene,
          params: { ...scene.defaults, ...input },
          intervened: false,
          scrubTime: crossingTime - 0.01,
          tick: 0,
        });
        const view = render(<Throw3DView />);
        expect(screen.queryByTestId('basket-result')).toBeNull();

        act(() => {
          useSimStore.setState({ scrubTime: crossingTime, tick: 1 });
        });
        const expectedText =
          expectedKind === 'made'
            ? 'Vào rổ'
            : `Trượt: ${expectedKind === 'short' ? 'ngắn' : 'dài'} ${formatNumber(
                'vi',
                Math.abs(analysis.signedMiss) * 100,
                { maximumSignificantDigits: 3 },
              )} cm`;
        expect(screen.getByTestId('basket-result')).toHaveTextContent(expectedText);
        view.unmount();
      }
    },
  );

  it.each([
    ['no drag', basketShot, false],
    ['drag', basketShotDrag, true],
  ] as const)(
    'a ball stopped by the board says so when the run ends (%s)',
    (_label, scene, drag) => {
      useSettingsStore.setState({ motion: 'reduce', locale: 'vi' });
      useWorkspaceStore.setState({ simTime: 0, playing: false });
      placeState.id = 'court';
      for (const [v0, degrees] of [
        [8, 52],
        [8.5, 52],
        // Too flat to come down through rim height at all: it stops at the front of the net.
        [8, 30],
      ] as const) {
        const input = { v0, angle: (degrees * Math.PI) / 180, h0: 2.1, g: 9.81 };
        const analysis = drag ? basketDopriAnalysis(input) : basketNoDragAnalysis(input);
        expect(basketBlocked(input, analysis, drag ? 1 : 0)).toBe(true);
        const { end } = basketRun(input, drag ? 1 : 0);
        // The run is over before the ball would be down at rim height.
        expect(end.t).toBeLessThan(analysis.crossing?.time ?? Infinity);
        expect(end.y).toBeGreaterThan(0);
        const renderState = new Float64Array(7);
        renderState[PS.x] = end.x;
        renderState[PS.y] = end.y;
        renderState[PS.landed] = 1;
        sim.renderState = renderState;
        useSimStore.setState({
          scene,
          params: { ...scene.defaults, ...input },
          intervened: false,
          scrubTime: end.t,
          tick: 0,
        });
        const view = render(<Throw3DView />);
        expect(screen.getByTestId('basket-result')).toHaveTextContent(
          'Trượt: chạm lưới, bảng hoặc trụ',
        );
        view.unmount();
        const answers = scene.solve({ ...scene.defaults, ...input }, 'vi').answers;
        for (const id of analysis.crossing
          ? ['basket_result', 'ring_x', 'ring_offset']
          : ['basket_result'])
          expect(answers.find((a) => a.id === id)?.label.vi).toContain(
            'nếu không có lưới, bảng và trụ',
          );
      }
    },
  );

  it.each([
    ['no drag', basketShot, false],
    ['drag', basketShotDrag, true],
  ] as const)(
    'waits for landing when the ball never reaches ring height (%s)',
    (_label, scene, drag) => {
      useSettingsStore.setState({ motion: 'reduce', locale: 'vi' });
      useWorkspaceStore.setState({ simTime: 0, playing: false });
      placeState.id = 'court';
      const input = { v0: 5, angle: Math.PI / 6, h0: 1.8, g: 9.81 };
      const analysis = drag ? basketDopriAnalysis(input) : basketNoDragAnalysis(input);
      expect(analysis.crossing).toBeNull();
      expect(analysis.outcome).toBe(-1);
      const renderState = new Float64Array(7);
      renderState[PS.y] = input.h0;
      renderState[PS.landed] = 0;
      sim.renderState = renderState;
      useSimStore.setState({
        scene,
        params: { ...scene.defaults, ...input },
        intervened: false,
        scrubTime: 0,
        tick: 0,
      });
      render(<Throw3DView />);
      expect(screen.queryByTestId('basket-result')).toBeNull();

      act(() => {
        renderState[PS.landed] = 1;
        useSimStore.setState({ tick: 1 });
      });
      const expectedText = `Trượt: ngắn ${formatNumber('vi', Math.abs(analysis.signedMiss) * 100, {
        maximumSignificantDigits: 3,
      })} cm`;
      expect(screen.getByTestId('basket-result')).toHaveTextContent(expectedText);
    },
  );
});
