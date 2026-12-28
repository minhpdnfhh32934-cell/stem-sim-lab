import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootTestGame } from '../../game/testing';
import { PeriodicBoard } from './periodicBoard';

// The hub's periodic table display draws its print a few tiles each idle period. Its GPU objects
// (the print's program, buffers and texture) must come with the scene, not when the print is done
// (~15-25 s after a hub load on SwiftShader: e2e draw-calls "simlab-hub/spawn" still changing).

describe('the periodic table display', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows its print’s texture at once, blank, and fills that same texture when printed', async () => {
    // A 2D context that accepts every call, and idle periods run when the test says.
    const context = new Proxy(
      {},
      {
        get: (target, key) =>
          (target as Record<string | symbol, unknown>)[key] ?? (() => ({ width: 0 })),
      },
    );
    vi.stubGlobal('document', {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
    });
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    await game.scenes.load('simlab-hub');
    const idle: (() => void)[] = []; // after the boot: Rapier loads with the real globals
    vi.stubGlobal('window', { setTimeout: (run: () => void) => idle.push(run) });
    const uploads: THREE.Texture[] = [];
    const parent = new THREE.Group();
    const board = new PeriodicBoard(parent, game, (texture) => uploads.push(texture));
    // Mapped from the start: a first map changes its program, linked then in a frame (2026-12-29).
    const blank = parent.getObjectByName('periodic-board-print') as THREE.Mesh;
    const first = blank.material as THREE.MeshStandardMaterial;
    expect([first.map !== null, first.emissiveMap !== null, blank.visible]).toEqual([
      true,
      true,
      false,
    ]);
    board.update(2); // found (it looks once a second), its print started
    const print = parent.getObjectByName('periodic-board-print') as THREE.Mesh;
    const material = print.material as THREE.MeshStandardMaterial;
    const texture = material.map;
    expect(texture).toBeInstanceOf(THREE.CanvasTexture);
    expect(material.emissiveMap).toBe(texture);

    idle.shift()?.(); // its own idle period: uploaded blank, shown
    expect(uploads).toEqual([texture]);
    expect(print.visible).toBe(true);
    const version = texture?.version ?? 0;

    for (let i = 0; i < 200 && idle.length > 0; i++) idle.shift()?.(); // printed, then uploaded
    expect(uploads).toEqual([texture, texture]); // the same texture filled again
    expect(material.map).toBe(texture);
    expect(texture?.version).toBe(version + 1);
    board.dispose();
    game.dispose();
  });
});
