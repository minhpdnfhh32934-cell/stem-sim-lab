import { afterEach, expect, it, vi } from 'vitest';
import { PaintedTexture } from './paintedTexture';

afterEach(() => vi.unstubAllGlobals());

it('is painted only when the card asks for it, and holds no canvas once the card has it', () => {
  vi.stubGlobal('document', { createElement: () => ({ width: 300, height: 150 }) });
  const paint = vi.fn();
  const texture = new PaintedTexture(750, 500, paint);
  const canvas = texture.source.data;
  expect(paint).not.toHaveBeenCalled();
  expect(canvas.width * canvas.height).toBe(0);

  // Ahead of its upload, then the upload itself (three reads `image`, then calls `onUpdate`).
  texture.prepare();
  expect(texture.image).toBe(canvas);
  expect([canvas.width, canvas.height]).toEqual([750, 500]);
  expect(paint).toHaveBeenCalledTimes(1);
  texture.onUpdate?.(texture);
  expect(canvas.width * canvas.height).toBe(0);
  texture.prepare();
  expect(paint).toHaveBeenCalledTimes(1);

  // Other words, or a lost context: asked for again, painted again.
  texture.needsUpdate = true;
  texture.prepare();
  expect(paint).toHaveBeenCalledTimes(2);
  expect(texture.image.width).toBe(750);

  // Its words change once more before the upload (the language switched): those are drawn.
  texture.needsUpdate = true;
  expect(texture.image.width).toBe(750);
  expect(paint).toHaveBeenCalledTimes(3);
});
