import { describe, expect, it, vi } from 'vitest';
import { allowedUrl, guardNetwork, type NetScope } from './netGuard';

const ORIGIN = 'http://tauri.localhost';
const FILES = [
  '/assets/vision_wasm_module_internal-abc.wasm',
  '/mediapipe/hand_landmarker.task',
  '/mediapipe/pose_landmarker_lite.task',
];

describe('allowedUrl', () => {
  it('allows exactly the listed files on the own origin, and blob:/data:', () => {
    expect(allowedUrl('/mediapipe/hand_landmarker.task', ORIGIN, FILES)).toBe(true);
    expect(allowedUrl(`${ORIGIN}/mediapipe/pose_landmarker_lite.task`, ORIGIN, FILES)).toBe(true);
    expect(allowedUrl('/assets/vision_wasm_module_internal-abc.wasm?v=1', ORIGIN, FILES)).toBe(
      true,
    );
    expect(allowedUrl('blob:http://tauri.localhost/1234', ORIGIN, FILES)).toBe(true);
    expect(allowedUrl('data:application/octet-stream;base64,AA==', ORIGIN, FILES)).toBe(true);
  });

  it('refuses any other path on the own origin, even one that looks like an asset', () => {
    expect(allowedUrl('/api/collect.js?joints=1,2,3', ORIGIN, FILES)).toBe(false);
    expect(allowedUrl('/mediapipe/other.task', ORIGIN, FILES)).toBe(false);
    expect(allowedUrl(`${ORIGIN}/`, ORIGIN, FILES)).toBe(false);
  });

  it('refuses the metrics host and any other host', () => {
    expect(allowedUrl('https://odml.pa.googleapis.com/v1/log', ORIGIN, FILES)).toBe(false);
    expect(
      allowedUrl(
        'https://storage.googleapis.com/mediapipe-models/hand_landmarker.task',
        ORIGIN,
        FILES,
      ),
    ).toBe(false);
    expect(
      allowedUrl('http://tauri.localhost.evil.test/mediapipe/hand_landmarker.task', ORIGIN, FILES),
    ).toBe(false);
    expect(
      allowedUrl('https://tauri.localhost/mediapipe/hand_landmarker.task', ORIGIN, FILES),
    ).toBe(false);
  });
});

function scopeWith(fetchImpl: typeof fetch): NetScope {
  return { fetch: fetchImpl, location: { origin: ORIGIN } };
}

describe('guardNetwork', () => {
  it('rejects the MediaPipe metrics POST without calling the real fetch', async () => {
    const real = vi.fn(() => Promise.resolve(new Response('ok')));
    const scope = scopeWith(real);
    guardNetwork(scope, FILES);
    await expect(
      scope.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' }),
    ).rejects.toThrow(TypeError);
    await expect(scope.fetch(new URL('https://example.com/a'))).rejects.toThrow('example.com');
    expect(real).not.toHaveBeenCalled();
  });

  it('refuses any write, even to a listed file', async () => {
    const real = vi.fn(() => Promise.resolve(new Response('ok')));
    const scope = scopeWith(real);
    guardNetwork(scope, FILES);
    await expect(
      scope.fetch('/mediapipe/hand_landmarker.task', { method: 'POST', body: 'x' }),
    ).rejects.toThrow(TypeError);
    await expect(
      scope.fetch(
        new Request(`${ORIGIN}/mediapipe/hand_landmarker.task`, { method: 'PUT', body: 'x' }),
      ),
    ).rejects.toThrow(TypeError);
    expect(real).not.toHaveBeenCalled();
  });

  it('passes the listed files through to the real fetch', async () => {
    const real = vi.fn(() => Promise.resolve(new Response('ok')));
    const scope = scopeWith(real);
    guardNetwork(scope, FILES);
    const res = await scope.fetch('/mediapipe/pose_landmarker_lite.task');
    expect(await res.text()).toBe('ok');
    expect(real).toHaveBeenCalledTimes(1);
  });

  it('wraps once and guards XMLHttpRequest the same way', () => {
    const open = vi.fn();
    const scope: NetScope = {
      ...scopeWith(vi.fn()),
      XMLHttpRequest: { prototype: { open } },
    };
    guardNetwork(scope, FILES);
    const wrapped = scope.fetch;
    guardNetwork(scope, FILES);
    expect(scope.fetch).toBe(wrapped);
    const proto = scope.XMLHttpRequest?.prototype;
    expect(() => proto?.open('POST', 'https://odml.pa.googleapis.com/v1/log')).toThrow(TypeError);
    expect(() => proto?.open('POST', '/mediapipe/hand_landmarker.task')).toThrow(TypeError);
    expect(() => proto?.open('GET', '/api/x.js')).toThrow(TypeError);
    proto?.open('GET', '/mediapipe/hand_landmarker.task');
    expect(open).toHaveBeenCalledTimes(1);
  });
});
