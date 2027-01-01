import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootTestGame } from '../../game/testing';
import type { Board } from '../../gameplay/circuit/CircuitSystem';
import { CircuitView, meterText } from './circuitView';
import { Palette } from './palette';
import { PropCache } from './props';

// The cabinet's meters as their displays show a reading: the ammeter (0–3 A) to 1 mA, the
// voltmeter (0–20 V) to 0.01 V, − when led the wrong way round, OL past the range.

const ammeter = { amps: 3 };
const voltmeter = { volts: 20 };
const r = (volts: number, amps: number) => ({ volts, amps, watts: volts * amps });

describe('meterText', () => {
  it('reads an ammeter to 1 mA, reversed −, OL past 3 A', () => {
    expect(meterText('ammeter', r(0, 0.0995), ammeter)).toBe('0.100 A');
    expect(meterText('ammeter', r(0, -0.0985), ammeter)).toBe('-0.099 A');
    expect(meterText('ammeter', r(0, 3.2), ammeter)).toBe('OL');
    expect(meterText('ammeter', r(0, -0.0002), ammeter)).toBe('0.000 A');
  });

  it('reads a voltmeter to 0.01 V, reversed −, OL past 20 V', () => {
    expect(meterText('voltmeter', r(6, 0), voltmeter)).toBe('6.00 V');
    expect(meterText('voltmeter', r(-6, 0), voltmeter)).toBe('-6.00 V');
    expect(meterText('voltmeter', r(24, 0), voltmeter)).toBe('OL');
  });
});

describe('a board’s view', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('frees its instanced sockets with the board: nothing of it is left per visit', async () => {
    // A 2D context that accepts every call: the displays' canvases, without a DOM.
    const context = new Proxy({}, { get: () => () => ({ width: 0 }) });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const view = new CircuitView(new THREE.Group(), game, new Palette(), new PropCache());
    view.update();
    const holder = (view as unknown as { holder: THREE.Group }).holder;
    const instanced: THREE.InstancedMesh[] = [];
    holder.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) instanced.push(o as THREE.InstancedMesh);
    });
    expect(instanced.length).toBeGreaterThan(0); // the sockets
    let freed = 0;
    for (const mesh of instanced) mesh.addEventListener('dispose', () => freed++);

    await game.scenes.load('simlab-hub'); // the board gone: its view dropped
    view.update();
    expect(holder.children).toEqual([]);
    expect(freed).toBe(instanced.length); // three frees an instanced mesh's matrices on dispose
    view.dispose();
    game.dispose();
  });

  /** The physics lab's board and its view, drawing to a 2D context that counts its writes. */
  async function trainer() {
    const drawn = { text: 0 };
    const context = new Proxy(
      {},
      {
        get: (_, key) => () => {
          if (key === 'fillText') drawn.text++;
          return { width: 0 };
        },
      },
    );
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const [board] = [...game.circuits.all()];
    if (!board) throw new Error('no board in the physics lab');
    const view = new CircuitView(new THREE.Group(), game, new Palette(), new PropCache());
    const parts = view as unknown as {
      ring: THREE.Mesh;
      views: Map<string, { group: THREE.Group }>;
    };
    return { game, board, view, drawn, parts };
  }

  it('keeps the aim ring on the board aimed at when another board comes after it', async () => {
    const { game, board, view, parts } = await trainer();
    // A second board, not aimed at, met after the one aimed at.
    const other: Board = { ...board, entity: { ...board.entity, id: 'second-board' }, aim: null };
    vi.spyOn(game.circuits, 'all').mockImplementation(() => [board, other].values());
    board.aim = { kind: 'node', node: 0 };
    view.update();
    expect(parts.ring.visible).toBe(true);
    expect(parts.ring.parent).toBe(parts.views.get(board.entity.id)?.group);
    board.aim = null; // aimed nowhere: the ring goes
    view.update();
    expect(parts.ring.visible).toBe(false);
    view.dispose();
    game.dispose();
  });

  it('leaves a board in a room not drawn alone, and draws a steady display once', async () => {
    const { game, board, view, drawn, parts } = await trainer();
    view.update(0.016, 720, 60, () => false); // its room asleep
    expect(parts.views.get(board.entity.id)?.group.visible).toBe(false);
    expect(drawn.text).toBe(0); // no display written
    view.update(0.016, 720, 60, () => true); // its room drawn again
    expect(parts.views.get(board.entity.id)?.group.visible).toBe(true);
    const once = drawn.text;
    expect(once).toBeGreaterThan(0); // the supply's display at least
    view.update(0.016); // nothing changed: nothing written again
    expect(drawn.text).toBe(once);
    game.setLanguage(game.language === 'vi' ? 'en' : 'vi');
    view.update(0.016); // the same numbers with the other decimal mark
    expect(drawn.text).toBeGreaterThan(once);
    view.dispose();
    game.dispose();
  });
});
