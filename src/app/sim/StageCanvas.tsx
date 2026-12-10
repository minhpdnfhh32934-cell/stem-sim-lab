import { useEffect, useRef } from 'react';
import { useT } from '@/app/i18n';
import { formatNumber } from '@/app/i18n';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { focusUnlessTyping } from '@/app/shortcuts/shortcuts';
import { touchFirst } from '@/ui/pointer';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { FrameMonitor } from '@/perf/frameMonitor';
import { reportOverload, usePerfStore, useTierConfig } from '@/perf/perfStore';
import { Camera } from '@/physics/render/camera';
import { drawGrid, line, polyline, text } from '@/physics/render/draw';
import type { PhysicsScene, ThemeColors } from '@/physics/types';
import { useCompareStore } from './compare';
import { measureSegment } from './measure';
import { PICK_MIN_PX, TOUCH_PICK_MIN_PX, pickBody } from './pick';
import { pinchStep, type Point } from './pinch';
import { sim } from './runtime';
import { useSimStore } from './simStore';
import { readThemeColors } from './themeColors';

/** How far a finger moves before it drags, pans or measures (a tap or a pinch stays a view change). */
const TOUCH_SLOP_PX = 8;

type Measure = {
  kind: 'ruler' | 'protractor';
  a: { x: number; y: number };
  b: { x: number; y: number };
};

/**
 * The 2D simulation canvas: owns the animation loop, camera, pointer interaction
 * (select, drag with spring constraint, pan, zoom; two fingers pinch) and measuring tools. It draws every frame while
 * the run plays; paused, only when something it draws changed (#402: battery).
 */
export function StageCanvas({ scene }: { scene: PhysicsScene }) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const camRef = useRef(new Camera());
  const colorsRef = useRef<ThemeColors | null>(null);
  const measureRef = useRef<Measure | null>(null);
  const theme = useResolvedTheme();
  const tier = useTierConfig();
  const fitRequest = useSimStore((s) => s.fitRequest);
  const tool = useWorkspaceStore((s) => s.activeTool);
  const toolRef = useRef(tool);
  // Asks the loop for one more picture (set by the loop's effect).
  const wakeRef = useRef(() => {});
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

  // Focus the canvas when a scene opens so Space/R work immediately (not while typing a problem).
  useEffect(() => {
    focusUnlessTyping(canvasRef.current);
  }, [scene]);

  // Frame the scene on open / parameter change / "fit view".
  useEffect(() => {
    const cam = camRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    cam.resize(r.width, r.height);
    cam.fit(scene.view(useSimStore.getState().params));
    wakeRef.current();
  }, [scene, fitRequest]);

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
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      labelLeft = tools ? tools.getBoundingClientRect().right - r.left + 4 : 4;
      dpr = Math.min(window.devicePixelRatio || 1, tier.pixelRatioCap);
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      const first = cam.width === 800 && cam.height === 600;
      cam.resize(r.width, r.height);
      if (first) cam.fit(scene.view(useSimStore.getState().params));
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
      raf = playing || sim.awake ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => {
      dirty = true;
      if (raf) return;
      last = -1;
      raf = requestAnimationFrame(loop);
    };
    wakeRef.current = wake;
    wake();
    const ro = new ResizeObserver(() => {
      resize();
      wake();
    });
    ro.observe(canvas);
    if (tools) ro.observe(tools);
    // What `render` reads: the run's frames, the lesson's stores (a paused picture never stays
    // behind its numbers).
    const unsubscribe = [
      sim.onWake(wake),
      useSimStore.subscribe(wake),
      useCompareStore.subscribe(wake),
    ];

    const render = (c: CanvasRenderingContext2D, ratio: number) => {
      const colors = colorsRef.current ?? readThemeColors();
      const state = sim.renderState;
      const sstate = useSimStore.getState();
      const locale = useSettingsStore.getState().locale;
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.clearRect(0, 0, cam.width, cam.height);
      c.imageSmoothingEnabled = tier.antialias;
      drawGrid(c, cam, colors, locale, scene.yStretch?.(useSimStore.getState().params), labelLeft);
      if (!state || sstate.validation.length > 0) return;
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
        const stride = Math.max(1, Math.floor(end / 600));
        const tracks: { x: number; y: number }[][] = [];
        for (let i = 0; i < end; i += stride) {
          const s = h.states[i];
          if (!s) continue;
          scene.trail(s, p).forEach((pt, k) => {
            (tracks[k] ??= []).push(pt);
          });
        }
        scene.trail(state, p).forEach((pt, k) => (tracks[k] ??= []).push(pt));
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
          time: sim.latest?.t ?? 0,
        },
      });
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
          `${formatNumber(locale, d, { maximumSignificantDigits: 4 })} m`,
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
      cancelAnimationFrame(raf);
      ro.disconnect();
      for (const off of unsubscribe) off();
      wakeRef.current = () => {};
      usePerfStore.getState().setFps(null);
    };
  }, [scene, tier]);

  // Pointer interaction.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cam = camRef.current;
    // 'finger': one finger down that has not moved yet (it may still become a tap or a pinch).
    let mode: 'none' | 'pan' | 'drag' | 'param' | 'measure' | 'finger' | 'pinch' = 'none';
    // A body dragged through its parameters (`dragTo`) and whether the run was playing.
    let paramBody: PhysicsScene['bodies'][number] | null = null;
    let wasPlaying = false;
    let lastX = 0;
    let lastY = 0;
    // The fingers in use (at most two; another one is ignored): pointer id → last screen point.
    const fingers = new Map<number, Point>();

    const local = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return { sx: e.clientX - r.left, sy: e.clientY - r.top };
    };

    const pick = (sx: number, sy: number, touch: boolean) => {
      const state = sim.renderState;
      if (!state) return null;
      const p = useSimStore.getState().params;
      const min = touch ? TOUCH_PICK_MIN_PX : PICK_MIN_PX;
      return pickBody(scene.bodies, state, p, (x, y) => cam.toScreen(x, y), cam.scale, sx, sy, min);
    };
    const measuring = () => toolRef.current === 'ruler' || toolRef.current === 'protractor';
    const select = (sx: number, sy: number, touch: boolean) => {
      const hit = pick(sx, sy, touch);
      if (hit) useSimStore.setState({ selected: hit.id });
      else if (toolRef.current === 'select') useSimStore.setState({ selected: null });
      return hit;
    };

    /** What a press starts: a mouse at once, a finger only once it has moved (`move`). */
    const press = (sx: number, sy: number, button: number, touch: boolean) => {
      lastX = sx;
      lastY = sy;
      if (button === 1) {
        mode = 'pan';
        return;
      }
      const w = cam.toWorld(sx, sy);
      const mode0 = toolRef.current;
      if (mode0 === 'ruler' || mode0 === 'protractor') {
        measureRef.current = { kind: mode0, a: w, b: w };
        mode = 'measure';
        return;
      }
      const hit = select(sx, sy, touch);
      if (hit) {
        const body = scene.bodies[hit.index];
        if (body?.dragTo) {
          mode = 'param';
          paramBody = body;
          wasPlaying = useWorkspaceStore.getState().playing;
          return;
        }
        if (body?.draggable) {
          mode = 'drag';
          sim.input({ kind: 'dragStart', body: hit.index, x: w.x, y: w.y });
          // The spring constraint needs the clock running to move the body.
          if (!useWorkspaceStore.getState().playing) sim.togglePlay();
          return;
        }
      }
      mode = 'pan';
    };
    const down = (e: PointerEvent) => {
      const { sx, sy } = local(e);
      canvas.setPointerCapture(e.pointerId);
      if (e.pointerType === 'touch') {
        if (fingers.size >= 2) return;
        if (fingers.size === 1) {
          // A second finger before the first moved (or while it pans) zooms the view only: no
          // input, no intervention mark, no run started. A drag or a measure keeps its one finger.
          if (mode !== 'finger' && mode !== 'pan' && mode !== 'pinch') return;
          mode = 'pinch';
        } else {
          mode = 'finger';
          lastX = sx;
          lastY = sy;
        }
        fingers.set(e.pointerId, { x: sx, y: sy });
        return;
      }
      press(sx, sy, e.button, false);
      wakeRef.current();
    };

    const move = (e: PointerEvent) => {
      const { sx, sy } = local(e);
      if (e.pointerType === 'touch') {
        const from = fingers.get(e.pointerId);
        if (!from) return;
        if (mode === 'pinch') {
          const [a0, b0] = [...fingers.values()];
          fingers.set(e.pointerId, { x: sx, y: sy });
          const [a1, b1] = [...fingers.values()];
          // One finger left after a pinch does nothing until every finger is up.
          if (!a0 || !b0 || !a1 || !b1) return;
          const step = pinchStep(a0, b0, a1, b1);
          cam.panPixels(step.pan.x, step.pan.y);
          cam.zoomAt(step.at.x, step.at.y, step.factor);
          wakeRef.current();
          return;
        }
        fingers.set(e.pointerId, { x: sx, y: sy });
        if (mode === 'finger') {
          if (Math.hypot(sx - lastX, sy - lastY) < TOUCH_SLOP_PX) return;
          press(lastX, lastY, 0, true);
        }
      }
      const w = cam.toWorld(sx, sy);
      if (mode === 'pan') {
        cam.panPixels(sx - lastX, sy - lastY);
      } else if (mode === 'drag') {
        sim.input({ kind: 'dragMove', x: w.x, y: w.y });
      } else if (mode === 'param' && paramBody?.dragTo) {
        const { params: p, sources } = useSimStore.getState();
        const next = paramBody.dragTo(w.x, w.y, p, sources);
        if (Object.entries(next).some(([k, v]) => p[k] !== v)) sim.setParams(next, 'user', false);
      } else if (mode === 'measure' && measureRef.current) {
        measureRef.current = { ...measureRef.current, b: w };
      } else {
        const hit = pick(sx, sy, false);
        const draggable = hit && scene.bodies[hit.index]?.draggable;
        canvas.style.cursor = draggable
          ? 'grab'
          : measuring()
            ? 'crosshair'
            : hit
              ? 'pointer'
              : 'default';
      }
      lastX = sx;
      lastY = sy;
      if (mode !== 'none') wakeRef.current();
    };

    const up = (e: PointerEvent) => {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      if (e.pointerType === 'touch') {
        if (!fingers.delete(e.pointerId)) return;
        if (mode === 'pinch') {
          if (fingers.size === 0) mode = 'none';
          return;
        }
        // A tap (a finger that never moved) only selects.
        if (mode === 'finger' && e.type === 'pointerup' && !measuring()) select(lastX, lastY, true);
      }
      if (mode === 'drag') sim.input({ kind: 'dragEnd' });
      // Each move restarted the run (paused): a run that was playing plays on.
      if (mode === 'param' && wasPlaying && !useWorkspaceStore.getState().playing) sim.togglePlay();
      paramBody = null;
      mode = 'none';
      wakeRef.current();
    };

    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { sx, sy } = local(e);
      cam.zoomAt(sx, sy, Math.exp(-e.deltaY * 0.0015));
      wakeRef.current();
    };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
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
