import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Game } from '../../../game/Game';
import type { ContactShadows } from '../contactShadows';
import { SKYLIGHT } from '../dress/hall';
import { EmergencyView } from './EmergencyView';

describe('the hole in the hub’s ceiling and the roof light', () => {
  it('gives the sky back when the hole closes, also once the hub is no longer drawn', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    const scene = new THREE.Scene();
    const pane = new THREE.Mesh(new THREE.CircleGeometry(1, 8));
    pane.geometry.name = SKYLIGHT;
    scene.add(pane);
    const view = new EmergencyView(scene, {} as Game, {} as ContactShadows, {
      ceilingOf: () => null,
      hide: () => undefined,
      copyOf: () => null,
      sky: () => new THREE.Color(),
      prepare: () => undefined,
    });
    const hole = view as unknown as { fittings(gone: boolean): void };

    hole.fittings(true);
    expect(pane.geometry.drawRange.count).toBe(0);
    pane.removeFromParent(); // the player walked away: the room's meshes go, its dressing is kept
    hole.fittings(false);
    expect(pane.geometry.drawRange.count).toBe(Infinity);
    view.dispose();
    vi.unstubAllGlobals();
  });
});
