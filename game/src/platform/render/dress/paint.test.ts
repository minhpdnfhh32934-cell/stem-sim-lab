import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { detailed } from '../detail';
import { Palette } from '../palette';
import { box, drum } from '../props/parts';
import { surfaceOf } from '../surfaces';
import { Pieces } from './frame';
import { painted } from './paint';

describe('painted pieces', () => {
  it('merge into one part, each keeping its colour in linear light', () => {
    const pieces = new Pieces();
    const red = painted(box(1, 1, 1), '#d94848');
    const count = red.getAttribute('position').count;
    pieces.add('paint', red, painted(drum(0.1, 0.1, 0, 1), '#8c98a4'));
    const [part, ...rest] = pieces.parts();
    expect(rest).toEqual([]);
    const seen = (geometry: THREE.BufferGeometry, i: number) =>
      new THREE.Color().fromBufferAttribute(geometry.getAttribute('color'), i).getHexString();
    const { geometry } = part!;
    const last = (g: THREE.BufferGeometry) => g.getAttribute('position').count - 1;
    expect(geometry.getAttribute('color').count).toBe(last(geometry) + 1);
    expect([seen(geometry, 0), seen(geometry, count)]).toEqual(['d94848', '8c98a4']);
    // High's bevelled, rounder pieces keep their colours, and its surface is the hull panels'.
    const high = detailed(geometry)!;
    expect(last(high)).toBeGreaterThan(last(geometry));
    expect([seen(high, 0), seen(high, last(high))]).toEqual(['d94848', '8c98a4']);
    const palette = new Palette();
    expect(palette.finish('paint').vertexColors).toBe(true);
    expect(surfaceOf(palette.finish('paint'))).toBe(surfaceOf(palette.finish('hull')));
  });
});
