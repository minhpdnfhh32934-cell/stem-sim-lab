import { useEffect, useRef } from 'react';

/**
 * Redraws at once when the graph rate allows, else once more with the latest data; `urgent` (the
 * learner drags the time bar) redraws at once always.
 */
export function useTrailingRedraw(
  draw: () => void,
  revision: unknown,
  graphHz: number,
  graphKey: unknown,
  urgent = false,
): void {
  const drawRef = useRef(draw);
  const lastDraw = useRef(Number.NEGATIVE_INFINITY);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    drawRef.current = draw;
  });

  useEffect(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, [graphHz, graphKey]);

  useEffect(() => {
    const interval = 1000 / graphHz;
    const remaining = interval - (performance.now() - lastDraw.current);
    if (remaining <= 0 || urgent) {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      lastDraw.current = performance.now();
      drawRef.current();
    } else if (timer.current === null) {
      timer.current = setTimeout(() => {
        timer.current = null;
        lastDraw.current = performance.now();
        drawRef.current();
      }, remaining);
    }
  }, [graphHz, graphKey, revision, urgent]);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
}
