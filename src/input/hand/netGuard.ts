/**
 * The tracker worker may only read the exact files MediaPipe needs (its wasm and the two models),
 * from the page's own origin.
 * MediaPipe 1.2.3 POSTs usage metrics to odml.pa.googleapis.com with plain `fetch` every 60 s;
 * the production CSP already blocks that, and this guard blocks it in code too (dev server,
 * browsers without the CSP). A refused metrics call makes MediaPipe stop its timer for good.
 */
export interface NetScope {
  fetch: typeof fetch;
  location: { origin: string };
  XMLHttpRequest?: { prototype: { open: (method: string, url: string | URL) => void } };
}

/** The path of `url` on `origin`, or null for another origin or a bad URL. */
function ownPath(url: string, origin: string): string | null {
  try {
    const parsed = new URL(url, origin);
    return parsed.origin === origin ? parsed.pathname : null;
  } catch {
    return null;
  }
}

/**
 * True for a URL the worker may load: a blob:/data: URL (in memory), or exactly one of `files`
 * on the page's origin (its query is ignored: those paths are static files, not routes).
 */
export function allowedUrl(url: string, origin: string, files: readonly string[]): boolean {
  if (url.startsWith('blob:') || url.startsWith('data:')) return true;
  const path = ownPath(url, origin);
  return path !== null && files.some((f) => ownPath(f, origin) === path);
}

/** Only reads: the worker never writes anywhere, even to its own origin. */
export function allowedMethod(method: string | undefined): boolean {
  const m = (method ?? 'GET').toUpperCase();
  return m === 'GET' || m === 'HEAD';
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

/** Replaces the scope's network calls by ones that read only `files`. Idempotent. */
export function guardNetwork(scope: NetScope, files: readonly string[]): void {
  const marked = scope as NetScope & { __simlabNetGuard?: true };
  if (marked.__simlabNetGuard) return;
  marked.__simlabNetGuard = true;
  const origin = scope.location.origin;
  const realFetch = scope.fetch.bind(scope);
  scope.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = urlOf(input);
    const method = init?.method ?? (input instanceof Request ? input.method : undefined);
    if (!allowedUrl(url, origin, files) || !allowedMethod(method)) {
      return Promise.reject(
        new TypeError(`SimLab blocked a request to ${new URL(url, origin).host}`),
      );
    }
    return realFetch(input, init);
  };
  const xhr = scope.XMLHttpRequest?.prototype;
  if (xhr) {
    const realOpen = xhr.open;
    xhr.open = function (this: unknown, method: string, url: string | URL, ...rest: unknown[]) {
      const href = typeof url === 'string' ? url : url.href;
      if (!allowedUrl(href, origin, files) || !allowedMethod(method)) {
        throw new TypeError('SimLab blocked a request');
      }
      (realOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
    };
  }
}
