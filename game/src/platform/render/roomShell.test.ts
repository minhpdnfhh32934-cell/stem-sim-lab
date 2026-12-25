import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import rooms from '../../content/rooms.json';
import { RoomDefinitionSchema } from '../../world/definitions';
import { floorLook, layImage } from './roomShell';

describe('floors', () => {
  it('are laid as the room says, but for the closed Chemistry and Biology rooms', () => {
    for (const json of rooms) {
      const room = RoomDefinitionSchema.parse(json);
      const closed = room.style === 'orbital-module' || room.style === 'greenhouse';
      expect(floorLook(room), room.id).toBe(closed ? 'panels' : room.floor);
    }
  });

  it('repeat their picture by the metre, whatever the slab', () => {
    const slab = new THREE.PlaneGeometry(12, 6);
    layImage(slab, { texture: new THREE.Texture(), span: 2.4 }, 12, 6);
    const uv = slab.getAttribute('uv');
    const us = [...Array(uv.count).keys()].map((i) => uv.getX(i));
    const vs = [...Array(uv.count).keys()].map((i) => uv.getY(i));
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(5);
    expect(Math.max(...vs) - Math.min(...vs)).toBeCloseTo(2.5);
  });
});
