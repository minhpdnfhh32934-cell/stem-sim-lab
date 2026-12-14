import { describe, expect, it, vi } from 'vitest';
import { allowedUrl, guardNetwork, type NetScope } from './netGuard';

const ORIGIN = 'http://tauri.localhost';

describe('allowedUrl', () => {
  it('allows the own origin, relative paths, blob: and data:', () => {
    expect(allowedUrl('/mediapipe/hand_landmarker.task', ORIGIN)).toBe(true);
    expect(allowedUrl(`${ORIGIN}/assets/vision.wasm`, ORIGIN)).toBe(true);
    expect(allowedUrl('blob:http://tauri.localhost/1234', ORIGIN)).toBe(true);
    expect(allowedUrl('data:application/octet-stream;base64,AA==', ORIGIN)).toBe(true);
  });

  it("refuses a same-origin path that is not one of MediaPipe's files", () => {
    expect(allowedUrl('/api/log', ORIGIN)).toBe(false);
    expect(allowedUrl(`${ORIGIN}/`, ORIGIN)).toBe(false);
    expect(allowedUrl('/mediapipe/x.task', ORIGIN)).toBe(true);
    expect(allowedUrl('/node_modules/@mediapipe/tasks-vision/wasm/x.wasm?v=1', ORIGIN)).toBe(true);
  });

  it('refuses the metrics host and any other host', () => {
    expect(allowedUrl('https://odml.pa.googleapis.com/v1/log', ORIGIN)).toBe(false);
    expect(allowedUrl('https://storage.googleapis.com/mediapipe-models/x.task', ORIGIN)).toBe(
      false,
    );
    expect(allowedUrl('http://tauri.localhost.evil.test/x', ORIGIN)).toBe(false);
    expect(allowedUrl('https://tauri.localhost/x', ORIGIN)).toBe(false);
  });
});

function scopeWith(fetchImpl: typeof fetch): NetScope {
  return { fetch: fetchImpl, location: { origin: ORIGIN } };
}

describe('guardNetwork', () => {
  it('rejects the MediaPipe metrics POST without calling the real fetch', async () => {
    const real = vi.fn(() => Promise.resolve(new Response('ok')));
    const scope = scopeWith(real);
    guardNetwork(scope);
    await expect(
      scope.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' }),
    ).rejects.toThrow(TypeError);
    await expect(scope.fetch(new URL('https://example.com/a'))).rejects.toThrow('example.com');
    expect(real).not.toHaveBeenCalled();
  });

  it('refuses any write, even to an own file', async () => {
    const real = vi.fn(() => Promise.resolve(new Response('ok')));
    const scope = scopeWith(real);
    guardNetwork(scope);
    await expect(
      scope.fetch('/mediapipe/hand_landmarker.task', { method: 'POST', body: 'x' }),
    ).rejects.toThrow(TypeError);
    await expect(
      scope.fetch(new Request(`${ORIGIN}/assets/a.js`, { method: 'PUT', body: 'x' })),
    ).rejects.toThrow(TypeError);
    expect(real).not.toHaveBeenCalled();
  });

  it('passes own files through to the real fetch', async () => {
    const real = vi.fn(() => Promise.resolve(new Response('ok')));
    const scope = scopeWith(real);
    guardNetwork(scope);
    const res = await scope.fetch('/mediapipe/pose_landmarker_lite.task');
    expect(await res.text()).toBe('ok');
    expect(real).toHaveBeenCalledTimes(1);
  });

  it('wraps once and blocks XMLHttpRequest to other hosts', () => {
    const open = vi.fn();
    const scope: NetScope = {
      ...scopeWith(vi.fn()),
      XMLHttpRequest: { prototype: { open } },
    };
    guardNetwork(scope);
    const wrapped = scope.fetch;
    guardNetwork(scope);
    expect(scope.fetch).toBe(wrapped);
    const proto = scope.XMLHttpRequest?.prototype;
    expect(() => proto?.open('POST', 'https://odml.pa.googleapis.com/v1/log')).toThrow(TypeError);
    expect(() => proto?.open('POST', '/mediapipe/x.task')).toThrow(TypeError);
    proto?.open('GET', '/mediapipe/x.task');
    expect(open).toHaveBeenCalledTimes(1);
  });
});
