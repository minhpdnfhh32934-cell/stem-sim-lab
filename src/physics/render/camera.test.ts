import { describe, expect, it } from 'vitest';
import { Camera } from './camera';

describe('2D camera fit insets', () => {
  it('ignores a right inset that leaves less than half of a 300 px stage', () => {
    const camera = new Camera();
    camera.resize(300, 300);

    camera.fit({ xMin: 0, xMax: 10, yMin: 0, yMax: 10 }, 48, 250);

    expect(camera.scale).toBe(20.4);
    expect(camera.cx).toBe(5);
    expect(camera.scale).toBeGreaterThan(1e-6);
  });

  it.each([
    [844, 390],
    [748, 360],
    [390, 844],
  ])('keeps the landing bounds above a 45%% bottom sheet at %i × %i', (width, height) => {
    const camera = new Camera();
    camera.resize(width, height);
    const insetBottom = Math.floor(height * 0.45);

    camera.fit({ xMin: 0, xMax: 10, yMin: 0, yMax: 10 }, 48, 0, insetBottom);

    const landing = camera.toScreen(10, 0);
    expect(landing.sx).toBeLessThanOrEqual(width - 48);
    expect(landing.sy).toBeLessThanOrEqual(height - insetBottom - 48);
    expect(landing.sy).toBeGreaterThanOrEqual(48);
  });

  it('keeps the picture out from under the tool column and the title', () => {
    const camera = new Camera();
    camera.resize(800, 460);
    camera.fit({ xMin: 0, xMax: 100, yMin: 0, yMax: 10 }, 48, 0, 0, 20, 24);
    expect(camera.toScreen(0, 0).sx).toBeCloseTo(68);
    expect(camera.toScreen(100, 0).sx).toBeCloseTo(752);
    camera.fit({ xMin: 0, xMax: 10, yMin: 0, yMax: 100 }, 48, 0, 0, 20, 24);
    expect(camera.toScreen(0, 100).sy).toBeCloseTo(72);
    expect(camera.toScreen(0, 0).sy).toBeCloseTo(412);
  });
});
