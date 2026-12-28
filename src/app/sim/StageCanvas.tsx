import { useCallback, useEffect, useRef } from 'react';
import { useT } from '@/app/i18n';
import { formatNumber } from '@/app/i18n';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { focusUnlessTyping } from '@/app/shortcuts/shortcuts';
import { touchFirst } from '@/ui/pointer';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { toolInEffect, useWorkspaceStore } from '@/app/workspaceStore';
import { cancelFrame, requestFrame } from '@/perf/frames';
import { FrameMonitor } from '@/perf/frameMonitor';
import { reportOverload, usePerfStore, useTierConfig } from '@/perf/perfStore';
import { Camera } from '@/physics/render/camera';
import {
  drawAxisNumbers,
  drawGrid,
  line,
  polyline,
  setLabelHalo,
  text,
  writeBlockLabels,
} from '@/physics/render/draw';
import type { BodyDef, PhysicsScene, ThemeColors } from '@/physics/types';
import { earlierPlaces, latestLap, useCompareStore } from './compare';
import { measureSegment } from './measure';
import { TOUCH_SLACK, pickBody } from './pick';
import { pinchStep, type Point } from './pinch';
import { sim } from './runtime';
import { useSimStore } from './simStore';
import { readThemeColors } from './themeColors';
import { VIRTUAL_POINTERS, type VirtualPointerState } from './virtualPointer';

/** How far a finger moves before it drags, pans or measures (a tap or a pinch stays a view change). */
const TOUCH_SLOP_PX = 8;

type Measure = {
  kind: 'ruler' | 'protractor';
  a: { x: number; y: number };
  b: { x: number; y: number };
};

/** How far beside a body (px) a hand may be to take it: it is steered from afar, without a tip. */
const HAND_SLACK = 36;
/** A hand that closes this long (ms) before it reaches a body still takes it. */
const LATE_MS = 300;

/**
 * The 2D simulation canvas: owns the animation loop, camera, pointer interaction
 * (select, drag with spring constraint, pan, zoom; two fingers pinch) and measuring tools. It draws every frame while
 * the run plays; paused, only when something it draws changed (#402: battery).
 */
export function StageCanvas({
  scene,
  insetRight = 0,
  insetBottom = 0,
}: {
  scene: PhysicsScene;
  /** Pixels a panel covers along the right edge: the picture keeps clear of them. */
  insetRight?: number;
  /** Pixels a bottom sheet covers: the picture keeps the landing clear of it. */
  insetBottom?: number;
}) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const camRef = useRef(new Camera());
  const insetRef = useRef({ right: insetRight, bottom: insetBottom });
  // The view as last fitted: any other view is the learner's own.
  const fittedRef = useRef({ scale: 0, cx: 0, cy: 0 });
  const colorsRef = useRef<ThemeColors | null>(null);
  const measureRef = useRef<Measure | null>(null);
  const theme = useResolvedTheme();
  const tier = useTierConfig();
  const fitRequest = useSimStore((s) => s.fitRequest);
  const tool = useWorkspaceStore((s) => toolInEffect(s.activeTool, scene.axisUnit));
  const toolRef = useRef(tool);
  // Asks the loop for one more picture (set by the loop's effect).
  const wakeRef = useRef(() => {});
  // The body hand `i` holds, or would take now (set by the pointers' effect).
  const handBodyRef = useRef<(i: number, v: VirtualPointerState) => BodyDef | undefined>(
    () => undefined,
  );
  // Canvas labels follow the language and the text size (`--font-scale`, set before this effect).
  const locale = useSettingsStore((s) => s.locale);
  const fontScale = useSettingsStore((s) => s.fontScale);
  const presentation = useLayoutStore((s) => s.presentation);
  useEffect(() => {
    toolRef.current = tool;
  }, [tool]);

  // Theme colors (re-read when the theme changes); a paused picture is drawn again.
  useEffect(() => {
    colorsRef.current = readThemeColors();
    wakeRef.current();
  }, [theme, locale, fontScale, presentation]);

  // Focus the canvas when a scene opens so Space/R work immediately (not while typing a problem, nor
  // while the arrow keys move along the lesson's row: the next press would reach the canvas).
  useEffect(() => {
    if (document.activeElement?.matches('.lesson-sims [role="tab"]:focus-visible')) return;
    focusUnlessTyping(canvasRef.current);
  }, [scene]);

  const fit = useCallback(() => {
    const cam = camRef.current;
    // The tool column and the title lie over the picture's own margin (48 px) and a little more.
    const stage = canvasRef.current?.closest('.stage');
    const box = canvasRef.current?.getBoundingClientRect();
    const tools = stage?.querySelector('.stage__toolbar')?.getBoundingClientRect();
    const title = stage?.querySelector('.stage__hud')?.getBoundingClientRect();
    const { params, validation } = useSimStore.getState();
    cam.fit(
      // Refused values (h₀ < 0 in a file) may leave no view at all.
      scene.view(validation.length > 0 ? scene.defaults : params),
      undefined,
      insetRef.current.right,
      insetRef.current.bottom,
      box && tools?.width ? tools.right - box.left + 12 - 48 : 0,
      box && title?.height ? title.bottom - box.top + 8 - 48 : 0,
    );
    fittedRef.current = { scale: cam.scale, cx: cam.cx, cy: cam.cy };
  }, [scene]);
  /** The view is still the one last fitted, not one the learner moved or zoomed. */
  const isFitted = useCallback(() => {
    const cam = camRef.current;
    const fitted = fittedRef.current;
    return cam.scale === fitted.scale && cam.cx === fitted.cx && cam.cy === fitted.cy;
  }, []);

  // A panel came or went over the right edge: fit again, unless the learner moved the view.
  useEffect(() => {
    if (insetRef.current.right === insetRight && insetRef.current.bottom === insetBottom) return;
    insetRef.current = { right: insetRight, bottom: insetBottom };
    if (!isFitted()) return;
    fit();
    wakeRef.current();
  }, [insetBottom, insetRight, fit, isFitted]);

  // Frame the scene on open / parameter change / "fit view".
  useEffect(() => {
    const cam = camRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    cam.resize(r.width, r.height);
    fit();
    wakeRef.current();
  }, [fit, fitRequest]);

  // Resize + render loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const cam = camRef.current;
    let dpr = Math.min(window.devicePixelRatio || 1, tier.pixelRatioCap);
    // The y numbers start right of the tool palette (UI-02), measured, so a larger font follows.
    const tools = canvas.closest('.stage')?.querySelector('.stage__toolbar');
    let labelLeft = 4;
    /** Follows the size on screen; true when that cleared the canvas (writing its size does). */
    const resize = (): boolean => {
      const r = canvas.getBoundingClientRect();
      labelLeft = tools ? tools.getBoundingClientRect().right - r.left + 4 : 4;
      dpr = Math.min(window.devicePixelRatio || 1, tier.pixelRatioCap);
      const width = Math.max(1, Math.round(r.width * dpr));
      const height = Math.max(1, Math.round(r.height * dpr));
      const cleared = canvas.width !== width || canvas.height !== height;
      if (cleared) {
        canvas.width = width;
        canvas.height = height;
      }
      const first = cam.width === 800 && cam.height === 600;
      cam.resize(r.width, r.height);
      // A larger stage (window, panel) gets a larger picture, unless the learner moved the view.
      if (first || isFitted()) fit();
      return cleared;
    };
    resize();

    const monitor = new FrameMonitor(1 / 60);
    // -1: the loop has just (re)started; its first frame only reads the clock (`dt` 0), so a run
    // started from rest steps in time with the screen's frames, as with a loop that never stopped.
    let last = -1;
    let lastFpsPush = 0;
    let raf = 0;
    let dirty = true;
    const loop = (now: number) => {
      const dt = last < 0 ? 0 : (now - last) / 1000;
      last = now;
      const playing = useWorkspaceStore.getState().playing;
      if (playing) {
        monitor.record(dt);
        if (monitor.overloaded) {
          reportOverload();
          monitor.resetOverload();
        }
      }
      sim.tick(dt);
      if (playing || dirty) {
        dirty = false;
        render(ctx, dpr);
      }
      if (!playing || now - lastFpsPush > 400) {
        lastFpsPush = now;
        usePerfStore.getState().setFps(playing ? monitor.fps : null);
      }
      // Paused with nothing owed: no frame until a change wakes the loop.
      raf = playing || sim.awake ? requestFrame(loop) : 0;
    };
    const wake = () => {
      dirty = true;
      if (raf) return;
      last = -1;
      raf = requestFrame(loop);
    };
    wakeRef.current = wake;
    wake();
    const ro = new ResizeObserver(() => {
      // Drawn again before this frame is shown: a beat later would show the cleared canvas.
      if (resize()) render(ctx, dpr);
      else wake();
    });
    ro.observe(canvas);
    if (tools) ro.observe(tools);
    // What `render` reads: the run's frames, the lesson's stores (a paused picture never stays
    // behind its numbers).
    const unsubscribe = [
      sim.onWake(wake),
      useSimStore.subscribe(wake),
      useCompareStore.subscribe(wake),
      ...VIRTUAL_POINTERS.map((pointer) =>
        pointer.subscribe((v, prev) => {
          // The same reading again is the same picture.
          const keys = ['source', 'x', 'y', 'pressed', 'closure'] as const;
          if (keys.some((key) => v[key] !== prev[key])) wake();
        }),
      ),
    ];

    const render = (c: CanvasRenderingContext2D, ratio: number) => {
      const colors = colorsRef.current ?? readThemeColors();
      drawScene(c, ratio, colors);
      VIRTUAL_POINTERS.forEach((pointer, i) => {
        const v = pointer.getState();
        drawAim(c, colors, handBodyRef.current(i, v), v.pressed);
        drawPointer(c, colors, v);
      });
    };

    // A ring around the body a hand holds, dashed around the one it would take.
    const drawAim = (
      c: CanvasRenderingContext2D,
      colors: ThemeColors,
      body: BodyDef | undefined,
      holds: boolean,
    ) => {
      const state = sim.renderState;
      if (!body || !state) return;
      const p = useSimStore.getState().params;
      const at = body.position(state, p);
      const { sx, sy } = cam.toScreen(at.x, at.y);
      c.beginPath();
      c.arc(sx, sy, Math.max(14, body.radius(p) * cam.scale) + 8, 0, 2 * Math.PI);
      c.strokeStyle = colors.accent;
      c.lineWidth = holds ? 3 : 2;
      c.setLineDash(holds ? [] : [6, 5]);
      c.stroke();
      c.setLineDash([]);
    };

    // A virtual pointer (webcam hand) above the scene: a ring that narrows as the hand closes, a
    // filled dot while it holds.
    const drawPointer = (
      c: CanvasRenderingContext2D,
      colors: ThemeColors,
      v: VirtualPointerState,
    ) => {
      if (!v.source) return;
      c.beginPath();
      const radius = v.pressed ? 8 : 18 - 8 * Math.min(1, v.closure ?? 0);
      c.arc(v.x * cam.width, v.y * cam.height, radius, 0, 2 * Math.PI);
      if (v.pressed) {
        c.fillStyle = colors.accent;
        c.fill();
      } else {
        c.strokeStyle = colors.accent;
        c.lineWidth = 2.5;
        c.setLineDash([]);
        c.stroke();
      }
    };

    const drawScene = (c: CanvasRenderingContext2D, ratio: number, colors: ThemeColors) => {
      const state = sim.renderState;
      const sstate = useSimStore.getState();
      const locale = useSettingsStore.getState().locale;
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.clearRect(0, 0, cam.width, cam.height);
      c.imageSmoothingEnabled = tier.antialias;
      const axisNumbers = () => {
        if (scene.axisUnit === null) return;
        const stretch = scene.yStretch?.(sstate.params);
        drawAxisNumbers(c, cam, colors, locale, stretch, labelLeft, scene.axisUnit);
      };
      if (scene.axisUnit === null) setLabelHalo(colors.stage);
      else drawGrid(c, cam, colors);
      if (!state || sstate.validation.length > 0) {
        axisNumbers();
        return;
      }
      const p = sstate.params;
      // Pinned run (before / after): a copy of its recorded trail, dashed and muted.
      const ghost = useCompareStore.getState().ghost;
      if (ghost && ghost.sceneId === scene.id) {
        for (const tr of ghost.tracks) polyline(c, cam, tr, colors.muted, 1.6, [7, 6]);
      }
      // Trail from recorded history (up to the current time when scrubbing).
      if (sstate.trail && scene.trail) {
        const h = sim.history;
        const end = sstate.scrubTime !== null ? h.indexAt(sstate.scrubTime) + 1 : h.length;
        const lap = scene.endless
          ? latestLap(h, end, scene.period?.(p))
          : { from: 0, stride: Math.max(1, Math.floor(end / 600)) };
        const { from, stride } = lap;
        const tracks: { x: number; y: number }[][] = [];
        for (let i = from; i < end; i += stride) {
          const s = h.states[i];
          if (!s) continue;
          scene.trail(s, p).forEach((pt, k) => {
            (tracks[k] ??= []).push(pt);
          });
        }
        scene.trail(state, p).forEach((pt, k) => (tracks[k] ??= []).push(pt));
        for (const tr of earlierPlaces(h, scene, p, lap)) polyline(c, cam, tr, colors.accent, 1.6);
        for (const tr of tracks) polyline(c, cam, tr, colors.accent, 1.6);
      }
      scene.draw({
        ctx: c,
        cam,
        state,
        p,
        opts: {
          vectors: sstate.vectors,
          trail: sstate.trail,
          intervened: sstate.intervened,
          selected: sstate.selected,
          locale,
          colors,
          // Keep time aligned with the interpolated state passed above, including while scrubbing.
          time: sim.renderTime,
        },
      });
      writeBlockLabels();
      axisNumbers();
      drawMeasure(c, colors, locale);
    };

    const drawMeasure = (c: CanvasRenderingContext2D, colors: ThemeColors, locale: 'vi' | 'en') => {
      const m = measureRef.current;
      if (!m) return;
      const { a, b } = m;
      line(c, cam, a.x, a.y, b.x, b.y, colors.accent, 2);
      const real = measureSegment(a, b, scene.yStretch?.(useSimStore.getState().params));
      if (m.kind === 'ruler') {
        const d = real.length;
        text(
          c,
          cam,
          (a.x + b.x) / 2,
          (a.y + b.y) / 2,
          `${formatNumber(locale, d, { maximumSignificantDigits: 4 })} ${scene.axisUnit ?? 'm'}`,
          colors.accent,
          'center',
          { x: 0, y: -8 },
        );
      } else {
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const r = Math.hypot(b.x - a.x, b.y - a.y) * 0.3;
        line(
          c,
          cam,
          a.x,
          a.y,
          a.x + Math.hypot(b.x - a.x, b.y - a.y),
          a.y,
          colors.faint,
          1,
          [4, 4],
        );
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const th = (ang * i) / 24;
          pts.push({ x: a.x + r * Math.cos(th), y: a.y + r * Math.sin(th) });
        }
        polyline(c, cam, pts, colors.accent, 1.5);
        text(
          c,
          cam,
          a.x + r * Math.cos(ang / 2),
          a.y + r * Math.sin(ang / 2),
          `${formatNumber(locale, (Math.abs(real.angle) * 180) / Math.PI, { maximumFractionDigits: 1 })}°`,
          colors.accent,
          'left',
          { x: 6, y: 0 },
        );
      }
    };

    return () => {
      cancelFrame(raf);
      ro.disconnect();
      for (const off of unsubscribe) off();
      wakeRef.current = () => {};
      usePerfStore.getState().setFps(null);
    };
  }, [fit, isFitted, scene, tier]);

  // Pointer interaction: the mouse (or touch) and each virtual pointer keep their own drag. A press
  // is ignored while another pointer is busy, except that two hands may hold two bodies
  // (`canHoldToo`).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cam = camRef.current;

    const local = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return { sx: e.clientX - r.left, sy: e.clientY - r.top };
    };

    const pick = (sx: number, sy: number, slack?: number, only?: (b: BodyDef) => boolean) => {
      const state = sim.renderState;
      if (!state) return null;
      const p = useSimStore.getState().params;
      const toScreen = (x: number, y: number) => cam.toScreen(x, y);
      return pickBody(scene.bodies, state, p, toScreen, cam.scale, sx, sy, slack, only);
    };
    /** The body a hand takes there: hands take only what is drawn and can be pulled, also from near by. */
    const reach = (sx: number, sy: number) =>
      useSimStore.getState().validation.length > 0
        ? null
        : pick(sx, sy, HAND_SLACK, (b) => b.draggable || b.dragTo !== undefined);
    const measures = () => toolRef.current === 'ruler' || toolRef.current === 'protractor';

    // Bodies held through their parameters in the run `paramRun`.
    let paramHolds = 0;
    let paramRun = 0;
    /** The restarts that drags made themselves. */
    let ownRestarts = 0;
    const otherRestarts = () => sim.restartId - ownRestarts;
    // A drag paused the playing run by changing a parameter: the `otherRestarts` of that moment.
    // Once the learner plays on or starts the run over, the pause is theirs.
    let stopped: number | null = null;
    const offPlay = useWorkspaceStore.subscribe((s, prev) => {
      if (s.playing && !prev.playing) stopped = null;
    });

    /** One pointer's press, move and release, in canvas pixels; `byHand`: a virtual pointer. */
    const pointer = (byHand = false) => {
      let mode: 'none' | 'pan' | 'drag' | 'param' | 'measure' = 'none';
      // The body held, pulled in the engine ('drag') or through its parameters ('param').
      let held = -1;
      // What a click here selects if the body held is not moved (see `PickHit.under`).
      let under: string | undefined;
      let lastX = 0;
      let lastY = 0;
      // A hand or a finger takes a body from near by: the body keeps its place beside it.
      let offX = 0;
      let offY = 0;
      // The run the press started in: a reopened lesson or a Reset is a new run.
      let run = 0;
      let restart = 0;

      /** Busy; a body held in a run that is over is not: a Reset lets go of it. */
      const busy = () =>
        mode !== 'none' &&
        (held < 0 || run === sim.runId) &&
        // A parameter that starts the run over ends the pull in the engine too.
        (mode !== 'drag' || restart === sim.restartId);

      const press = (
        sx: number,
        sy: number,
        button: number,
        slack = 0,
        hit = byHand ? reach(sx, sy) : pick(sx, sy, slack),
      ) => {
        run = sim.runId;
        held = -1;
        under = undefined;
        lastX = sx;
        lastY = sy;
        offX = 0;
        offY = 0;
        if (button === 1) {
          mode = 'pan';
          return;
        }
        let w = cam.toWorld(sx, sy);
        const mode0 = toolRef.current;
        if (mode0 === 'ruler' || mode0 === 'protractor') {
          measureRef.current = { kind: mode0, a: w, b: w };
          mode = 'measure';
          return;
        }
        if (hit) {
          useSimStore.setState({ selected: hit.id });
          under = hit.under;
          const body = scene.bodies[hit.index];
          const state = sim.renderState;
          if ((byHand || slack > 0) && body && state) {
            const at = body.position(state, useSimStore.getState().params);
            const on = cam.toScreen(at.x, at.y);
            offX = on.sx - sx;
            offY = on.sy - sy;
            w = at;
          }
          if (body?.dragTo) {
            mode = 'param';
            held = hit.index;
            if (paramRun !== run) paramHolds = 0;
            paramRun = run;
            if (paramHolds++ === 0) stopped = null;
            return;
          }
          if (body?.draggable) {
            mode = 'drag';
            held = hit.index;
            restart = sim.restartId;
            sim.input({ kind: 'dragStart', body: hit.index, x: w.x, y: w.y });
            // The spring constraint needs the clock running to move the body.
            if (!useWorkspaceStore.getState().playing) sim.togglePlay();
            return;
          }
        } else if (byHand) {
          // A hand that closes on nothing must not drag the whole picture along.
          mode = 'none';
          return;
        } else if (mode0 === 'select') {
          useSimStore.setState({ selected: null });
        }
        mode = 'pan';
      };

      const move = (sx: number, sy: number) => {
        if (!busy()) return;
        const w = cam.toWorld(sx + offX, sy + offY);
        const dragTo = scene.bodies[held]?.dragTo;
        if (mode === 'pan') {
          cam.panPixels(sx - lastX, sy - lastY);
        } else if (mode === 'drag') {
          under = undefined;
          sim.input({ kind: 'dragMove', body: held, x: w.x, y: w.y });
        } else if (mode === 'param' && dragTo) {
          const { params: p, sources } = useSimStore.getState();
          const next = dragTo(w.x, w.y, p, sources);
          if (Object.entries(next).some(([k, v]) => p[k] !== v)) {
            under = undefined;
            const played = useWorkspaceStore.getState().playing;
            const restarts = sim.restartId;
            sim.setParams(next, 'user', false);
            ownRestarts += sim.restartId - restarts;
            if (played && !useWorkspaceStore.getState().playing) stopped = otherRestarts();
          }
        } else if (mode === 'measure' && measureRef.current) {
          measureRef.current = { ...measureRef.current, b: w };
        }
        lastX = sx;
        lastY = sy;
        wakeRef.current();
      };

      const up = () => {
        if (run === sim.runId) {
          const lastParam = mode === 'param' && --paramHolds === 0;
          if (mode === 'drag' && busy()) sim.input({ kind: 'dragEnd', body: held });
          if (under) useSimStore.setState({ selected: under });
          // Each move restarted the run (paused): a run that was playing plays on.
          if (lastParam && stopped === otherRestarts()) sim.togglePlay();
        }
        held = -1;
        under = undefined;
        mode = 'none';
        wakeRef.current();
      };

      return {
        press,
        move,
        up,
        idle: () => !busy(),
        held: () => (busy() ? held : -1),
        panning: () => mode === 'pan',
      };
    };

    const mouse = pointer();
    const hands = [pointer(true), pointer(true)] as const;

    /** The second hand may hold another body than the first one's, if both can move at once. */
    const canHoldToo = (sx: number, sy: number, first: number): boolean => {
      const hit = reach(sx, sy);
      const body = hit && scene.bodies[hit.index];
      const other = scene.bodies[first];
      if (!body || !other || hit.index === first) return false;
      if (!body.dragTo || !other.dragTo) {
        return body.draggable && !body.dragTo && !other.dragTo && scene.twoDrags === true;
      }
      // Two bodies that set the same parameters (the two sources: their distance) would fight.
      const { params: p, sources } = useSimStore.getState();
      const w = cam.toWorld(sx, sy);
      const keys = [body, other].map((b) =>
        Object.keys(b.dragTo?.(w.x, w.y, p, sources) ?? {})
          .sort()
          .join(),
      );
      return keys[0] !== keys[1];
    };

    /** Hand `i` may start here: nothing is there, or no one else holds it or what cannot move too. */
    const isFree = (i: number, sx: number, sy: number): boolean => {
      const other = hands[i === 0 ? 1 : 0];
      // A finger that waits may still take a body, and a pinch must stay a pinch.
      if (!mouse.idle() || touch === 'wait' || touch === 'pinch') return false;
      if (other.idle()) return true;
      return !measures() && (!reach(sx, sy) || canHoldToo(sx, sy, other.held()));
    };

    // A hand that closed just before it got there still takes the body: until then (for each hand),
    // in this run, unless the mouse takes hold first.
    const late = [-Infinity, -Infinity];
    // The mouse or pen that holds (-1: none).
    let finger = -1;
    // Fingers on the stage (at most two; another one is ignored): pointer id → last screen point.
    const fingers = new Map<number, Point>();
    // A finger acts only once it moves ('wait'): until then it may become a tap or a pinch (#402).
    let touch: 'none' | 'wait' | 'hold' | 'pinch' = 'none';
    let start: Point = { x: 0, y: 0 };
    // What lay under it then (a moving body goes on), and after which restart: one made since by
    // a parameter may have taken that body away.
    let startHit: ReturnType<typeof pick> = null;
    let startRestarts = 0;
    let heldRun = sim.runId;
    /** A Reset or a newly opened lesson lets go of everything: what is still down does nothing. */
    const letGoOfOldRun = () => {
      if (heldRun === sim.runId) return;
      heldRun = sim.runId;
      finger = -1;
      fingers.clear();
      touch = 'none';
      mouse.up();
    };
    const down = (e: PointerEvent) => {
      letGoOfOldRun();
      if (!hands.every((hand) => hand.idle())) return;
      const { sx, sy } = local(e);
      if (e.pointerType === 'touch') {
        if (fingers.size >= 2) return;
        if (fingers.size === 1) {
          // A second finger before the first moved (or while it pans) zooms the view only: no
          // input, no intervention mark, no run started. A drag or a measure keeps its one finger.
          const pans = touch === 'hold' && mouse.panning();
          if (touch !== 'wait' && touch !== 'pinch' && !pans) return;
          if (pans) mouse.up();
          touch = 'pinch';
        } else {
          if (!mouse.idle()) return;
          touch = 'wait';
          start = { x: sx, y: sy };
          startHit = pick(sx, sy, TOUCH_SLACK);
          startRestarts = otherRestarts();
        }
        fingers.set(e.pointerId, { x: sx, y: sy });
      } else {
        if (!mouse.idle() || fingers.size > 0) return;
        finger = e.pointerId;
        mouse.press(sx, sy, e.button);
      }
      late.fill(-Infinity);
      canvas.setPointerCapture(e.pointerId);
      wakeRef.current();
    };
    /** A finger moved: the pinch, or what a mouse does once it is past a few pixels. */
    const drag = (e: PointerEvent, sx: number, sy: number) => {
      if (!fingers.has(e.pointerId)) return;
      const [a0, b0] = [...fingers.values()];
      fingers.set(e.pointerId, { x: sx, y: sy });
      if (touch === 'pinch') {
        const [a1, b1] = [...fingers.values()];
        // One finger left after a pinch does nothing until every finger is up.
        if (!a0 || !b0 || !a1 || !b1) return;
        const step = pinchStep(a0, b0, a1, b1);
        cam.panPixels(step.pan.x, step.pan.y);
        cam.zoomAt(step.at.x, step.at.y, step.factor);
        wakeRef.current();
        return;
      }
      if (touch === 'wait') {
        if (
          startRestarts !== otherRestarts() ||
          Math.hypot(sx - start.x, sy - start.y) < TOUCH_SLOP_PX
        )
          return;
        touch = 'hold';
        mouse.press(start.x, start.y, 0, TOUCH_SLACK, startHit);
      }
      mouse.move(sx, sy);
    };
    const hover = (e: PointerEvent) => {
      letGoOfOldRun();
      const { sx, sy } = local(e);
      if (e.pointerType === 'touch') {
        drag(e, sx, sy);
        return;
      }
      if (mouse.idle()) {
        const hit = pick(sx, sy);
        const draggable = hit && scene.bodies[hit.index]?.draggable;
        canvas.style.cursor = draggable
          ? 'grab'
          : measures()
            ? 'crosshair'
            : hit
              ? 'pointer'
              : 'default';
      }
      if (e.pointerId === finger) mouse.move(sx, sy);
    };
    const release = (e: PointerEvent) => {
      letGoOfOldRun();
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      if (e.pointerType !== 'touch') {
        if (e.pointerId !== finger) return;
        finger = -1;
        mouse.up();
        return;
      }
      if (!fingers.delete(e.pointerId)) return;
      if (touch === 'hold') mouse.up();
      // A tap (a finger that never moved) only selects.
      const taps = touch === 'wait' && startRestarts === otherRestarts() && e.type === 'pointerup';
      if (taps && !measures()) {
        if (startHit) useSimStore.setState({ selected: startHit.under ?? startHit.id });
        else if (toolRef.current === 'select') useSimStore.setState({ selected: null });
        wakeRef.current();
      }
      if (fingers.size === 0 || touch !== 'pinch') touch = 'none';
    };

    // The virtual pointers (canvas fractions → pixels); a source leaving ends its drag cleanly.
    const offHands = VIRTUAL_POINTERS.map((virtual, i) => {
      const hand = hands[i === 0 ? 0 : 1];
      let run = 0;
      let restarts = 0;
      return virtual.subscribe((v, prev) => {
        const sx = v.x * cam.width;
        const sy = v.y * cam.height;
        const was = prev.source !== null && prev.pressed;
        const is = v.source !== null && v.pressed;
        // Opening the fingers shifts the point between them: the release itself moves nothing.
        const moved = v.x !== prev.x || v.y !== prev.y;
        if (v.source !== null && moved && (is || !was)) hand.move(sx, sy);
        if (is && !was) {
          late[i] = performance.now() + LATE_MS;
          run = sim.runId;
          restarts = otherRestarts();
        }
        const sameRun = run === sim.runId && restarts === otherRestarts();
        if (is && hand.idle() && sameRun && performance.now() <= (late[i] ?? 0)) {
          const free = isFree(i, sx, sy);
          if (free) hand.press(sx, sy, 0);
          // Once it has taken something, or found it taken, it has to open first.
          if (!free || !hand.idle()) late[i] = -Infinity;
        } else if (was && !is) hand.up();
      });
    });

    handBodyRef.current = (i, v) => {
      if (!v.source) return undefined;
      const held = scene.bodies[hands[i]?.held() ?? -1];
      const [sx, sy] = [v.x * cam.width, v.y * cam.height];
      // With a ruler in it, the hand measures.
      const takes = !v.pressed && !measures() && isFree(i, sx, sy);
      return held ?? (takes ? scene.bodies[reach(sx, sy)?.index ?? -1] : undefined);
    };

    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { sx, sy } = local(e);
      cam.zoomAt(sx, sy, Math.exp(-e.deltaY * 0.0015));
      wakeRef.current();
    };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', hover);
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
      for (const off of offHands) off();
      // A drag in progress ends with the canvas (the 3D view replaces it while the clock runs).
      mouse.up();
      for (const hand of hands) hand.up();
      offPlay();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', hover);
      canvas.removeEventListener('pointerup', release);
      canvas.removeEventListener('pointercancel', release);
      canvas.removeEventListener('wheel', wheel);
    };
  }, [scene]);

  // Clear measurements when the tool changes away from measuring.
  useEffect(() => {
    if (tool !== 'ruler' && tool !== 'protractor') measureRef.current = null;
    wakeRef.current();
  }, [tool]);

  return (
    <canvas
      ref={canvasRef}
      className="stage__canvas"
      role="img"
      aria-label={t(touchFirst() ? 'stage.canvasLabelTouch' : 'stage.canvasLabel')}
      tabIndex={0}
    />
  );
}
