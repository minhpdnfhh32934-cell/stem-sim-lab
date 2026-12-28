import { useCallback, useEffect, useRef, useState } from 'react';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { FrameMonitor } from '@/perf/frameMonitor';
import { cancelFrame, frameClock, requestFrame } from '@/perf/frames';
import { reportOverload, useTierConfig } from '@/perf/perfStore';
import { prefersReducedMotion } from '@/ui/three/availability';

export interface DrawContext {
  ctx: CanvasRenderingContext2D;
  /** Size in CSS pixels. */
  width: number;
  height: number;
  /** Seconds since the canvas started (0 when motion is reduced or not animated). */
  time: number;
  /** Reads a CSS custom property (theme token). */
  css: (name: string) => string;
}

/**
 * A 2D canvas that fills its parent, handles device-pixel ratio and resizes, and redraws
 * on theme changes. With `animate`, it redraws at most 60 times a second (paused when the tab is
 * hidden and frozen when the user prefers reduced motion).
 */
export function useCanvas(draw: (d: DrawContext) => void, animate: boolean, deps: unknown[]) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Also a state: a lesson may take its canvas away (a message instead) and bring a new one.
  const [shown, setShown] = useState<HTMLCanvasElement | null>(null);
  const ref = useCallback((canvas: HTMLCanvasElement | null) => {
    canvasRef.current = canvas;
    setShown(canvas);
  }, []);
  const drawRef = useRef(draw);
  const renderRef = useRef<() => void>(() => undefined);
  const theme = useResolvedTheme();
  const tier = useTierConfig();

  useEffect(() => {
    drawRef.current = draw;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvas !== shown) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduce = prefersReducedMotion();
    const cs = getComputedStyle(document.documentElement);
    const start = frameClock();
    let raf = 0;
    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, tier.pixelRatioCap);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      // Each colour is read once a picture: a lesson may ask for one per particle.
      const read = new Map<string, string>();
      const css = (name: string) => {
        let value = read.get(name);
        if (value === undefined) read.set(name, (value = cs.getPropertyValue(name).trim()));
        return value;
      };
      drawRef.current({
        ctx,
        width: w,
        height: h,
        time: animate && !reduce ? (frameClock() - start) / 1000 : 0,
        css,
      });
    };
    renderRef.current = render;
    const monitor = new FrameMonitor(1 / 60);
    let last = frameClock();
    const loop = (now: number) => {
      if (document.visibilityState === 'visible') {
        monitor.record((now - last) / 1000);
        if (monitor.overloaded) {
          reportOverload();
          monitor.resetOverload();
        }
        render();
      }
      last = now;
      raf = requestFrame(loop);
    };
    if (animate && !reduce) raf = requestFrame(loop);
    else if (animate) render();
    const ro = new ResizeObserver(render);
    ro.observe(canvas);
    return () => {
      cancelFrame(raf);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, animate, theme, tier.pixelRatioCap, ...deps.map((d) => (animate ? d : null))]);

  // A still canvas is only drawn again: a lesson that plays changes a dep 60 times a second.
  useEffect(() => {
    if (!animate && shown && canvasRef.current === shown) renderRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, animate, theme, tier.pixelRatioCap, ...deps]);

  return ref;
}
