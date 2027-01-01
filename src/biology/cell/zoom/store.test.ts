import { beforeEach, describe, expect, it } from 'vitest';
import { CLOCK_SPEEDS } from '@/modules/clock';
import { CAMERA_MOVE_MS } from '@/ui/three/useThreeHost';
import { cellToDna } from '../../modules';
import { GLIDE_FROM, isGliding, zoomClock } from './clock';
import { GLIDE_MS, zoomIn, zoomOut } from './hooks';
import { restoreZoom, setZoomLevel, useCellZoom } from './store';

beforeEach(() => {
  useCellZoom.setState({ level: 0, gone: 0, moving: false, labels: null });
});

describe('cell → DNA zoom state', () => {
  it('a file restores one of the six levels and ignores anything else', () => {
    restoreZoom({ level: 3 });
    expect(useCellZoom.getState().level).toBe(3);
    for (const bad of [6, -1, 2.5, '2', null, undefined]) {
      restoreZoom({ level: bad });
      expect(useCellZoom.getState().level).toBe(3);
    }
  });

  it('saves the level in .stemsim files (bindStore)', () => {
    setZoomLevel(4);
    expect(cellToDna.state?.get()).toEqual({ level: 4 });
    cellToDna.state?.set({ level: 1 });
    expect(useCellZoom.getState().level).toBe(1);
  });

  it('zooming without a glide steps at once and stops at both ends', () => {
    zoomOut();
    expect(useCellZoom.getState().level).toBe(0);
    for (let i = 0; i < 8; i++) zoomIn(false);
    expect(useCellZoom.getState().level).toBe(5);
    zoomOut();
    expect(useCellZoom.getState().level).toBe(4);
  });

  it('a glide marks the moment as moving (not to scale) until the next level is set', () => {
    zoomIn(true);
    expect(useCellZoom.getState()).toMatchObject({ level: 0, moving: true });
    // No second step and no zoom out while gliding.
    zoomIn(true);
    zoomOut();
    expect(useCellZoom.getState()).toMatchObject({ level: 0, moving: true });
    setZoomLevel(1);
    expect(useCellZoom.getState()).toMatchObject({ level: 1, moving: false });
  });

  it('the glide lasts as long as the 3D camera move', () => {
    expect(GLIDE_MS).toBe(CAMERA_MOVE_MS);
  });

  it('the time bar goes down level by level, with room for the camera’s glide at every speed', () => {
    zoomClock.seek(2.5);
    expect(useCellZoom.getState()).toMatchObject({ level: 2, gone: 0.5 });
    expect(isGliding(useCellZoom.getState())).toBe(false);
    zoomClock.seek(2.9);
    expect(isGliding(useCellZoom.getState())).toBe(true);
    const { from, to } = zoomClock.get() ?? { from: 0, to: 0 };
    zoomClock.reset();
    zoomClock.play(true);
    let seconds = 0;
    while (zoomClock.advance(0.05)) seconds += 0.05;
    expect(useCellZoom.getState()).toMatchObject({ level: 5, gone: 0, moving: false });
    const glide = (1 - GLIDE_FROM) * (seconds / (to - from));
    expect((1000 * glide) / Math.max(...CLOCK_SPEEDS)).toBeGreaterThan(GLIDE_MS * 0.95);
  });

  it('“Phóng to” while it plays takes over from the bar', () => {
    zoomClock.play(true);
    zoomClock.advance(1);
    zoomIn(true);
    expect(useCellZoom.getState()).toMatchObject({ level: 0, gone: 0, moving: true });
    expect(zoomClock.advance(0.1)).toBe(false);
    setZoomLevel(1);
    expect(zoomClock.get()).toMatchObject({ at: 1, playing: false });
  });
});
