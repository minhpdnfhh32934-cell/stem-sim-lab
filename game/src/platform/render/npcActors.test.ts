import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { bundledContent } from '../../content';
import type { Game } from '../../game/Game';
import { NpcDefinitionSchema } from '../../gameplay/npc/npc';
import type { NpcView } from '../../gameplay/npc/NpcSystem';
import { Actor } from './body/actor';
import type { ContactShadows } from './contactShadows';
import { NpcActors } from './npcActors';

// The world's people (2026-11-13): built during a load for its scene and the scenes next door,
// hidden while their scene is not resident and kept — a door never builds one in its frame.

const teacher = NpcDefinitionSchema.parse((bundledContent.npcs as unknown[])[0]);

function people(drawnAt?: (x: number, z: number) => boolean) {
  const view = {
    npc: teacher,
    sceneId: 'simlab-hub',
    x: 1,
    z: 2,
    heading: 0,
    speed: 0,
    sit: 0,
    gesture: 'idle',
    stride: 0,
    card: false,
    paper: 'none',
    pen: 'none',
    reaching: false,
    point: null,
    looking: false,
    lookX: 0,
    lookZ: 0,
    progress: null,
  } as unknown as NpcView;
  const resident = new Set<string>();
  const game = {
    npcs: { views: [view] },
    graphicsQuality: 'medium',
    scenes: { offsetOf: (id: string) => (resident.has(id) ? [0, 0, 0] : null) },
  } as unknown as Game;
  const shadows = new Set<string>();
  /** Each floor disc's radius as last placed (0: none drawn). */
  const discs = new Map<string, number>();
  const contact = {
    place: (id: string, _x: number, _y: number, _z: number, radius: number) => {
      shadows.add(id);
      discs.set(id, radius);
    },
    remove: (id: string) => shadows.delete(id),
  } as unknown as ContactShadows;
  const parent = new THREE.Group();
  const actors = new NpcActors(parent, game, contact, undefined, drawnAt);
  const drawn = () => parent.getObjectByName(`npc-${teacher.id}`) ?? null;
  return { actors, resident, shadows, discs, drawn };
}

describe('the world people drawn', () => {
  it('builds the people of the scenes asked, hidden; none of the others', () => {
    const { actors, drawn } = people();
    actors.prepare(new Set(['physics-lab']));
    expect(drawn()).toBeNull();
    actors.prepare(new Set(['physics-lab', 'simlab-hub']));
    expect(drawn()?.visible).toBe(false);
    actors.dispose();
  });

  it('shows the one built ahead when their scene comes; hides and keeps it when it goes', () => {
    const { actors, resident, shadows, drawn } = people();
    actors.prepare(new Set(['simlab-hub']));
    const built = drawn();
    resident.add('simlab-hub');
    actors.update(1 / 60);
    expect(drawn()).toBe(built);
    expect(built?.visible).toBe(true);
    expect(shadows.has(`npc-${teacher.id}`)).toBe(true);
    let freed = 0;
    built?.traverse((o) =>
      (o as Partial<THREE.Mesh>).geometry?.addEventListener('dispose', () => freed++),
    );
    resident.delete('simlab-hub');
    actors.update(1 / 60);
    expect(drawn()).toBe(built);
    expect(built?.visible).toBe(false);
    expect(shadows.size).toBe(0);
    expect(freed).toBeGreaterThan(3); // its buffers, uploaded again when it is next drawn
    resident.add('simlab-hub');
    actors.update(1 / 60);
    expect(drawn()).toBe(built); // the same body: never built again
    actors.dispose();
    expect(drawn()).toBeNull();
  });

  it('does not draw a person in a room not drawn now; keeps their buffers', () => {
    let roomDrawn = true;
    const asked: [number, number][] = [];
    const { actors, resident, discs, drawn } = people((x, z) => {
      asked.push([x, z]);
      return roomDrawn;
    });
    const posed = vi.spyOn(Actor.prototype, 'update');
    resident.add('simlab-hub');
    actors.update(1 / 60);
    const body = drawn();
    expect(body?.visible).toBe(true);
    expect(posed).toHaveBeenCalledTimes(1);
    expect(asked.at(-1)).toEqual([1, 2]); // where they stand, in the session frame
    const key = `npc-${teacher.id}`;
    expect(discs.get(key)).toBeGreaterThan(0);
    let freed = 0;
    body?.traverse((o) =>
      (o as Partial<THREE.Mesh>).geometry?.addEventListener('dispose', () => freed++),
    );
    // Their room asleep or behind a shut door: hidden, no disc, nothing freed (still posed).
    roomDrawn = false;
    for (let i = 0; i < 30; i++) actors.update(1 / 60);
    expect(body?.visible).toBe(false);
    expect(posed).toHaveBeenCalledTimes(31);
    expect(discs.get(key)).toBe(0);
    expect(freed).toBe(0);
    // Drawn again: posed and shown in that same frame.
    roomDrawn = true;
    actors.update(1 / 60);
    expect(body?.visible).toBe(true);
    expect(posed).toHaveBeenCalledTimes(32);
    expect(discs.get(key)).toBeGreaterThan(0);
    // Unseen, then their scene released: its buffers are freed all the same (resources.spec).
    roomDrawn = false;
    actors.update(1 / 60);
    resident.delete('simlab-hub');
    actors.update(1 / 60);
    expect(freed).toBeGreaterThan(3);
    posed.mockRestore();
    actors.dispose();
  });

  it('keeps posing a person out of sight: shown where and as they are, no catching up', () => {
    let roomDrawn = true;
    const { actors, resident, drawn } = people(() => roomDrawn);
    const view = (actors as unknown as { game: Game }).game.npcs.views[0] as {
      x: number;
      z: number;
    };
    resident.add('simlab-hub');
    actors.update(1 / 60);
    const body = drawn();
    // Out of sight, they walk on (the NpcSystem moves them): their body follows, undrawn.
    roomDrawn = false;
    for (let i = 1; i <= 20; i++) {
      view.x = 1 + 0.05 * i;
      actors.update(1 / 60);
      expect(body?.position.x).toBeCloseTo(view.x, 6);
      expect(body?.visible).toBe(false);
    }
    // The room drawn again (the player walks in): already there, the first frame it is drawn.
    roomDrawn = true;
    actors.update(1 / 60);
    expect(body?.visible).toBe(true);
    expect(body?.position.x).toBeCloseTo(2, 6);
    actors.dispose();
  });
});
