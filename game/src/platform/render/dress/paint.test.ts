import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Palette } from '../palette';
import { box, drum } from '../props/parts';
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
    const colors = part!.geometry.getAttribute('color');
    expect(colors.count).toBe(part!.geometry.getAttribute('position').count);
    const at = (i: number) => new THREE.Color().fromBufferAttribute(colors, i).getHexString();
    expect(at(0)).toBe('d94848');
    expect(at(count)).toBe('8c98a4');
    expect(new Palette().finish('paint').vertexColors).toBe(true);
  });
});
