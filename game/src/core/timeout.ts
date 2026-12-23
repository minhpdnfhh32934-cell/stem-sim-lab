/**
 * `promise`'s value, or null if it has not settled within `ms` (2026-12-13, N11 loading: a world
 * entry waits for the renderer's first-frame preparations, never forever). A rejection passes
 * through; the timer is cleared either way.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
