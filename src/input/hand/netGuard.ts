/**
 * The tracker worker may only fetch SimLab's own files (the MediaPipe wasm and models it serves).
 * MediaPipe 1.2.3 POSTs usage metrics to odml.pa.googleapis.com with plain `fetch` every 60 s;
 * the production CSP already blocks that, and this guard blocks it in code too (dev server,
 * browsers without the CSP). A refused metrics call makes MediaPipe stop its timer for good.
 */
export interface NetScope {
  fetch: typeof fetch;
  location: { origin: string };
  XMLHttpRequest?: { prototype: { open: (method: string, url: string | URL) => void } };
}

/** The files MediaPipe reads: its loader script, its wasm, the two models. */
const ASSET = /\.(?:m?js|wasm|task|tflite|data|binarypb)$/;

/**
 * True for a URL the worker may load: a blob:/data: URL, or one of MediaPipe's own files on the
 * page's origin (by extension; never a route that could take data).
 */
export function allowedUrl(url: string, origin: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url, origin);
  } catch {
    return false;
  }
  if (parsed.protocol === 'blob:' || parsed.protocol === 'data:') return true;
  return parsed.origin === origin && ASSET.test(parsed.pathname);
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

/** Replaces the scope's network calls by ones that refuse every other host. Idempotent. */
export function guardNetwork(scope: NetScope): void {
  const marked = scope as NetScope & { __simlabNetGuard?: true };
  if (marked.__simlabNetGuard) return;
  marked.__simlabNetGuard = true;
  const origin = scope.location.origin;
  const realFetch = scope.fetch.bind(scope);
  scope.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = urlOf(input);
    const method = init?.method ?? (input instanceof Request ? input.method : undefined);
    if (!allowedUrl(url, origin) || !allowedMethod(method)) {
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
      if (!allowedUrl(href, origin) || !allowedMethod(method)) {
        throw new TypeError('SimLab blocked a request');
      }
      (realOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
    };
  }
}
