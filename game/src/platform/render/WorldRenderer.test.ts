import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { Game } from '../../game/Game';
import labItems from '../../content/items.json';
import { bootTestGame } from '../../game/testing';
import { type ItemDefinition, ItemDefinitionSchema } from '../../gameplay/item';
import type { SceneDefinition } from '../../world/definitions';
import { LIGHT_SLOTS } from '../../world/lighting';
import {
  entryWarmBatch,
  presetPixelRatioCap,
  programReady,
  shadowKind,
  warmBatch,
  warmEnd,
  warmPace,
  WorldRenderer,
} from './WorldRenderer';
import { oldPhysicsHall } from '../../game/parkedPhysics';
import { SELF_LAYER } from './body/BodyModel';
import { ASLEEP_LAYER } from './roomSleep';
import { CityView } from './city/CityView';
import { PaintedTexture } from './paintedTexture';

// Characterization: the lights setLighting gives each world scene — since phase UX2 each room's own
// lights under its fixtures (world/lighting.ts) in a fixed pool, no sun — and the graphics
// presets. It reads private members on purpose and needs no WebGL (init() is never called). A
// change to any value here must be made deliberately.

type WorldScene = Extract<SceneDefinition, { kind: 'world' }>;

/** The private parts of WorldRenderer read here. */
interface Lights {
  setLighting(mode: WorldScene['lighting']): void;
  applyAmbient(): void;
  readonly sun: THREE.DirectionalLight;
  readonly fill: THREE.DirectionalLight;
  readonly hemisphere: THREE.HemisphereLight;
  readonly roomLights: { readonly slots: readonly THREE.SpotLight[] };
}

let game: Game;
const renderers: WorldRenderer[] = [];

beforeEach(async () => {
  ({ game } = await bootTestGame({ content: oldPhysicsHall() }));
});

afterEach(() => {
  for (const renderer of renderers.splice(0)) renderer.dispose();
  game.dispose();
});

/** A fresh renderer's lights. */
function lights(): Lights {
  const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
  renderers.push(renderer);
  return renderer as unknown as Lights;
}

const worldScenes = () =>
  game.content.scenes.all().filter((s): s is WorldScene => s.kind === 'world');

function scene(id: string): WorldScene {
  const found = worldScenes().find((s) => s.id === id);
  if (!found) throw new Error(`no world scene ${id}`);
  return found;
}

/** A world scene's load, as far as lights go: SceneManager sets its rooms, SceneLoaded lights it. */
function load(lit: Lights, world: WorldScene): void {
  game.world.setRooms(world.rooms.map((id) => game.content.rooms.get(id)));
  lit.setLighting(world.lighting);
}

/** The lit slots: where each stands, what it aims at, whether it casts. */
const lit = ({ roomLights }: Lights) =>
  roomLights.slots
    .filter((s) => s.intensity > 0)
    .map((s) => ({
      at: s.position.toArray().map((v) => +v.toFixed(3)),
      to: s.target.position.toArray().map((v) => +v.toFixed(3)),
      casts: s.castShadow,
    }));

describe('WorldRenderer lighting (characterization)', () => {
  it('physics-lab (enhanced): no sun; a key with shadows and a fill under each room’s fixtures', () => {
    expect(game.graphicsQuality).toBe('medium');
    const view = lights();
    load(view, scene('physics-lab'));
    expect(view.sun.visible).toBe(false);
    expect(view.fill.visible).toBe(false);
    // Keys first (the hall, the tall-rig corner), then the fills; each 2 cm under its fixture,
    // shining straight down to the floor. Phase N1: the wing one hall (27.75 × 24 × 6 m), its key
    // at its middle, a fill in each quarter and one over the teacher's bench; the corner lit by
    // its key alone (the budget), the dark optics booth by its one fill.
    expect(lit(view)).toEqual([
      { at: [9, 5.92, 0], to: [9, 0, 0], casts: true }, // the hall's key
      { at: [27, 4.92, -5], to: [27, 0, -5], casts: true }, // the corner's key
      { at: [1, 5.92, -7], to: [1, 0, -7], casts: false },
      { at: [17, 5.92, -7], to: [17, 0, -7], casts: false },
      { at: [1, 5.92, 7], to: [1, 0, 7], casts: false },
      { at: [17, 5.92, 7], to: [17, 0, 7], casts: false },
      { at: [-2.333, 5.92, 9], to: [-2.333, 0, 9], casts: false }, // the teacher's bench
      // The optics booth's, over its benches' middle since Phú 2026-12-11 (z 5.6 before: its cone,
      // kept inside the walls, reached only the front row).
      { at: [27, 4.92, 7.6], to: [27, 0, 7.6], casts: false },
    ]);
    expect(view.roomLights.slots).toHaveLength(LIGHT_SLOTS.key + LIGHT_SLOTS.other);
    // Lighting polish: the labs' keys fade over 0.25 of their cone (the content's), the fills 0.6.
    const on = view.roomLights.slots.filter((s) => s.intensity > 0);
    expect(on.map((s) => s.penumbra)).toEqual([0.25, 0.25, ...Array<number>(6).fill(0.6)]);
    // Shadow casters: the keys only, as before (two since Phase N1: the hall and the corner).
    expect(on.filter((s) => s.castShadow)).toHaveLength(2);
  });

  it('every world scene shares the lighting of the scenes its doors join: all enhanced', () => {
    expect(worldScenes().map((s) => s.lighting)).toEqual(worldScenes().map(() => 'enhanced'));
  });

  it('every room of every world scene has its key light (a dark room none); nothing is lit from outside', () => {
    for (const world of worldScenes()) {
      const view = lights();
      load(view, world);
      const keys = lit(view).filter((l) => l.casts);
      const dark = world.rooms.filter((id) => game.content.rooms.get(id).dark).length;
      expect(keys, world.id).toHaveLength(world.rooms.length - dark);
      expect(view.sun.visible, world.id).toBe(false);
    }
  });

  it('the basic preset: the sun as before, no shadows, the room lights hidden', () => {
    const view = lights();
    load(view, { ...scene('preparation-room'), lighting: 'basic' });
    expect(view.sun.visible).toBe(true);
    expect(view.sun.castShadow).toBe(false);
    expect(view.sun.position.toArray()).toEqual([3, 6, 2]);
    expect(view.roomLights.slots.every((s) => !s.visible && s.intensity === 0)).toBe(true);
  });

  it.each([
    ['medium', 0.408], // 0.8 − 4.9 × 0.08: the hemisphere gives way to the room light
  ] as const)(
    'physics-lab at %s quality: room lights, two key shadows, hemisphere %s',
    (quality, sky) => {
      game.setGraphicsQuality(quality);
      const view = lights();
      load(view, scene('physics-lab'));
      expect(lit(view).filter((l) => l.casts)).toHaveLength(2); // Phase N1: the hall's, the corner's
      expect(view.sun.visible).toBe(false);
      expect(view.hemisphere.intensity).toBeCloseTo(sky, 6);
    },
  );

  it.each([
    ['medium', 1.6, 0.408],
    ['high', 1.6, 0.408],
    ['low', 1.25, 1.25], // one light over the scene: no room light, no dark-room share
  ] as const)(
    'physics-lab at %s quality: the hemisphere %s in the dark optics booth, %s in the hall',
    (quality, booth, hall) => {
      // 2026-12-12: in the booth (rooms.json `dark`) the hemisphere keeps DARK_ROOM_AMBIENT and
      // gives no way to the room light (at High its own, captured near black); it read as black
      // walls with 0.408.
      game.setGraphicsQuality(quality);
      const view = lights();
      load(view, scene('physics-lab'));
      const at = (x: number, z: number) => {
        game.state.player.position = [x, 0, z];
        view.applyAmbient();
        return view.hemisphere.intensity;
      };
      expect(at(27, 7.2)).toBeCloseTo(booth, 6); // between the booth's rows
      expect(at(9, 0)).toBeCloseTo(hall, 6); // the hall, under its key
    },
  );

  it('physics-lab at low quality: one light, the sun and fill fitted to its rooms, no shadows', () => {
    game.setGraphicsQuality('low');
    const view = lights();
    load(view, scene('physics-lab'));
    expect(lit(view)).toEqual([]);
    expect(view.sun.visible).toBe(true);
    expect(view.sun.castShadow).toBe(false);
    // Fitted to the wing of Phase N1 (x −5 … 31, z −12 … 12); since Phú 2026-12-11 x −5 … 33 (the
    // optics booth 2 m wider east).
    expect(view.sun.position.toArray()).toEqual([23, 22, 6]);
    expect(view.sun.target.position.toArray()).toEqual([14, 0, 0]);
    expect(view.fill.visible).toBe(true);
    expect(view.fill.position.toArray()).toEqual([4, 6, -8]);
    expect(view.hemisphere.intensity).toBe(1.25);
  });

  it('each key light’s cone reaches every corner of its room’s floor', () => {
    for (const world of worldScenes()) {
      const view = lights();
      load(view, world);
      const keys = view.roomLights.slots.filter((s) => s.intensity > 0 && s.castShadow);
      for (const id of world.rooms) {
        if (game.content.rooms.get(id).dark) continue; // lit by its fill only
        const { min, max } = game.content.rooms.get(id).bounds;
        const key = keys.find((s) => {
          const { x, z } = s.position;
          return x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2];
        });
        expect(key, id).toBeDefined();
        const apex = key!.position;
        const axis = key!.target.position.clone().sub(apex).normalize();
        for (const x of [min[0], max[0]]) {
          for (const z of [min[2], max[2]]) {
            const corner = new THREE.Vector3(x, min[1], z).sub(apex).normalize();
            expect(Math.acos(corner.dot(axis)), `${id} (${x}, ${z})`).toBeLessThanOrEqual(
              key!.angle + 1e-6,
            );
          }
        }
      }
    }
  });
});

describe('the PPE cabinet’s hinged doors', () => {
  /** The private parts of WorldRenderer read here. */
  interface Doors {
    addEntity(entity: unknown): void;
    turnLeaves(view: unknown): void;
    readonly views: Map<
      string,
      { mesh: THREE.Mesh; leaves: { pivot: THREE.Object3D; opens: number }[] }
    >;
  }
  const CABINET = 'preparation-room/wardrobe';
  const degrees = (view: Doors['views'] extends Map<string, infer V> ? V : never) =>
    view.leaves.map((l) => +(l.pivot.rotation.y / (Math.PI / 180)).toFixed(3) + 0); // no −0

  it('draws its leaves turned as far as the hinge system has swung them, the cabinet still', async () => {
    // UX3.1: the swing is gameplay's (HingeSystem, eased), physics turns the leaf bodies alike;
    // the renderer only draws it.
    await game.newGame('researcher-male');
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(renderer);
    const doors = renderer as unknown as Doors;
    doors.addEntity(game.world.entity(CABINET));
    const view = doors.views.get(CABINET)!;
    expect(view.leaves.map((l) => l.pivot.position.x)).toEqual([-0.6, 0.6]); // at its sides
    expect(degrees(view)).toEqual([0, 0]);

    game.entityStates.set(CABINET, 'open', true);
    for (let i = 0; i < 15; i++) game.update(1 / 60); // half its 0.5 s swing
    expect(game.hinges.fraction(CABINET)).toBeCloseTo(0.5, 9);
    doors.turnLeaves(view);
    expect(degrees(view)).toEqual([-55, 55]); // smoothstep(0.5): half of 110°, both outwards
    for (let i = 0; i < 15; i++) game.update(1 / 60);
    doors.turnLeaves(view);
    expect(degrees(view)).toEqual([-110, 110]);
    expect(view.mesh.position.toArray()).toEqual([0, 0, 0]);
  });

  it('are drawn open at once when the cabinet was left open (a save)', async () => {
    await game.newGame('researcher-male');
    game.entityStates.set(CABINET, 'open', true);
    await game.scenes.load('simlab-hub');
    await game.scenes.load('preparation-room'); // spawned open: the hinge system starts at 1
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(renderer);
    const doors = renderer as unknown as Doors;
    doors.addEntity(game.world.entity(CABINET));
    expect(degrees(doors.views.get(CABINET)!)).toEqual([-110, 110]);
  });
});

describe('entity paints', () => {
  /** The private parts of WorldRenderer read here. */
  interface Paints {
    addEntity(entity: unknown): void;
    removeEntity(entityId: string): void;
    refresh(entityId: string): void;
    focusedId: string | null;
    readonly views: Map<
      string,
      { mesh: THREE.Mesh; group: THREE.Group; shared: THREE.Material | null }
    >;
  }
  /** The materials of `group`'s meshes. */
  const materialsOf = (group: THREE.Object3D) => {
    const out = new Set<THREE.Material>();
    group.traverse((o) => {
      const m = (o as Partial<THREE.Mesh>).material;
      if (m && !Array.isArray(m)) out.add(m);
    });
    return out;
  };

  /** How many of `group`'s meshes wear `material`. */
  const paintedBy = (group: THREE.Object3D, material: THREE.Material | null) => {
    let n = 0;
    group.traverse((o) => {
      if ((o as Partial<THREE.Mesh>).material === material) n++;
    });
    return n;
  };

  it('one material per look and colour, a copy of its own while focused or charred, then shared again', async () => {
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(renderer);
    const paints = renderer as unknown as Paints;
    // Without a DOM: no entity that draws a canvas (screens, labels, rulers on the rigs).
    for (const entity of game.world.allEntities()) {
      const { item } = entity;
      if (item.visual.screen || item.visual.label || item.pendulum || item.dropTower) continue;
      if (item.springStand || item.bench) continue;
      paints.addEntity(entity);
    }
    const views = [...paints.views.entries()];
    const shared = views.filter(([, v]) => v.shared);
    const distinct = new Set(shared.map(([, v]) => v.mesh.material));
    expect(shared.length).toBeGreaterThan(distinct.size * 2); // most entities share their paint
    // A rig (its frame's parts painted with the body's material) that shares it with another.
    const [id, view] =
      shared.find(
        ([, v]) =>
          paintedBy(v.group, v.shared) > 1 &&
          shared.some(([, w]) => w !== v && w.shared === v.shared),
      ) ?? [];
    if (!id || !view?.shared) throw new Error('no shared entity with parts');
    const parts = paintedBy(view.group, view.shared);
    const other = shared.find(([k, v]) => k !== id && v.shared === view.shared)?.[1];

    paints.focusedId = id;
    paints.refresh(id);
    const copy = view.mesh.material as THREE.MeshStandardMaterial;
    expect(copy).not.toBe(view.shared);
    expect(paintedBy(view.group, copy)).toBe(parts); // every painted part: the copy
    expect(copy.emissive.getHexString()).toBe('2a3440'); // the focus glow on the copy only
    expect((view.shared as THREE.MeshStandardMaterial).emissive.getHexString()).toBe('000000');
    expect(other?.mesh.material).toBe(view.shared);

    let disposed = false;
    copy.addEventListener('dispose', () => (disposed = true));
    paints.focusedId = null;
    paints.refresh(id);
    expect(view.mesh.material).toBe(view.shared);
    expect(materialsOf(view.group).has(copy)).toBe(false);
    expect(disposed).toBe(true);

    game.entityStates.set(id, 'charred', true);
    paints.refresh(id);
    const sooty = view.mesh.material as THREE.MeshStandardMaterial;
    expect(sooty).not.toBe(view.shared);
    expect(sooty.color.r).toBeCloseTo((view.shared as THREE.MeshStandardMaterial).color.r * 0.2, 6);
    game.entityStates.set(id, 'charred', false);
    paints.refresh(id);
    expect(view.mesh.material).toBe(view.shared);

    // Freed with its last owner.
    let freed = false;
    view.shared.addEventListener('dispose', () => (freed = true));
    for (const [k, v] of views) if (v.shared === view.shared && k !== id) paints.removeEntity(k);
    expect(freed).toBe(false);
    paints.removeEntity(id);
    expect(freed).toBe(true);
  });
});

// 2026-12-13 (N11 loading): a world entry's warm-up, under the entering transition, follows the
// time its own batches take to draw.
describe('the warm-up of a world entry', () => {
  it('draws as many a frame as its last batch would in the target time', () => {
    expect(entryWarmBatch(64, 10, 40)).toBe(256); // 4 times as many, at most
    expect(entryWarmBatch(64, 20, 40)).toBe(128);
    expect(entryWarmBatch(64, 80, 40)).toBe(32); // a slow batch: half
    expect(entryWarmBatch(64, 0, 40)).toBe(256); // nothing measured: the most growth
    expect(entryWarmBatch(1, 500, 40)).toBe(1); // always one
    expect(entryWarmBatch(0, 5, 40)).toBe(4); // an empty batch counts as one
  });

  it('draws a lab’s 1412 first draws in a handful of frames when they are quick', () => {
    let batch = 64;
    let drawn = 0;
    let frames = 0;
    for (; drawn < 1412; frames++) {
      drawn += batch;
      batch = entryWarmBatch(batch, batch * 0.1, 40); // 0.1 ms an object
    }
    expect(frames).toBeLessThanOrEqual(5); // 64, 256, then 400 a frame (40 ms at 0.1 ms each)
  });
});

// 2026-12-13 (N11 loading): every kind of shadow caster's depth program is drawn once in a warm-up.
describe('the kinds of shadow caster a warm-up draws in a shadow pass', () => {
  const box = new THREE.BoxGeometry();
  it('tells apart what picks three’s depth program, and nothing else', () => {
    const plain = new THREE.MeshStandardMaterial();
    const red = new THREE.MeshStandardMaterial({ color: 'red' });
    const cutout = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), alphaTest: 0.5 });
    const mapped = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    const twoSided = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
    const kind = (o: THREE.Object3D) => shadowKind(o);
    expect(kind(new THREE.Mesh(box, plain))).toBe(kind(new THREE.Mesh(box, red))); // colour: same
    expect(kind(new THREE.Mesh(box, plain))).toBe(kind(new THREE.Mesh(box, mapped))); // no alpha test
    expect(kind(new THREE.Mesh(box, cutout))).not.toBe(kind(new THREE.Mesh(box, plain)));
    expect(kind(new THREE.Mesh(box, twoSided))).not.toBe(kind(new THREE.Mesh(box, plain)));
    const instanced = new THREE.InstancedMesh(box, plain, 2);
    expect(kind(instanced)).not.toBe(kind(new THREE.Mesh(box, plain)));
    const coloured = new THREE.InstancedMesh(box, plain, 2);
    coloured.setColorAt(0, new THREE.Color('red'));
    expect(kind(coloured)).not.toBe(kind(instanced));
  });
});

describe('the warm-up before a door opens', () => {
  it('draws fewer a frame after slow frames, but only for a second: then more, whatever the frames', () => {
    const usual = 0.06; // ~17 FPS before the scene behind came
    expect(warmBatch(8, 0.1, usual, 0.1)).toBe(4); // a slow frame: fewer
    expect(warmBatch(1, 0.1, usual, 0.9)).toBe(1);
    expect(warmBatch(8, 0.08, usual, 0.2)).toBe(8); // a little over the usual: as many
    expect(warmBatch(4, 0.05, usual, 0.2)).toBe(8); // quick: more
    // Frames slow anyway (SwiftShader ~9 FPS): past a second it grows to the most a frame.
    let batch = 1;
    let drawn = 0;
    let elapsed = 1;
    for (let frame = 0; drawn < 121; frame++) {
      elapsed += 0.1;
      batch = warmBatch(batch, 0.1, usual, elapsed);
      drawn += batch;
      expect(frame).toBeLessThan(8); // 121 objects in a few frames, not 121
    }
    expect(batch).toBe(40);
  });

  it('uploads at most 8 MB of new textures a frame, but always draws one', () => {
    const objects = [3, 4, 2, 9, 0, 0, 1].map((mb) => Object.assign(new THREE.Object3D(), { mb }));
    const bytes = (o: THREE.Object3D) => (o as THREE.Object3D & { mb: number }).mb * 1e6;
    expect(warmEnd(objects, 0, 40, bytes)).toBe(2); // 3 + 4; with 2 more it is 9
    expect(warmEnd(objects, 2, 40, bytes)).toBe(3); // 2, then 9 is over
    expect(warmEnd(objects, 3, 40, bytes)).toBe(4); // 9 alone: still drawn
    expect(warmEnd(objects, 4, 2, bytes)).toBe(6); // the batch's count still holds
    expect(warmEnd(objects, 6, 40, bytes)).toBe(7);
    expect(warmEnd(objects, 0, 40, bytes, 16e6)).toBe(3); // a slower frame's: 3 + 4 + 2, not 9 more
  });

  it('grows its budgets with the usual frame: a 60 Hz frame’s at 60 Hz and up, at most 8 times', () => {
    expect(warmPace(1 / 144)).toBe(1);
    expect(warmPace(1 / 60)).toBeCloseTo(1, 9);
    expect(warmPace(1 / 30)).toBeCloseTo(2, 9);
    expect(warmPace(0.125)).toBeCloseTo(7.5, 9); // SwiftShader in a hall's doorway, ~8 FPS
    expect(warmPace(1)).toBe(8);
    // At ~8 FPS the most a frame is 300 objects, not 40: a hall's ~1000 first draws in a few frames.
    let batch = Math.round(8 * warmPace(0.125));
    let drawn = 0;
    let frames = 0;
    for (let elapsed = 0; drawn < 1000; frames++) {
      elapsed += 0.125;
      batch = warmBatch(batch, 0.125, 0.125, elapsed, Math.round(40 * warmPace(0.125)));
      drawn += batch;
    }
    expect(batch).toBe(300);
    expect(frames).toBeLessThanOrEqual(6);
  });
});

describe('the studio’s pieces still in their stores (Phase N8b)', () => {
  /** The private parts read here. */
  interface Studio {
    storedPiece(item: ItemDefinition): THREE.Object3D;
    readonly props: {
      get(prop: string, size: readonly number[]): readonly { geometry: unknown }[];
    };
    readonly studio: { readonly ownedGeometry: readonly unknown[] };
  }

  it('draws one as its prop, sharing the cache’s geometry (the studio owns none); a box without one', () => {
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(renderer);
    const view = renderer as unknown as Studio;
    const gate = ItemDefinitionSchema.parse(
      (labItems as { id: string }[]).find((item) => item.id === 'light-gate'),
    );
    const piece = view.storedPiece(gate) as THREE.Mesh;
    const parts = view.props.get(gate.visual.prop ?? '', gate.visual.size);
    expect(piece.geometry).toBe(
      parts.find((p) => (p as { finish?: string }).finish === 'body')?.geometry,
    );
    expect(piece.children.length).toBe(parts.length - 1);
    expect(view.studio.ownedGeometry).toHaveLength(0);
    const plain = game.content.items
      .all()
      .find((item) => !item.visual.prop && item.visual.shape === 'box');
    if (plain) {
      view.storedPiece(plain);
      expect(view.studio.ownedGeometry).toHaveLength(1);
    }
  });
});

// 2026-12-14 (N11 round 4): what is made for a scene being attached besides its views and decor (a
// coming-soon sign, a launcher's trail) is held out of sight until its shaders are compiled: shown
// at once, the wing's sign compiled its program inside a frame on the way to the hub's door (0.23 s
// on an RTX 5070 laptop at Medium).
describe('what is made for a scene being attached', () => {
  interface AttachView {
    readonly settling: Set<string>;
    holdForAttach(roomId: string, objects: THREE.Object3D[]): void;
    precompile(sceneId: string): Promise<void>;
  }
  const PENDING = 2 ** 31; // layer 31 (three keeps the mask unsigned)

  it('is held off every layer drawn until its scene is compiled, then shown; elsewhere left as it is', async () => {
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(renderer);
    const view = renderer as unknown as AttachView;
    const [room, other] = game.world.roomsOf('physics-lab').map((r) => r.id);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial());
    const trail = new THREE.Group();
    trail.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
    const elsewhere = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    view.settling.add(room!);
    view.holdForAttach(room!, [sign, trail]);
    view.holdForAttach(other ?? 'no-room', [elsewhere]); // not settling: drawn as made
    expect(sign.layers.mask).toBe(PENDING);
    expect(trail.children[0]!.layers.mask).toBe(PENDING);
    expect(elsewhere.layers.mask).toBe(1);
    // Its precompile (here without WebGL: nothing to compile) shows them and ends the hold.
    await view.precompile('physics-lab');
    expect(sign.layers.mask).toBe(1);
    expect(trail.children[0]!.layers.mask).toBe(1);
    expect(view.settling.has(room!)).toBe(false);
    const late = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    view.holdForAttach(room!, [late]);
    expect(late.layers.mask).toBe(1);
  });
});

// 2026-12-14 (N11 wing entry): a program another compile issued and the GPU process is still
// linking is not kept (its first use would wait for the link inside the task: 0.19–0.49 s of one
// frame on the walk up to the Physics door, RTX 5070 laptop, Medium); kept once it is ready.
describe('programs kept from compiles', () => {
  interface KeepView {
    keepPrograms(renderer: THREE.WebGLRenderer): void;
    readonly warmPrograms: Set<unknown>;
  }
  const program = (ready: boolean | null) => ({
    usedTimes: 1,
    ...(ready === null ? {} : { isReady: () => ready }),
    getUniforms: vi.fn(),
    getAttributes: vi.fn(),
  });

  it('keeps only those linked, asking without waiting; one still linking kept later', () => {
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(renderer);
    const view = renderer as unknown as KeepView;
    const linking = program(false);
    const linked = program(true);
    const plain = program(null); // no parallel compile: linked at once
    const device = {
      info: { programs: [linking, linked, plain] },
    } as unknown as THREE.WebGLRenderer;
    expect(programReady(linking as unknown as THREE.WebGLProgram)).toBe(false);
    expect(programReady(plain as unknown as THREE.WebGLProgram)).toBe(true);
    view.keepPrograms(device);
    expect(view.warmPrograms.has(linking)).toBe(false);
    expect(linking.getUniforms).not.toHaveBeenCalled();
    expect(view.warmPrograms.has(linked)).toBe(true);
    expect(linked.getUniforms).toHaveBeenCalledTimes(1);
    expect(linked.usedTimes).toBe(2);
    expect(view.warmPrograms.has(plain)).toBe(true);
    linking.isReady = () => true;
    view.keepPrograms(device);
    expect(view.warmPrograms.has(linking)).toBe(true);
    expect(linked.getUniforms).toHaveBeenCalledTimes(1); // kept once
  });
});

describe('door-gated visibility in WorldRenderer (physics-lab)', () => {
  interface SleepView {
    setLighting(mode: WorldScene['lighting']): void;
    addEntity(entity: unknown): void;
    objectsOf(roomId: string): THREE.Object3D[];
    readonly roomLights: { readonly slots: readonly THREE.SpotLight[] };
    readonly sleep: {
      judge(x: number, z: number): void;
      update(dt: number, x: number, z: number): void;
      isAsleep(id: string): boolean;
      isHidden(id: string): boolean;
      isVisible(id: string): boolean;
    };
    readonly roomVisible: (id: string) => boolean;
  }

  it('releases waves-optics lights while shut (> 2.7 m) and restores them the same frame a leaf opens', async () => {
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(renderer);
    const view = renderer as unknown as SleepView;
    view.setLighting('enhanced');
    for (const id of ['physics-lab/door-optics-leaf-a', 'physics-lab/door-optics-leaf-b']) {
      view.addEntity(game.world.entity(id));
    }

    const hasOpticsLight = () =>
      view.roomLights.slots.some(
        (s) =>
          s.intensity > 0 &&
          Math.abs(s.position.x - 27) < 0.1 &&
          Math.abs(s.position.z - 7.6) < 0.1,
      );
    expect(hasOpticsLight()).toBe(true);

    // Stand in physics-lab 5 m west of waves-optics sliding door (22.875, 4.6) -> awake, hidden.
    view.sleep.judge(17.875, 4.6);
    expect(view.sleep.isAsleep('waves-optics')).toBe(false);
    expect(view.sleep.isHidden('waves-optics')).toBe(true);
    expect(view.sleep.isVisible('waves-optics')).toBe(false);
    expect(view.roomVisible('waves-optics')).toBe(false);
    expect(view.sleep.isVisible('pendulum-bay')).toBe(true);
    expect(hasOpticsLight()).toBe(false);

    // Move player near the door so SlidingSystem starts sliding a leaf open (within near = 2.2 m).
    game.state.player.position = [21.0, 0, 4.6];
    game.sliders.update(1 / 60);
    expect(game.sliders.fraction('physics-lab/door-optics-leaf-a')).toBeGreaterThan(0);

    // Even standing back at 5 m, the opening leaf shows waves-optics on that very same 16 ms frame.
    view.sleep.update(1 / 60, 17.875, 4.6);
    expect(view.sleep.isVisible('waves-optics')).toBe(true);
    expect(view.roomVisible('waves-optics')).toBe(true);
    expect(hasOpticsLight()).toBe(true);

    // Slider leaves are excluded from objectsOf('physics-lab') so they stay drawn from inside waves-optics.
    const leafGroupNames = view.objectsOf('physics-lab').map((o) => o.name);
    expect(leafGroupNames).not.toContain('physics-lab/door-optics-leaf-a');
    expect(leafGroupNames).not.toContain('physics-lab/door-optics-leaf-b');
  });

  it('leaves the leaves of a door between two rooms not drawn out, and brings them back with either', async () => {
    const { game: wing } = await bootTestGame();
    try {
      await wing.newGame('researcher-male');
      await wing.scenes.load('physics-lab');
      const renderer = new WorldRenderer({} as HTMLElement, wing, {} as HTMLCanvasElement);
      renderers.push(renderer);
      const view = renderer as unknown as SleepView & {
        readonly views: Map<string, { readonly mesh: THREE.Mesh; readonly group: THREE.Group }>;
      };
      view.setLighting('enhanced');
      const booth = 'phys-electricity/door-booth-leaf-a'; // the field booth, off the Electricity room
      const own = 'physics-lab/door-kinematics-leaf-a';
      for (const id of [booth, own]) view.addEntity(wing.world.entity(id));
      const drawn = (id: string) => {
        const { group, mesh } = view.views.get(id)!;
        return group.visible && mesh.visible;
      };
      const middle = (id: string) => {
        const { min, max } = wing.content.rooms.get(id).bounds;
        return [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2] as const;
      };
      // In Kinematics, its door shut: neither the Electricity room nor its booth is drawn.
      const from = middle('phys-kinematics');
      view.sleep.judge(...from);
      expect(view.sleep.isVisible('phys-electricity')).toBe(false);
      expect(drawn(booth)).toBe(false);
      expect(drawn(own)).toBe(true); // the shut door of the player's own room stays
      // A leaf made anew meanwhile is left out like the one before it.
      const again = 'phys-electricity/door-booth-leaf-b';
      view.addEntity(wing.world.entity(again));
      expect(drawn(again)).toBe(false);
      // From the room on either side the door is there.
      for (const room of ['phys-electricity', 'phys-field-booth']) {
        view.sleep.judge(...middle(room));
        expect(drawn(booth), room).toBe(true);
      }
      // Every room drawn (the setting off): every leaf is.
      view.sleep.judge(...from);
      expect(drawn(booth)).toBe(false);
      wing.setRoomSleep(false);
      view.sleep.judge(...from);
      expect(drawn(booth)).toBe(true);
    } finally {
      wing.dispose();
    }
  });
});

describe('the city under the hub’s glass floor', () => {
  it('loads as the player comes to the hub’s door and stays while they are near it', async () => {
    const { game: lab } = await bootTestGame();
    try {
      lab.setGraphicsQuality('medium');
      await lab.newGame('researcher-male');
      const world = new WorldRenderer({} as HTMLElement, lab, {} as HTMLCanvasElement);
      renderers.push(world);
      const view = world as unknown as {
        setLighting(mode: WorldScene['lighting']): void;
        readonly subscriptions: unknown;
        followScenes(subscriptions: unknown): void;
        syncCity(dt: number): void;
        cityInView(): unknown;
        loadCity(sceneId: string): void;
        dropCity(): void;
        city: { view: unknown; sceneId: string; detail: string } | null;
        readonly roomVisible: (id: string) => boolean;
        readonly camera: THREE.Camera;
      };
      view.setLighting('enhanced');
      view.followScenes(view.subscriptions);
      expect(await lab.scenes.attach('simlab-hub')).toBeNull();
      const load = vi.spyOn(view, 'loadCity').mockImplementation((sceneId) => {
        view.city = { view: { dispose() {} }, sceneId, detail: 'simple' };
      });
      const { position } = lab.state.player;
      position[2] = -5; // in the corridor, 6 m from the door
      view.syncCity(0.1);
      expect(load).not.toHaveBeenCalled();
      position[2] = -8; // the hub attached ahead, its door shut
      view.syncCity(0.1);
      view.syncCity(0.1);
      expect(load).toHaveBeenCalledTimes(1);
      // Drawn from the corridor too, but only while the hub is (its door open, or about to be).
      view.camera.position.set(0, 1.6, -8);
      const visible = vi.spyOn(view as { roomVisible: (id: string) => boolean }, 'roomVisible');
      visible.mockReturnValue(false);
      expect(view.cityInView()).toBeNull();
      visible.mockReturnValue(true);
      expect(view.cityInView()).toBe(view.city?.view);
      position[2] = -5; // away again: kept for a step back, then freed
      view.syncCity(1.5);
      expect(view.city).not.toBeNull();
      view.syncCity(1);
      expect(view.city).toBeNull();
    } finally {
      lab.dispose();
    }
  });
});

// N11, 2026-12-14: Medium on integrated GPUs caps pixel ratio at 1 (as Low does), while discrete
// GPUs and software renderers keep Medium's 1.5 cap.
describe('Medium pixel-ratio cap on integrated GPUs (N11, 2026-12-14)', () => {
  const IGPU = 'ANGLE (AMD, AMD Radeon(TM) 610M (0x0000164E) Direct3D11 vs_5_0 ps_5_0, D3D11)';
  const INTEL = 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)';
  const SW = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))';
  const DGPU = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU Direct3D11 vs_5_0 ps_5_0)';

  it('caps Medium at 1 on integrated GPUs while keeping 1.5 on discrete and software renderers', () => {
    expect(presetPixelRatioCap('medium', IGPU)).toBe(1);
    expect(presetPixelRatioCap('medium', INTEL)).toBe(1);
    expect(presetPixelRatioCap('medium', DGPU)).toBe(1.5);
    expect(presetPixelRatioCap('medium', SW)).toBe(1.5);
    expect(presetPixelRatioCap('medium', '')).toBe(1.5);
    expect(presetPixelRatioCap('low', DGPU)).toBe(1);
    expect(presetPixelRatioCap('high', IGPU)).toBe(Infinity);
  });
});

describe('what follows the rooms drawn reads this frame’s (review of a458d2e, 2026-12-16)', () => {
  type Followed = {
    sleep: { update(dt: number, x: number, z: number): void; isVisible(id: string): boolean };
    mirrors: { update(eye: THREE.Vector3, drawn: (roomId: string) => boolean): void };
    npcActors: { drawnAt(x: number, z: number): boolean };
    followSleep(dt: number, x: number, z: number): void;
  };
  const followed = () => {
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(renderer);
    return renderer as unknown as Followed;
  };

  it('the mirrors judge their rooms after room sleep has, in the same frame', () => {
    const r = followed();
    let drawn = true;
    const order: string[] = [];
    vi.spyOn(r.sleep, 'update').mockImplementation(() => {
      order.push('sleep');
      drawn = false; // the room put to sleep (or shown) by this frame's judgement
    });
    vi.spyOn(r.sleep, 'isVisible').mockImplementation(() => drawn);
    const seen: boolean[] = [];
    vi.spyOn(r.mirrors, 'update').mockImplementation((_eye, isDrawn) => {
      order.push('mirrors');
      seen.push(isDrawn('preparation-room'));
    });
    r.followSleep(1 / 60, 0, 0);
    expect(order).toEqual(['sleep', 'mirrors']);
    expect(seen).toEqual([false]); // this frame's rooms, not the last frame's
  });

  it('a person’s room drawn is read from room sleep when asked, never kept from before', () => {
    const r = followed();
    game.world.setRooms([game.content.rooms.get('preparation-room')]);
    let drawn = false;
    vi.spyOn(r.sleep, 'isVisible').mockImplementation(() => drawn);
    const room = game.content.rooms.get('preparation-room');
    const x = (room.bounds.min[0] + room.bounds.max[0]) / 2;
    const z = (room.bounds.min[2] + room.bounds.max[2]) / 2;
    expect(r.npcActors.drawnAt(x, z)).toBe(false);
    drawn = true;
    expect(r.npcActors.drawnAt(x, z)).toBe(true);
    expect(r.npcActors.drawnAt(1e4, 1e4)).toBe(true); // in no room: drawn, as before
  });
});

describe('a room waking that is no longer wanted (#481)', () => {
  it('stops there: no label painted, no object put out of the picture again', async () => {
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(renderer);
    const compiled: (() => void)[] = [];
    const r = renderer as unknown as {
      renderer: unknown;
      compileOnly: () => Promise<void>;
      firstDraws: (_: unknown, objects: THREE.Object3D[]) => THREE.Object3D[];
      warmRoom: (objects: THREE.Object3D[], wanted: () => boolean) => Promise<void>;
      warmStep: (device: unknown, dt: number) => void;
      warming: unknown;
    };
    vi.spyOn(r, 'compileOnly').mockImplementation(() => new Promise((done) => compiled.push(done)));
    vi.spyOn(r, 'firstDraws').mockImplementation((_, objects) => objects);
    const device = { dispose: () => undefined }; // a batch drawn on it would throw
    r.renderer = device;
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0 }) });
    const paint = vi.fn();
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(),
      new THREE.MeshStandardMaterial({ map: new PaintedTexture(8, 8, paint) }),
    );
    const plain = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());

    // Cancelled while it compiles.
    let wanted = true;
    const first = r.warmRoom([label], () => wanted);
    wanted = false;
    compiled[0]?.();
    await first;
    vi.unstubAllGlobals();
    expect(paint).not.toHaveBeenCalled();

    // Cancelled while its first draws go on: the room was shown (or hidden) by a later waking.
    wanted = true;
    const second = r.warmRoom([plain], () => wanted);
    compiled[1]?.();
    await vi.waitFor(() => {
      expect(r.warming).not.toBeNull();
    });
    wanted = false;
    plain.layers.set(0);
    r.warmStep(device, 1 / 60);
    await second;
    expect(r.warming).toBeNull();
    expect(plain.layers.mask).toBe(1);
  });
});

describe('the programs of what a mirror reflects (2026-12-29)', () => {
  const mirror = {} as THREE.WebGLRenderTarget;
  const parts = () => [
    new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()),
    new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()),
  ];
  const made = (device: object) => {
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(renderer);
    const r = renderer as unknown as {
      renderer: unknown;
      scene: THREE.Scene;
      keepPrograms: () => void;
      compileOnly: (
        device: unknown,
        objects: THREE.Object3D[],
        batchOf: number,
        lights: THREE.Scene,
        issueAll: boolean,
        mirror: THREE.WebGLRenderTarget,
        wanted: () => boolean,
      ) => Promise<number>;
    };
    vi.spyOn(r, 'keepPrograms').mockImplementation(() => undefined);
    r.renderer = device;
    return r;
  };
  const deviceOf = (compile: () => void, compileAsync: () => Promise<void>) => {
    let bound: unknown = null;
    const programs: unknown[] = [];
    return {
      dispose: () => undefined,
      info: { programs },
      getRenderTarget: () => bound,
      setRenderTarget: (target: unknown) => void (bound = target),
      compile: vi.fn(() => {
        programs.push({}); // one more to wait for
        compile();
      }),
      compileAsync: vi.fn(compileAsync),
    };
  };
  const fails = () => {
    throw new Error('no program');
  };

  it('leave the frames their own target, also when making them fails', async () => {
    for (const device of [
      deviceOf(fails, () => Promise.resolve()),
      deviceOf(() => undefined, fails),
    ]) {
      const r = made(device);
      const asked = r.compileOnly(device, parts(), 1, r.scene, false, mirror, () => true);
      await expect(asked).rejects.toThrow('no program');
      expect(device.getRenderTarget()).toBeNull();
    }
  });

  it('are made no further once the mirror is gone: its freed target is not bound again', async () => {
    const device = deviceOf(
      () => undefined,
      () => Promise.resolve(),
    );
    const r = made(device);
    let wanted = true;
    const asked = r.compileOnly(device, parts(), 1, r.scene, false, mirror, () => wanted);
    wanted = false;
    const bind = vi.spyOn(device, 'setRenderTarget');
    await asked;
    expect(device.compile).toHaveBeenCalledTimes(1);
    expect(device.compileAsync).not.toHaveBeenCalled();
    expect(bind).not.toHaveBeenCalled();
  });

  it('are not drawn into its target once the mirror is gone (2026-12-30)', async () => {
    // Medium changed to Low in the warm-up: the freed target got framebuffers again, no one's.
    const device = deviceOf(
      () => undefined,
      () => Promise.resolve(),
    ); // a batch drawn on it would throw
    const r = made(device) as unknown as {
      scene: THREE.Scene;
      compileOnly: () => Promise<number>;
      firstDraws: (_: unknown, objects: THREE.Object3D[]) => THREE.Object3D[];
      compileReflected: (target: THREE.WebGLRenderTarget, wanted: () => boolean) => Promise<void>;
      warmStep: (device: unknown, dt: number) => void;
      warming: unknown;
    };
    vi.spyOn(r, 'compileOnly').mockResolvedValue(0);
    const first = vi.spyOn(r, 'firstDraws').mockImplementation((_, objects) => objects);
    r.scene.add(...parts());

    // Gone while its first draws go on.
    let wanted = true;
    const drawing = r.compileReflected(mirror, () => wanted);
    await vi.waitFor(() => {
      expect(r.warming).not.toBeNull();
    });
    wanted = false;
    r.warmStep(device, 1 / 60);
    await drawing;
    expect(r.warming).toBeNull();

    // Gone while it waits for another warm-up to end.
    first.mockClear();
    wanted = true;
    r.warming = {};
    const waiting = r.compileReflected(mirror, () => wanted);
    await new Promise((done) => setTimeout(done, 40));
    wanted = false;
    r.warming = null;
    await waiting;
    expect(first).not.toHaveBeenCalled();
  });
});

// The laptop's, the lab tablet's and the wall screen's panels over the world (#481).
describe('the world behind a panel that covers it', () => {
  it('is drawn 20 times a second, no time of its motion lost, and nothing is measured from it', async () => {
    const { game: played } = await bootTestGame();
    let now = 1000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      await played.newGame('researcher-male');
      let covered = false;
      const renderer = new WorldRenderer(
        {} as HTMLElement,
        played,
        {} as HTMLCanvasElement,
        () => covered,
      );
      renderers.push(renderer);
      const view = renderer as unknown as {
        update(dt: number): void;
        followShow(dt: number): void;
        resolutionOn: boolean;
        readonly qualityWatch: { frame(dt: number): boolean };
      };
      const drawn: number[] = [];
      view.followShow = (dt) => void drawn.push(dt); // the first step of a frame that is drawn
      const watched = vi.spyOn(view.qualityWatch, 'frame');
      const second = () => {
        drawn.length = 0;
        watched.mockClear();
        for (let i = 0; i < 100; i++) {
          now += 10;
          view.update(0.01);
        }
      };
      const shown = () => drawn.reduce((sum, dt) => sum + dt, 0);

      second();
      expect(drawn).toHaveLength(100);
      expect(watched).toHaveBeenCalledTimes(100);
      expect(view.resolutionOn).toBe(true);

      covered = true;
      second();
      expect(drawn).toHaveLength(20);
      expect(watched).not.toHaveBeenCalled();
      expect(view.resolutionOn).toBe(false);
      const before = shown();

      covered = false;
      second(); // from its first frame, with the time the frames left out had
      expect(drawn).toHaveLength(100);
      expect(before + shown()).toBeCloseTo(2, 6);
    } finally {
      clock.mockRestore();
      played.dispose();
    }
  });
});

// 2026-12-29: with an empty shader cache the first look at the preparation room's mirror linked its
// ~20 programs in one frame of 4.3–5.8 s (Medium, RTX 5060 laptop): what it reflects was compiled for
// the screen only, never for the mirror's own target (no tone mapping, linear colours).
describe('a world entry in sight of a mirror', () => {
  interface Entry {
    renderer: unknown;
    readonly entries: number;
    readonly subscriptions: unknown;
    readonly body: { readonly group: THREE.Group; prepare(): void };
    readonly mirrors: { readonly group: THREE.Group };
    readonly sleep: { judge(): void };
    environmentMap(): THREE.Texture;
    assemble(): void;
    setLighting(mode: WorldScene['lighting']): void;
    followScenes(s: unknown): void;
    followEntities(s: unknown): void;
    prepareEntry(entry: number): Promise<void>;
    warmDraw(): Promise<number>;
  }

  it('compiles what it reflects for its own target too, and waits for it', async () => {
    game.setGraphicsQuality('medium');
    await game.newGame('researcher-female');
    game.softwareRenderer = true; // no frames shown under the light, nor the GPU waited for
    vi.stubGlobal('document', {
      createElement: () => ({ width: 0, height: 0, getContext: () => null }),
    });
    const world = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(world);
    const view = world as unknown as Entry;
    view.environmentMap = () => new THREE.Texture();
    view.assemble();
    view.followScenes(view.subscriptions);
    view.followEntities(view.subscriptions);
    view.setLighting('enhanced');
    view.body.prepare();
    vi.spyOn(view, 'warmDraw').mockResolvedValue(1);
    // A device that notes what is compiled for which target; its programs link when the test says.
    let target: THREE.WebGLRenderTarget | null = null;
    let linked = false;
    const compiled = new Map<THREE.WebGLRenderTarget | null, Set<THREE.Object3D>>();
    const programs: unknown[] = [];
    const compile = (root: THREE.Object3D) => {
      const seen = compiled.get(target) ?? new Set();
      compiled.set(target, seen);
      root.traverse((object) => seen.add(object));
      programs.push({ isReady: () => linked, getUniforms() {}, getAttributes() {}, usedTimes: 1 });
    };
    view.renderer = {
      info: { programs },
      properties: { get: () => ({}) },
      getDrawingBufferSize: (size: THREE.Vector2) => size.set(1600, 900),
      getRenderTarget: () => target,
      setRenderTarget: (to: THREE.WebGLRenderTarget | null) => (target = to),
      compile,
      compileAsync: (root: THREE.Object3D) => {
        compile(root);
        return Promise.resolve(root);
      },
    };
    // One room is asleep: no one sees it as the light clears.
    const far = view.body.group.getObjectByProperty('type', 'Mesh');
    if (!far) throw new Error('nothing to sleep');
    vi.spyOn(view.sleep, 'judge').mockImplementation(() => far.layers.set(ASLEEP_LAYER));
    try {
      let ready = false;
      const entry = view.prepareEntry(view.entries).then(() => (ready = true));
      const glass = view.mirrors.group.children[0] as Reflector | undefined;
      if (!glass) throw new Error('no mirror');
      const reflected = compiled.get(glass.getRenderTarget());
      const own: THREE.Object3D[] = [];
      view.body.group.traverse((o) => {
        if (o.layers.isEnabled(SELF_LAYER) && (o as Partial<THREE.Mesh>).material) own.push(o);
      });
      expect(own.length).toBeGreaterThan(0); // the player's head: no other view draws it
      expect(own.some((o) => reflected?.has(o))).toBe(true);
      expect(reflected?.size).toBeGreaterThan(20); // and the rooms, an object a program
      expect(compiled.get(null)?.has(glass)).toBe(true); // the glass's own program, for the screen
      expect(target).toBeNull(); // the canvas again
      // Still linking: the glass is plain and the entry waits.
      await new Promise((done) => setTimeout(done, 60));
      expect([ready, glass.visible]).toEqual([false, false]);
      expect(compiled.get(null)?.has(far)).toBe(false); // the light does not wait for its programs
      linked = true;
      await entry;
      expect(compiled.get(null)?.has(far)).toBe(true); // made now, in play
      (view.mirrors as unknown as { update(eye: THREE.Vector3): void }).update(
        new THREE.Vector3(0, 1.6, 1),
      );
      expect(glass.visible).toBe(true);
    } finally {
      view.renderer = null;
      vi.unstubAllGlobals();
    }
  });
});

describe('a renderer gone, a city that fails, a lost context, a setting changed (2026-12-30)', () => {
  interface Parts {
    renderer: unknown;
    warming: { batch: number } | null;
    readonly settling: Set<string>;
    holdForAttach(roomId: string, objects: THREE.Object3D[]): void;
    precompile(sceneId: string): Promise<void>;
    compileOnly(): Promise<number>;
    firstDraws(renderer: unknown, objects: THREE.Object3D[]): THREE.Object3D[];
    warmDraw(objects: THREE.Object3D[]): Promise<number>;
    warmStep(renderer: unknown, dt: number): void;
    loadCity(sceneId: string, room: object, detail: 'full'): void;
    dropCity(): void;
    city: { view: unknown } | null;
    readonly cityRetry: number;
    environment: THREE.Texture | null;
    pmrem: { dispose(): void } | null;
    readonly roomEnvironments: Map<string, THREE.Texture>;
    reflectedRoom: string | null;
    shadowCache: { invalidate(): void } | null;
    applyQuality(): void;
    contextRestored(): void;
    readonly ambientTools: { readonly still: boolean };
    followMotion(): void;
    syncCity(): void;
    cityInView(): unknown;
    drawFrame(device: unknown, dt: number): void;
  }
  const make = () => {
    const world = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    renderers.push(world);
    return world as unknown as Parts;
  };
  const box = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const device = {
    autoClear: true,
    shadowMap: {},
    dispose() {},
    info: { programs: [] },
    properties: { get: () => ({ currentProgram: {} }) },
    getSize() {},
    setScissorTest() {},
    setScissor() {},
    setViewport() {},
    clearDepth() {},
    render() {},
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('an attach does not wait for a warm-up once the renderer is gone', async () => {
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    vi.stubGlobal('requestAnimationFrame', (go: () => void) => setTimeout(go, 0));
    const view = make();
    view.renderer = device;
    let compiled = () => {};
    const compile = vi
      .spyOn(view, 'compileOnly')
      .mockImplementation(() => new Promise((done) => (compiled = () => done(0))));
    vi.spyOn(view, 'firstDraws').mockImplementation((_, objects) => objects);
    const room = game.world.roomsOf('physics-lab')[0]!.id;
    const sign = box();
    view.settling.add(room);
    view.holdForAttach(room, [sign]);
    const attached = view.precompile('physics-lab').then(() => 'attached');
    await vi.waitFor(() => {
      expect(compile).toHaveBeenCalled();
    });
    (renderers.pop() as WorldRenderer).dispose();
    compiled();
    const late = new Promise((done) => setTimeout(done, 300, 'still waiting'));
    expect(await Promise.race([attached, late])).toBe('attached');
    expect(view.warming).toBeNull();
  });

  it('gives each object of a warm-up its own layers back, whichever batch it is in', () => {
    const view = make();
    view.renderer = device;
    const objects = Array.from({ length: 60 }, (_, i) => {
      const object = box();
      object.layers.mask = i + 1;
      return object;
    });
    void view.warmDraw(objects);
    let frames = 0;
    for (; frames < 100 && view.warming; frames++) view.warmStep(device, 1 / 60);
    expect(view.warming).toBeNull();
    expect(frames).toBeGreaterThan(5); // more than one batch
    expect(objects.map((o) => o.layers.mask)).toEqual(objects.map((_, i) => i + 1));
  });

  it.each(['its programs', 'a texture', null])('frees a city that failed at %s', async (at) => {
    const view = make();
    view.renderer = {
      ...device,
      initTexture: () => {
        throw new Error('no memory');
      },
    };
    const compile = vi.spyOn(view, 'compileOnly').mockResolvedValue(0);
    if (at === 'its programs') compile.mockRejectedValue(new Error('no program'));
    const city = {
      scene: new THREE.Scene(),
      textures: at === 'a texture' ? [new THREE.Texture()] : [],
      place() {},
      update() {},
      dispose: vi.fn(),
    };
    vi.spyOn(CityView, 'load').mockResolvedValue(city as unknown as CityView);
    view.loadCity('simlab-hub', { bounds: { min: [0, 0, 0], max: [9, 3, 9] } }, 'full');
    await vi.waitFor(() => {
      expect(view.cityRetry > 0 || view.city?.view === city).toBe(true);
    });
    expect(view.cityRetry > 0).toBe(at !== null); // asked for again
    expect(city.dispose).toHaveBeenCalledTimes(at === null ? 0 : 1);
    view.dropCity();
    expect(city.dispose).toHaveBeenCalledTimes(1);
  });

  it('makes anew what it had drawn once and kept, after a lost context', () => {
    const view = make();
    const [room, captured] = [new THREE.Texture(), new THREE.Texture()];
    const pmrem = { dispose: vi.fn() };
    const freed = [room, captured].map((texture) => vi.spyOn(texture, 'dispose'));
    const apply = vi.spyOn(view, 'applyQuality').mockImplementation(() => {
      expect(view.environment).toBeNull(); // the generated room is made again, not used as it was
    });
    view.environment = room;
    view.pmrem = pmrem;
    view.roomEnvironments.set('phys-optics', captured);
    view.reflectedRoom = 'phys-optics';
    const invalidate = vi.fn();
    view.shadowCache = { invalidate };
    view.contextRestored();
    for (const dispose of freed) expect(dispose).toHaveBeenCalledTimes(1);
    expect(pmrem.dispose).toHaveBeenCalledTimes(1);
    expect([view.pmrem, view.reflectedRoom, view.roomEnvironments.size]).toEqual([null, null, 0]);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('what moves by itself follows reduced motion during play, the city’s traffic too', () => {
    let still = false;
    vi.stubGlobal('matchMedia', () => ({ matches: still }));
    const view = make();
    const moving = view as unknown as Record<string, { still?: boolean; reduced?: boolean }>;
    const asked = () =>
      [
        'darkroomGlow',
        'skyGlass',
        'sunlight',
        'eyes',
        'stationLight',
        'ambientTools',
        'npcActors',
      ].map((part) => moving[part]?.still ?? moving[part]?.reduced);
    const city = { scene: new THREE.Scene(), camera: null, update: vi.fn() };
    vi.spyOn(view, 'syncCity').mockImplementation(() => undefined);
    vi.spyOn(view, 'cityInView').mockReturnValue(city);
    for (const less of [false, true, false]) {
      still = less;
      view.followMotion();
      expect(asked()).toEqual(Array(7).fill(less));
      view.drawFrame(device, 0.5);
      expect(city.update.mock.lastCall?.[2]).toBe(less ? 0 : 0.5);
    }
  });
});
