import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { bundledContent } from '../../content';
import { ItemDefinitionSchema } from '../../gameplay/item';
import { type RoomDefinition, RoomDefinitionSchema } from '../../world/definitions';
import { DarkroomGlow } from './darkroomGlow';
import { Palette } from './palette';
import { OutOfWalk } from './outOfWalk';
import { ASLEEP_LAYER, RoomSleep, type RoomSleepDeps } from './roomSleep';
import { ShadowCache } from './shadowCache';

// Rooms out of sight: what a room asleep becomes (its layer, its GPU resources freed unless shared
// with a room awake), how it wakes (warmed first, then its layers back), a door opening on a room
// still waking, the setting off. Real three objects; the renderer's warm-up is a promise here.

const room = (id: string, x0: number, x1: number, openings: RoomDefinition['openings']) =>
  ({
    id,
    bounds: { min: [x0, 0, -5], max: [x1, 3, 5] },
    openings,
  }) as unknown as RoomDefinition;
// Two rooms side by side, a door between (x = 10.125), the lab 0–10, the bay 10.25–20.
const ROOMS = [
  room('lab', 0, 10, [{ wall: 'east', center: 0, width: 2, height: 2.4 }]),
  room('bay', 10.25, 20, [{ wall: 'west', center: 0, width: 2, height: 2.4 }]),
];

function setup() {
  const scene = new THREE.Scene();
  const shared = new THREE.BoxGeometry();
  const own = new THREE.BoxGeometry();
  const map = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ map });
  const labMesh = new THREE.Mesh(shared, new THREE.MeshStandardMaterial());
  const bayShared = new THREE.Mesh(shared, material);
  const bayOwn = new THREE.Mesh(own, material);
  bayOwn.layers.enable(3); // a layer of its own besides 0, kept through the sleep
  const sheen = new THREE.Mesh(own, material); // a child drawn with its parent
  bayOwn.add(sheen);
  scene.add(labMesh, bayShared, bayOwn);
  let open = 0;
  let release: () => void = () => undefined;
  const deps: RoomSleepDeps = {
    on: vi.fn(() => true),
    rooms: () => ROOMS,
    closers: () => [{ id: 'door', x: 10.125, z: 0 }],
    opening: () => open,
    roomAt: (x) => (x < 10 ? 'lab' : x > 10.25 ? 'bay' : null),
    objectsOf: (id) => (id === 'bay' ? [bayShared, bayOwn] : [labMesh]),
    scene,
    warm: vi.fn(
      (objects: THREE.Object3D[]) =>
        new Promise<void>((done) => {
          for (const o of objects) o.layers.set(31); // pending, as the renderer's warm-up does
          release = done;
        }),
    ),
    hurry: vi.fn(() => release()),
    changed: vi.fn(),
  };
  const disposed = new Set<string>();
  for (const [name, r] of [
    ['shared', shared],
    ['own', own],
    ['map', map],
  ] as const) {
    r.addEventListener('dispose', () => disposed.add(name));
  }
  return {
    deps,
    sleep: new RoomSleep(deps),
    labMesh,
    bayShared,
    bayOwn,
    sheen,
    disposed,
    setOpen: (f: number) => (open = f),
    finishWarm: () => release(),
  };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('room sleep', () => {
  it('lays a room far behind a shut door to sleep, its own GPU buffers freed, shared ones kept', () => {
    const t = setup();
    t.sleep.judge(1, 0); // in the lab, 9 m from the door
    expect(t.sleep.rooms).toEqual({ asleep: ['bay'], waking: [] });
    for (const o of [t.bayShared, t.bayOwn, t.sheen]) expect(o.layers.mask).toBe(1 << ASLEEP_LAYER);
    expect(t.labMesh.layers.mask).toBe(1);
    // Its own box freed; the box the lab draws too, and the texture, kept.
    expect([...t.disposed].sort()).toEqual(['own']);
    expect(t.deps.changed).toHaveBeenCalledTimes(1);
  });

  it('wakes it near the door, shut: warmed first into hidden, then drawn when near or opened', async () => {
    // 2026-12-13: door-gated visibility keeps an awake room behind a shut door (> 2.7 m) off
    // layer 0 after warming finishes, then restores its layers synchronously within 2.7 m or on open.
    const t = setup();
    t.sleep.judge(1, 0);
    t.sleep.judge(4, 0); // 6.125 m from the door: within wakeM (7 m), > 2.7 m (hidden)
    expect(t.sleep.rooms).toEqual({ asleep: [], waking: ['bay'] });
    expect(t.sleep.isVisible('bay')).toBe(false);
    expect(t.bayOwn.layers.isEnabled(31) && !t.bayOwn.layers.isEnabled(0)).toBe(true); // pending
    t.finishWarm();
    await settle();
    expect(t.sleep.rooms).toEqual({ asleep: [], waking: [] });
    expect(t.sleep.isAsleep('bay')).toBe(false);
    expect(t.sleep.isHidden('bay')).toBe(true);
    expect(t.sleep.isVisible('bay')).toBe(false);
    expect(t.bayOwn.layers.mask).toBe(1 << ASLEEP_LAYER);
    // Walking within 2.7 m (2.125 m from door): restored immediately with no second warm-up.
    t.sleep.judge(8, 0);
    expect(t.sleep.isHidden('bay')).toBe(false);
    expect(t.sleep.isVisible('bay')).toBe(true);
    expect(t.deps.warm).toHaveBeenCalledTimes(1);
    expect(t.bayShared.layers.mask).toBe(1);
    expect(t.bayOwn.layers.mask).toBe(1 | (1 << 3));
    expect(t.sheen.layers.mask).toBe(1);
  });

  it('a room woken anew while an earlier waking goes on is shown by the later one alone', async () => {
    const t = setup();
    const warmed: { done: () => void; wanted: () => boolean }[] = [];
    vi.mocked(t.deps.warm).mockImplementation(
      (_, wanted) => new Promise((done) => warmed.push({ done, wanted })),
    );
    t.sleep.judge(1, 0);
    t.sleep.judge(4, 0); // waking
    t.sleep.judge(0.5, 0); // asleep again
    t.sleep.judge(4, 0); // waking anew
    expect(warmed.map((w) => w.wanted())).toEqual([false, true]);
    warmed[0]?.done();
    await settle();
    expect(t.sleep.rooms).toEqual({ asleep: [], waking: ['bay'] });
    warmed[1]?.done();
    await settle();
    expect(t.sleep.isHidden('bay')).toBe(true);
    t.sleep.judge(8, 0);
    expect(t.bayShared.layers.mask).toBe(1);
  });

  it('puts it back to sleep if the player turns away while it wakes', async () => {
    // 2026-12-13: after waking for good at 6.1 m (hidden), walking within 2.7 m (x = 8) shows it.
    const t = setup();
    t.sleep.judge(1, 0);
    t.sleep.judge(4, 0);
    t.sleep.judge(0.5, 0); // 9.6 m: past sleepM
    t.finishWarm();
    await settle();
    expect(t.sleep.rooms).toEqual({ asleep: ['bay'], waking: [] });
    expect(t.bayOwn.layers.mask).toBe(1 << ASLEEP_LAYER);
    // And when it wakes for good and becomes visible, its own layers come back.
    t.sleep.judge(4, 0);
    t.finishWarm();
    await settle();
    expect(t.sleep.isHidden('bay')).toBe(true);
    t.sleep.judge(8, 0);
    expect(t.bayOwn.layers.mask).toBe(1 | (1 << 3));
  });

  it('hurries the warm-up when the door opens on a room still waking', () => {
    const t = setup();
    t.sleep.judge(1, 0);
    t.sleep.judge(4, 0);
    t.setOpen(0.2);
    t.sleep.judge(8.5, 0);
    expect(t.deps.hurry).toHaveBeenCalled();
  });

  it('keeps every room drawn with the setting off, and wakes those asleep when it is turned off', () => {
    const t = setup();
    t.sleep.judge(1, 0);
    vi.mocked(t.deps.on).mockReturnValue(false);
    t.sleep.judge(1, 0);
    expect(t.sleep.rooms.waking).toEqual(['bay']);
    expect(t.deps.warm).toHaveBeenCalledTimes(1);
  });

  it('puts what is spawned in a room asleep to sleep with it', () => {
    const t = setup();
    t.sleep.judge(1, 0);
    const late = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    t.sleep.adopt('bay', late);
    expect(late.layers.mask).toBe(1 << ASLEEP_LAYER);
    const here = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    t.sleep.adopt('lab', here);
    expect(here.layers.mask).toBe(1);
  });

  it('judges only every quarter second', () => {
    const t = setup();
    t.sleep.update(0.1, 1, 0);
    expect(t.sleep.rooms.asleep).toEqual([]);
    t.sleep.update(0.2, 1, 0);
    expect(t.sleep.rooms.asleep).toEqual(['bay']);
  });
});

describe('room sleep beside a scene being attached', () => {
  it('keeps what an object will be, not the warm-up layer it borrows, and says what it holds', async () => {
    // 2026-12-13: at 6.1 m behind a shut door, bay stays held while waking; within 2.7 m (x = 8) it is released.
    const t = setup();
    // A neighbour scene just attached: its objects pending (layer 31) while it is warmed.
    for (const o of [t.bayShared, t.bayOwn, t.sheen]) o.layers.set(31);
    t.sleep.judge(1, 0);
    expect(t.sleep.holds(t.bayOwn)).toBe(true);
    expect(t.sleep.holds(t.labMesh)).toBe(false);
    t.sleep.judge(4, 0); // waking, still behind shut door (> 2.7 m): still held off layer 0
    expect(t.sleep.holds(t.bayOwn)).toBe(true);
    t.sleep.judge(8, 0); // within 2.7 m: visible & waking, the scene's warm-up may show it
    expect(t.sleep.holds(t.bayOwn)).toBe(false);
    t.finishWarm();
    await settle();
    for (const o of [t.bayShared, t.bayOwn, t.sheen]) expect(o.layers.mask).toBe(1); // drawn
  });
});

describe('door-gated visibility (awake but hidden)', () => {
  it('hides an awake room behind a shut door without freeing GPU buffers, releasing lights', () => {
    const t = setup();
    t.sleep.judge(5, 0); // 5.125 m from door: within wakeM (7 m) so awake, > 2.7 m so hidden
    expect(t.sleep.rooms).toEqual({ asleep: [], waking: [] });
    expect(t.sleep.hiddenRooms).toEqual(['bay']);
    expect(t.sleep.isAsleep('bay')).toBe(false);
    expect(t.sleep.isHidden('bay')).toBe(true);
    expect(t.sleep.isVisible('bay')).toBe(false);
    expect(t.sleep.isVisible('lab')).toBe(true);
    for (const o of [t.bayShared, t.bayOwn, t.sheen]) expect(o.layers.mask).toBe(1 << ASLEEP_LAYER);
    expect(t.labMesh.layers.mask).toBe(1);
    // GPU buffers stay resident so the room can appear with zero upload when the door opens.
    expect([...t.disposed]).toEqual([]);
    expect(t.deps.changed).toHaveBeenCalledTimes(1); // lights released
  });

  it('shows a hidden room on the very same frame a door leaf starts to open (no warm-up)', () => {
    const t = setup();
    t.sleep.judge(5, 0); // hidden
    expect(t.sleep.isHidden('bay')).toBe(true);
    vi.mocked(t.deps.changed).mockClear();

    // Door leaf cracks open: rejudge + a single 16 ms frame (well under 0.25 s JUDGE_S).
    t.setOpen(0.05);
    t.sleep.rejudge();
    t.sleep.update(0.016, 5, 0);
    expect(t.sleep.isHidden('bay')).toBe(false);
    expect(t.sleep.isVisible('bay')).toBe(true);
    expect(t.bayShared.layers.mask).toBe(1);
    expect(t.bayOwn.layers.mask).toBe(1 | (1 << 3));
    expect(t.sheen.layers.mask).toBe(1);
    expect(t.deps.warm).not.toHaveBeenCalled();
    expect(t.deps.changed).toHaveBeenCalledTimes(1); // lights restored

    // Closes again: after 0.25 s, hidden again with buffers still kept.
    t.setOpen(0);
    t.sleep.update(0.25, 5, 0);
    expect(t.sleep.isHidden('bay')).toBe(true);
    expect([...t.disposed]).toEqual([]);

    // Opens again even without explicit rejudge(): openingIntoHidden catches it on the same 16 ms frame.
    t.setOpen(0.02);
    t.sleep.update(0.016, 5, 0);
    expect(t.sleep.isVisible('bay')).toBe(true);
    expect(t.bayOwn.layers.mask).toBe(1 | (1 << 3));
  });

  it('hidden -> asleep frees exclusive buffers while preserving saved layers and shared hidden buffers', async () => {
    // Three rooms: lab (drawn) <-> bay (hidden, shares midGeo with far) <-> far (sleeps).
    const scene = new THREE.Scene();
    const midGeo = new THREE.BoxGeometry();
    const farOwnGeo = new THREE.BoxGeometry();
    const mat = new THREE.MeshStandardMaterial();
    const labMesh = new THREE.Mesh(new THREE.BoxGeometry(), mat);
    const bayMesh = new THREE.Mesh(midGeo, mat);
    bayMesh.layers.enable(4);
    const farSharedMesh = new THREE.Mesh(midGeo, mat);
    const farOwnMesh = new THREE.Mesh(farOwnGeo, mat);
    scene.add(labMesh, bayMesh, farSharedMesh, farOwnMesh);

    const threeRooms = [
      room('lab', 0, 10, [{ wall: 'east', center: 0, width: 2, height: 2.4 }]),
      room('bay', 10.25, 20, [
        { wall: 'west', center: 0, width: 2, height: 2.4 },
        { wall: 'east', center: 0, width: 2, height: 2.4 },
      ]),
      room('far', 20.25, 30, [{ wall: 'west', center: 0, width: 2, height: 2.4 }]),
    ];
    let releaseWarm: () => void = () => undefined;
    const disposed = new Set<string>();
    midGeo.addEventListener('dispose', () => disposed.add('mid'));
    farOwnGeo.addEventListener('dispose', () => disposed.add('farOwn'));

    const sleep = new RoomSleep({
      on: () => true,
      rooms: () => threeRooms,
      closers: () => [
        { id: 'd1', x: 10.125, z: 0 },
        { id: 'd2', x: 20.125, z: 0 },
      ],
      opening: () => 0,
      roomAt: (x) => (x < 10 ? 'lab' : x < 20 ? 'bay' : 'far'),
      objectsOf: (id) =>
        id === 'lab' ? [labMesh] : id === 'bay' ? [bayMesh] : [farSharedMesh, farOwnMesh],
      scene,
      warm: () =>
        new Promise<void>((done) => {
          releaseWarm = done;
        }),
      hurry: () => releaseWarm(),
      changed: vi.fn(),
    });

    // At x = 5: bay is awake & hidden (5.125 m from d1), far is asleep (15.125 m from d2).
    // far's exclusive buffer is freed, while midGeo (shared with awake-but-hidden bay) is KEPT!
    sleep.judge(5, 0);
    expect(sleep.isHidden('bay')).toBe(true);
    expect(sleep.isAsleep('far')).toBe(true);
    expect([...disposed]).toEqual(['farOwn']);

    // Walk back to x = 0.5 (> 9 m sleepM from d1): bay transitions hidden -> asleep, freeing midGeo!
    sleep.judge(0.5, 0);
    expect(sleep.isAsleep('bay')).toBe(true);
    expect(sleep.isHidden('bay')).toBe(false);
    expect([...disposed].sort()).toEqual(['farOwn', 'mid']);

    // Walk to x = 8 (within 2.7 m): bay wakes and restores its saved custom layer mask (1 | 1<<4).
    sleep.judge(8, 0);
    releaseWarm();
    await settle();
    expect(bayMesh.layers.mask).toBe(1 | (1 << 4));
  });

  it('keeps hidden rooms out of shadow casting, adopts spawned meshes, and wakeAll shows them at once', () => {
    const t = setup();
    const spot = new THREE.SpotLight('#ffffff', 10);
    spot.castShadow = true;
    t.bayOwn.castShadow = true;
    t.labMesh.castShadow = true;
    t.deps.scene.add(spot, spot.target);
    const cache = new ShadowCache([spot]);

    t.sleep.judge(5, 0); // bay hidden on ASLEEP_LAYER
    expect(t.bayOwn.layers.mask & spot.shadow.camera.layers.mask).toBe(0);
    cache.update(t.deps.scene, 1);
    const drawnAfterHide = cache.mapsDrawn;
    // Moving a hidden caster does NOT trigger a shadow map redraw.
    t.bayOwn.position.set(15, 2, 0);
    t.bayOwn.updateMatrixWorld();
    cache.update(t.deps.scene, 2);
    expect(cache.mapsDrawn).toBe(drawnAfterHide);

    // Spawned object adopted into a hidden room goes to ASLEEP_LAYER and restores when shown.
    const late = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    t.sleep.adopt('bay', late);
    expect(late.layers.mask).toBe(1 << ASLEEP_LAYER);

    // Setting turned off: hidden room and its adopted mesh appear immediately with no warm-up.
    vi.mocked(t.deps.on).mockReturnValue(false);
    t.sleep.judge(5, 0);
    expect(t.sleep.isHidden('bay')).toBe(false);
    expect(t.bayOwn.layers.mask).toBe(1 | (1 << 3));
    expect(late.layers.mask).toBe(1);
    expect(t.deps.warm).not.toHaveBeenCalled();
  });

  it('shipped Physics wing: hides the field booth while shut (> 2.7 m), pauses darkroomGlow, shows as soon as a leaf opens', () => {
    const allRooms = (bundledContent.rooms as unknown[]).map((r) => RoomDefinitionSchema.parse(r));
    const items = new Map(
      (bundledContent.items as unknown[]).map((raw) => {
        const item = ItemDefinitionSchema.parse(raw);
        return [item.id, item] as const;
      }),
    );
    // Phase N11: the gallery, Electricity and the dark field booth behind Electricity's south door.
    const wingIds = ['physics-lab', 'phys-electricity', 'phys-field-booth'];
    const wing = allRooms.filter((r) => wingIds.includes(r.id));
    const closers = wing.flatMap((r) =>
      r.placements
        .filter((p) => items.get(p.item)?.slider)
        .map((p) => ({
          id: `${r.id}/${p.id}`,
          x: p.position[0],
          z: p.position[2],
          near: items.get(p.item)?.slider?.near,
        })),
    );
    const scene = new THREE.Scene();
    const hallMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const bayMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const darkGroup = new THREE.Group();
    const darkMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    darkGroup.add(darkMesh);
    scene.add(hallMesh, bayMesh, darkGroup);

    const glow = new DarkroomGlow(new Palette(), false);
    const materials: THREE.Material[] = [];
    glow.add(
      'phys-field-booth',
      darkGroup,
      [new THREE.Vector3(24, 3, 2), new THREE.Vector3(24, 3, 8)],
      materials,
    );
    const spark = darkGroup.children[1] as THREE.Mesh;

    const openings = new Map<string, number>();
    const sleep = new RoomSleep({
      on: () => true,
      rooms: () => wing,
      closers: () => closers,
      opening: (id) => openings.get(id) ?? 0,
      roomAt: (x, z) =>
        wing.find(
          (r) =>
            x >= r.bounds.min[0] &&
            x <= r.bounds.max[0] &&
            z >= r.bounds.min[2] &&
            z <= r.bounds.max[2],
        )?.id ?? null,
      objectsOf: (id) =>
        id === 'phys-electricity' ? [hallMesh] : id === 'physics-lab' ? [bayMesh] : [darkGroup],
      scene,
      warm: vi.fn(() => Promise.resolve()),
      hurry: vi.fn(),
      changed: vi.fn(),
    });

    // The booth's door is at x = −2.75, z = 14.375. Stand 5 m north of it in Electricity (z 9.375).
    sleep.judge(-2.75, 9.375);
    expect(sleep.isVisible('phys-electricity')).toBe(true);
    expect(sleep.isVisible('physics-lab')).toBe(false); // the gallery: behind a shut door 8.7 m off
    expect(sleep.isAsleep('phys-field-booth')).toBe(false); // within wakeM (7 m): awake!
    expect(sleep.isHidden('phys-field-booth')).toBe(true); // shut & > 2.7 m: hidden!
    expect(sleep.isVisible('phys-field-booth')).toBe(false);
    expect(darkMesh.layers.mask).toBe(1 << ASLEEP_LAYER);
    expect(spark.layers.mask).toBe(1 << ASLEEP_LAYER);

    // DarkroomGlow follows visibility: holds still while hidden behind shut doors.
    const startPos = spark.position.toArray();
    glow.update(1, (id) => sleep.isVisible(id));
    expect(spark.position.toArray()).toEqual(startPos);

    // As soon as a single leaf of its door opens (> 0), the booth appears on that very frame (16 ms).
    const firstLeaf = closers.find((c) => c.id.includes('/door-booth-'))!.id;
    openings.set(firstLeaf, 0.05);
    sleep.rejudge();
    sleep.update(0.016, -2.75, 9.375);
    expect(sleep.isVisible('phys-field-booth')).toBe(true);
    expect(sleep.isHidden('phys-field-booth')).toBe(false);
    expect(darkMesh.layers.mask).toBe(1);
    expect(spark.layers.mask).toBe(1);

    // DarkroomGlow advances again once visible.
    glow.update(1, (id) => sleep.isVisible(id));
    expect(spark.position.z).toBeCloseTo(4.4, 9);
  });
});

// 2026-12-14 (N11 round 4): a room not drawn also leaves three's per-frame walk (outOfWalk.ts):
// its matrices are not updated nor its objects walked for the render lists while it is asleep or
// hidden; it is back as its warm-up starts (the warm-up draws it) or on the very frame it is shown.
describe("rooms not drawn out of three's walk", () => {
  it('asleep or hidden: out; waking or shown: back at once; what spawns there goes with it', async () => {
    const t = setup();
    const walk = new OutOfWalk();
    const sleep = new RoomSleep({ ...t.deps, walk });
    sleep.judge(1, 0); // 9 m from the door: asleep
    expect(walk.has(t.bayShared) && walk.has(t.bayOwn)).toBe(true);
    expect(walk.has(t.labMesh)).toBe(false);
    // Its buffers freed as before: the graph is whole outside a frame's draw.
    expect([...t.disposed]).toEqual(['own']);
    sleep.judge(4, 0); // within wakeM: waking, in the walk for its warm-up
    expect(walk.has(t.bayOwn) || walk.has(t.bayShared)).toBe(false);
    t.finishWarm();
    await settle(); // warm, behind the shut door: hidden
    expect(sleep.isHidden('bay')).toBe(true);
    expect(walk.has(t.bayOwn) && walk.has(t.bayShared)).toBe(true);
    sleep.judge(8, 0); // 2.1 m from the door: shown on this frame
    expect(sleep.isVisible('bay')).toBe(true);
    expect(walk.size).toBe(0);
    sleep.judge(4, 0); // hidden again
    expect(walk.has(t.bayOwn)).toBe(true);
    const spawned = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    t.deps.scene.add(spawned);
    sleep.adopt('bay', spawned);
    expect(walk.has(spawned)).toBe(true);
    expect(spawned.layers.mask).toBe(1 << ASLEEP_LAYER);
    sleep.forget(['bay']); // its scene freed: nothing left out
    expect(walk.size).toBe(0);
  });

  it('the frame draws the rooms drawn; a hidden one comes back on the frame its leaf opens', () => {
    const t = setup();
    const walk = new OutOfWalk();
    const sleep = new RoomSleep({ ...t.deps, walk });
    sleep.judge(5, 0); // hidden
    const drawn = () => {
      walk.begin();
      const out: THREE.Object3D[] = [];
      t.deps.scene.traverseVisible((o) => out.push(o));
      walk.end();
      return out;
    };
    expect(drawn()).not.toContain(t.bayOwn);
    expect(drawn()).not.toContain(t.sheen);
    expect(drawn()).toContain(t.labMesh);
    t.setOpen(0.05);
    sleep.update(0.016, 5, 0); // the leaf starts to open: judged on this very frame
    expect(drawn()).toContain(t.bayOwn);
    expect(drawn()).toContain(t.sheen);
  });
});
