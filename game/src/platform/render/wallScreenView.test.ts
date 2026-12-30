import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootTestGame } from '../../game/testing';
import { WallScreenView } from './wallScreenView';

// Phase N11 (2026-12-14): WallScreenView binds its live canvas to the wall screen in the player's
// current room (never sticking to the first wall screen found in the world) and rebinds immediately
// on room switches; WallScreenSystem keeps per-room choices separate.

function stubCanvas2d(width: (text: string) => number = () => 0) {
  const texts: string[] = [];
  const context = new Proxy(
    {
      fillText: (s: string) => {
        texts.push(s);
      },
      measureText: (s: string) => ({ width: width(s) }),
    },
    {
      get: (target, key) =>
        (target as Record<string | symbol, unknown>)[key] ?? (() => ({ width: 0 })),
    },
  );
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  });
  return { texts };
}

describe('WallScreenView per-room binding (Phase N11)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('binds to the player’s current room’s screen, hides in rooms without one, and rebinds on room switches', async () => {
    const { texts } = stubCanvas2d();
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');

    const kScreen = game.world.entity('phys-kinematics/wall-screen')!;
    const eScreen = game.world.entity('phys-electricity/wall-screen')!;
    expect(kScreen).toBeDefined();
    expect(eScreen).toBeDefined();

    const parent = new THREE.Group();
    const view = new WallScreenView(parent, game);
    const holder = parent.getObjectByName('wall-screen') as THREE.Group;

    // 1. In gallery (physics-lab): has no wall screen -> unbound and hidden.
    game.state.player.roomId = 'physics-lab';
    view.update(0.016);
    expect(view.boundEntityId).toBeNull();
    expect(view.visible).toBe(false);

    // 2. Enter Electricity (NOT the first screen in world.allEntities(), since Kinematics spawns first):
    //    must immediately bind to phys-electricity/wall-screen, not phys-kinematics/wall-screen.
    texts.length = 0;
    game.state.player.roomId = 'phys-electricity';
    view.update(0.016);
    expect(view.boundEntityId).toBe(eScreen.id);
    expect(view.visible).toBe(true);
    expect(holder.position.x).toBeCloseTo(eScreen.pose.position[0], 4);
    expect(holder.position.z).toBeCloseTo(eScreen.pose.position[2], 4);
    expect(texts.some((t) => /Electricity/i.test(t))).toBe(true);

    // Choose an Electricity experiment: drawn on Electricity's screen.
    texts.length = 0;
    game.wallScreen.choose('ohms-law', 'phys-electricity');
    view.update(0.016);
    expect(texts.some((t) => /Ohm/i.test(t))).toBe(true);

    // 3. Switch to Kinematics: immediately rebinds to phys-kinematics/wall-screen, and Electricity's
    //    chosen ohms-law does NOT leak onto Kinematics' screen.
    texts.length = 0;
    game.state.player.roomId = 'phys-kinematics';
    view.update(0.016);
    expect(view.boundEntityId).toBe(kScreen.id);
    expect(view.visible).toBe(true);
    expect(holder.position.x).toBeCloseTo(kScreen.pose.position[0], 4);
    expect(holder.position.z).toBeCloseTo(kScreen.pose.position[2], 4);
    expect(texts.some((t) => /Ohm/i.test(t))).toBe(false);
    expect(texts.some((t) => /Kinematics/i.test(t))).toBe(true);

    // Choose a Kinematics experiment, then switch to field booth (no screen -> hidden), then back to Electricity.
    texts.length = 0;
    game.wallScreen.choose('free-fall', 'phys-kinematics');
    view.update(0.016);
    expect(texts.some((t) => /Free fall/i.test(t))).toBe(true);

    game.state.player.roomId = 'phys-field-booth';
    view.update(0.016);
    expect(view.boundEntityId).toBeNull();
    expect(view.visible).toBe(false);

    // Back to Electricity: its cached canvas is already current, so the room switch only swaps maps.
    texts.length = 0;
    game.state.player.roomId = 'phys-electricity';
    view.update(0.016);
    expect(view.boundEntityId).toBe(eScreen.id);
    expect(view.visible).toBe(true);
    expect(texts).toHaveLength(0);

    view.dispose();
    game.dispose();
  });

  it('repaints once for room content and language changes, then reuses the painted state', async () => {
    const { texts } = stubCanvas2d();
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const view = new WallScreenView(new THREE.Group(), game);

    game.state.player.roomId = 'phys-electricity';
    view.update(0.016);
    expect(texts.length).toBeGreaterThan(0);
    const initialCount = texts.length;
    view.update(0.016);
    expect(texts).toHaveLength(initialCount);

    game.wallScreen.choose('ohms-law', 'phys-electricity');
    view.update(0.016);
    const contentCount = texts.length;
    expect(contentCount).toBeGreaterThan(initialCount);
    view.update(0.016);
    expect(texts).toHaveLength(contentCount);

    game.setLanguage('vi');
    view.update(0.016);
    const languageCount = texts.length;
    expect(languageCount).toBeGreaterThan(contentCount);
    view.update(0.016);
    expect(texts).toHaveLength(languageCount);

    view.dispose();
    game.dispose();
  });

  it('writes the steps of a guide whole, line under line, from the step to do now', async () => {
    const { texts } = stubCanvas2d((s) => s.length * 10);
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const view = new WallScreenView(new THREE.Group(), game);
    game.state.player.roomId = 'phys-electricity';
    game.wallScreen.choose('ohms-law', 'phys-electricity');
    const guide = game.wallScreen.guideOf('physics-lab', 'ohms-law')!;
    const long = guide.steps.find((s) => s.instruction.length > 60)!;
    texts.length = 0;
    view.update(0.016);
    expect(texts).not.toContain(long.instruction);
    expect(texts.join(' ')).toContain(guide.steps[0]!.instruction);
    view.dispose();
    game.dispose();
  });

  it('disposes each screen texture', async () => {
    stubCanvas2d();
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const dispose = vi.spyOn(THREE.CanvasTexture.prototype, 'dispose');
    const view = new WallScreenView(new THREE.Group(), game);
    game.state.player.roomId = 'phys-electricity';
    view.update(0.016);
    game.state.player.roomId = 'phys-kinematics';
    view.update(0.016);

    view.dispose();
    expect(dispose).toHaveBeenCalledTimes(2);
    dispose.mockRestore();
    game.dispose();
  });

  // N11 wing entry (2026-12-14): painted on entering, a screen's 1248×688 canvas and its upload
  // took 57–77 ms of the first frame in its room; painted ahead, entering only shows it.
  it('paints each resident screen ahead, one a call, and shows it on entering without painting', async () => {
    const { texts } = stubCanvas2d();
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const view = new WallScreenView(new THREE.Group(), game);
    game.state.player.roomId = 'physics-lab'; // the gallery: no screen of its own
    view.update(0.016);
    const screens = [...game.world.allEntities()].filter((e) =>
      e.item.tags.includes('wall-screen'),
    );
    expect(screens.length).toBeGreaterThan(1);
    const painted: THREE.Texture[] = [];
    for (let texture = view.paintAhead(); texture; texture = view.paintAhead()) {
      expect(texture).toBeInstanceOf(THREE.CanvasTexture);
      painted.push(texture);
    }
    expect(painted).toHaveLength(screens.length);
    expect(new Set(painted).size).toBe(screens.length);
    texts.length = 0;
    game.state.player.roomId = 'phys-electricity';
    view.update(0.016);
    expect(view.boundEntityId).toBe('phys-electricity/wall-screen');
    expect(texts).toEqual([]); // as painted ahead
    // What it shows changed since: painted again on the spot.
    game.wallScreen.choose('ohms-law', 'phys-electricity');
    view.update(0.016);
    expect(texts.some((t) => /Ohm/i.test(t))).toBe(true);
    view.dispose();
    game.dispose();
  });
});
