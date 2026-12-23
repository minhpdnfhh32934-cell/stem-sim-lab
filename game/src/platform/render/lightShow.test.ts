import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Disposables } from '../../core/EventBus';
import { bootTestGame, placePlayer } from '../../game/testing';
import { AWAY_M, HOLD_S, PREPARE_M } from '../../gameplay/door/DoorSystem';
import type { GraphicsQuality } from '../../persistence/settings';
import { RoomDefinitionSchema } from '../../world/definitions';
import { DUST, LightShow, type ShowSpec } from './lightShow';
import { SHOW } from './lightShowTimeline';
import type { RoomLightPool } from './roomLights';
import { WorldRenderer } from './WorldRenderer';

// The lights-on show through the renderer's own code, without WebGL (as quality.test.ts): it
// always plays in full — no key, click or touch skips it, pausing or hiding the tab holds it in
// place rather than throwing it away, and the door it opened through stays open while the player
// watches from near it (owner, N11 2026-12-14). However it ends — run out or cut by leaving play,
// a quality change, or walking away so its door shuts — every material, light and ambient is
// exactly as in a room never darkened, and its drawing is gone.

/** The private parts of WorldRenderer read here. */
interface View {
  readonly subscriptions: Disposables;
  assemble(): void;
  followScenes(s: Disposables): void;
  followEntities(s: Disposables): void;
  environmentMap: () => THREE.Texture | null;
  readonly scene: THREE.Scene;
  readonly hemisphere: THREE.Light;
  readonly sun: THREE.Light;
  readonly fill: THREE.Light;
  readonly roomLights: RoomLightPool;
  update(dt: number): void;
  devShowStart(): string;
  devShowFreeze(t: number | null): void;
  readonly devShowTime: number | null;
}

const cleanup: (() => void)[] = [];
let hidden = false;
beforeEach(() => {
  hidden = false;
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => null }),
    get hidden() {
      return hidden;
    },
  });
});
afterEach(() => {
  for (const done of cleanup.splice(0)) done();
  vi.unstubAllGlobals();
});

/** The presets that play the show (quality.ts `lightShow`): each case runs at each of them. */
const SHOWN: readonly GraphicsQuality[] = ['high'];

async function lab(quality: GraphicsQuality = 'high') {
  const { game } = await bootTestGame({});
  game.setGraphicsQuality(quality);
  await game.newGame('researcher-male');
  const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
  const view = renderer as unknown as View;
  const room = new THREE.Texture();
  view.environmentMap = () => room;
  view.assemble();
  view.followScenes(view.subscriptions);
  view.followEntities(view.subscriptions);
  cleanup.push(() => {
    renderer.dispose();
    game.dispose();
  });
  await game.scenes.load('physics-lab');
  // Track any page listeners the show might try to attach (it should attach none: no input skip).
  const listeners = new Map<string, Set<(event: object) => void>>();
  vi.stubGlobal('window', {
    addEventListener: (type: string, listener: (event: object) => void) => {
      let set = listeners.get(type);
      if (!set) listeners.set(type, (set = new Set()));
      set.add(listener);
    },
    removeEventListener: (type: string, listener: (event: object) => void) =>
      listeners.get(type)?.delete(listener),
  });
  /** Fires a page input event (keydown, pointerdown, touchstart) to any listener registered on window. */
  const fire = (type: 'keydown' | 'pointerdown' | 'touchstart', event: object = {}) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };
  for (let i = 0; i < 3; i++) view.update(1 / 60);
  return { game, view, fire, listeners };
}

/**
 * What is drawn and how it is lit: each object's materials and their lighting, lights, ambient. A
 * decor batch is known by its name, in no order: a change of preset may draw decor the other way
 * (decorBatches.ts DecorMode, N11 Tier 2, 2026-12-13), its meshes then made again.
 */
function drawn(view: View) {
  // A decor mesh, or a pass of one (a glass's sheen): by the names down to it.
  const decorPath = (o: THREE.Object3D): string | null => {
    for (let at: THREE.Object3D | null = o; at; at = at.parent) {
      if (!/^(batch|decor|part):/.test(at.name)) continue;
      const names: string[] = [];
      for (let up: THREE.Object3D | null = o; up && up !== at.parent; up = up.parent) {
        names.unshift(up.name);
      }
      return names.join('>');
    }
    return null;
  };
  const materials: string[] = [];
  view.scene.traverse((o) => {
    const m = (o as Partial<THREE.Mesh>).material;
    if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) {
      const s = x as Partial<THREE.MeshStandardMaterial>;
      materials.push(
        [
          decorPath(o) ?? o.uuid,
          x.uuid,
          s.emissive?.getHexString() ?? '',
          s.emissiveIntensity ?? '',
          s.aoMap?.uuid ?? '-',
          s.aoMapIntensity ?? '',
          x.version,
        ].join(' '),
      );
    }
  });
  return {
    materials: materials.sort(),
    objects: materials.length,
    lights: view.roomLights.slots.map((l) => l.intensity),
    ambient: [
      view.hemisphere.intensity,
      view.sun.intensity,
      view.fill.intensity,
      view.scene.environmentIntensity,
    ],
  };
}

describe('the lights-on show leaves the room exactly as lit', () => {
  it.each(SHOWN)(
    'darkens the room by copies and intensities, and gives all back however it ends (%s)',
    async (quality) => {
      const { game, view } = await lab(quality);
      const before = drawn(view);
      const start = () => {
        const id = view.devShowStart();
        expect(id).toMatch(/^[a-z0-9-]+$/); // a room, not a reason
        view.update(1 / 60);
      };

      // Held dark at 2 s: its materials drawn by darkened copies, its lights out, more objects drawn.
      start();
      view.devShowFreeze(2);
      view.update(1 / 60);
      expect(view.devShowTime).toBe(2);
      const dark = drawn(view);
      expect(dark.materials).not.toEqual(before.materials);
      expect(dark.objects).toBeGreaterThan(before.objects); // the show's own draws
      expect(dark.lights.filter((l) => l > 0).length).toBeLessThan(
        before.lights.filter((l) => l > 0).length,
      );

      // Run out to its end.
      view.devShowFreeze(null);
      for (let t = 2; t < SHOW.end + 0.5; t += 0.1) view.update(0.1);
      expect(view.devShowTime).toBeNull();
      view.update(1 / 60);
      expect(drawn(view)).toEqual(before);

      // Cut by leaving play (session phase no longer 'playing').
      start();
      view.devShowFreeze(SHOW.rampAt + 0.5);
      view.update(1 / 60);
      game.state.session.phase = 'menu';
      view.update(1 / 60);
      game.state.session.phase = 'playing';
      view.update(1 / 60);
      expect(view.devShowTime).toBeNull();
      expect(drawn(view)).toEqual(before);
    },
  );

  it.each(SHOWN)(
    'never skips or fast-forwards on keys, mouse buttons or touches (owner, N11 2026-12-14) (%s)',
    async (quality) => {
      const { game, view, fire, listeners } = await lab(quality);
      const before = drawn(view);
      const sounds: string[] = [];
      const off = game.events.subscribe('LightShowSound', ({ sound }) => sounds.push(sound));
      view.devShowStart();
      view.update(1 / 60);
      expect(listeners.get('keydown')?.size ?? 0).toBe(0);
      expect(listeners.get('pointerdown')?.size ?? 0).toBe(0);
      expect(listeners.get('touchstart')?.size ?? 0).toBe(0);

      const dt = 1 / 60;
      const beforeKey = view.devShowTime!;
      fire('keydown', { code: 'KeyE' });
      view.update(dt);
      expect(view.devShowTime).toBeCloseTo(beforeKey + dt, 6);

      const beforePointer = view.devShowTime!;
      fire('pointerdown', { button: 0 });
      view.update(dt);
      expect(view.devShowTime).toBeCloseTo(beforePointer + dt, 6);

      const beforeTouch = view.devShowTime!;
      fire('touchstart', {});
      view.update(dt);
      expect(view.devShowTime).toBeCloseTo(beforeTouch + dt, 6);
      expect(sounds).not.toContain('over');

      // Mid-ramp too: still no skip, runs out cleanly to its end.
      for (let t = 0; t < SHOW.rampAt + 0.5; t += 0.1) view.update(0.1);
      const midRamp = view.devShowTime!;
      expect(midRamp).toBeGreaterThan(SHOW.rampAt);
      fire('keydown', { code: 'KeyX' });
      fire('pointerdown', { button: 0 });
      fire('touchstart', {});
      view.update(dt);
      expect(view.devShowTime).toBeCloseTo(midRamp + dt, 6);

      for (let t = midRamp; t < SHOW.end + 0.5; t += 0.1) view.update(0.1);
      expect(view.devShowTime).toBeNull();
      expect(drawn(view)).toEqual(before);
      expect(sounds).toContain('over');
      off();
    },
  );

  it.each(SHOWN)(
    'holds in place when paused or when the tab is hidden, then resumes and finishes (%s)',
    async (quality) => {
      const { game, view } = await lab(quality);
      const before = drawn(view);
      const sounds: string[] = [];
      const off = game.events.subscribe('LightShowSound', ({ sound }) => sounds.push(sound));

      view.devShowStart();
      for (let i = 0; i < 20; i++) view.update(0.1); // t ≈ 2.0 s
      const atPause = view.devShowTime!;
      expect(atPause).toBeCloseTo(2.0, 5);
      sounds.length = 0;

      // Paused: hum stops (`over`), time freezes, no new beats fire while paused.
      game.pause();
      expect(sounds).toEqual(['over']);
      sounds.length = 0;
      for (let i = 0; i < 10; i++) view.update(0.1);
      expect(view.devShowTime).toBe(atPause);
      expect(sounds).toEqual([]);

      // Unpaused: resumes from the exact moment it stopped.
      game.resume();
      view.update(0.1);
      expect(view.devShowTime).toBeCloseTo(atPause + 0.1, 5);

      // Hidden tab: holds where it is without advancing or firing beats.
      const atHidden = view.devShowTime!;
      sounds.length = 0;
      hidden = true;
      for (let i = 0; i < 10; i++) view.update(0.1);
      expect(view.devShowTime).toBe(atHidden);
      expect(sounds).toEqual([]);

      // Visible again: resumes and finishes in full, restoring the room.
      hidden = false;
      view.update(0.1);
      expect(view.devShowTime).toBeCloseTo(atHidden + 0.1, 5);
      for (let t = atHidden; t < SHOW.end + 0.5; t += 0.1) view.update(0.1);
      expect(view.devShowTime).toBeNull();
      expect(drawn(view)).toEqual(before);
      off();
    },
  );

  it('holds its walk-through door open while the player watches near it, and releases it at the end', async () => {
    const { game } = await bootTestGame({});
    game.setGraphicsQuality('high');
    await game.newGame('researcher-male');
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    const view = renderer as unknown as View;
    const room = new THREE.Texture();
    view.environmentMap = () => room;
    view.assemble();
    view.followScenes(view.subscriptions);
    view.followEntities(view.subscriptions);
    cleanup.push(() => {
      renderer.dispose();
      game.dispose();
    });
    await game.scenes.load('simlab-hub');
    await game.scenes.attach('physics-lab');

    const leaf = game.world.entity('simlab-hub/door-physics')!;
    const [dx, , dz] = leaf.pose.position;
    // Stand in the hub west of the east-wall door: farther than AWAY_M (2 m), within PREPARE_M (5 m).
    const watchPos: [number, number, number] = [dx - (AWAY_M + 0.5), 0, dz];
    expect(Math.hypot(watchPos[0] - dx, watchPos[2] - dz)).toBeGreaterThan(AWAY_M);
    expect(Math.hypot(watchPos[0] - dx, watchPos[2] - dz)).toBeLessThan(PREPARE_M);
    placePlayer(game, watchPos);
    for (let i = 0; i < 3; i++) view.update(1 / 60);

    // Open the door to the physics lab: the show starts and holds the door open.
    game.events.publish('DoorRequested', { entityId: 'simlab-hub/door-physics' });
    expect(view.devShowTime).not.toBeNull();

    // Advance past open time + HOLD_S + almost the whole 8.6 s show: door stays open and show runs.
    const dt = 1 / 60;
    const steps = Math.ceil((SHOW.end - 0.5) / dt);
    for (let i = 0; i < steps; i++) {
      game.doors.update(dt);
      view.update(dt);
    }
    expect(game.doors.state('simlab-hub/door-physics')).toBe('open');
    expect(view.devShowTime).not.toBeNull();

    // Finish the show: the door hold is released, and after HOLD_S the door closes normally.
    for (let i = 0; i < Math.ceil(1.0 / dt); i++) {
      game.doors.update(dt);
      view.update(dt);
    }
    expect(view.devShowTime).toBeNull();
    for (let i = 0; i < Math.ceil((HOLD_S + 0.2) / dt); i++) {
      game.doors.update(dt);
    }
    expect(['closing', 'closed']).toContain(game.doors.state('simlab-hub/door-physics'));
  });

  it('cuts the show cleanly if the player truly walks away past PREPARE_M and the door shuts', async () => {
    const { game } = await bootTestGame({});
    game.setGraphicsQuality('high');
    await game.newGame('researcher-male');
    const renderer = new WorldRenderer({} as HTMLElement, game, {} as HTMLCanvasElement);
    const view = renderer as unknown as View;
    const room = new THREE.Texture();
    view.environmentMap = () => room;
    view.assemble();
    view.followScenes(view.subscriptions);
    view.followEntities(view.subscriptions);
    cleanup.push(() => {
      renderer.dispose();
      game.dispose();
    });
    await game.scenes.load('simlab-hub');
    await game.scenes.attach('physics-lab');

    const leaf = game.world.entity('simlab-hub/door-physics')!;
    const [dx, , dz] = leaf.pose.position;
    placePlayer(game, [dx - 1.5, 0, dz]);
    for (let i = 0; i < 3; i++) view.update(1 / 60);

    game.events.publish('DoorRequested', { entityId: 'simlab-hub/door-physics' });
    expect(view.devShowTime).not.toBeNull();

    // Walk away beyond PREPARE_M: the door shuts after opening + HOLD_S, cutting the show.
    placePlayer(game, [dx - (PREPARE_M + 1.5), 0, dz]);
    const dt = 1 / 60;
    for (let i = 0; i < Math.ceil(4 / dt); i++) {
      game.doors.update(dt);
      view.update(dt);
    }
    expect(view.devShowTime).toBeNull();
    expect(['closing', 'closed']).toContain(game.doors.state('simlab-hub/door-physics'));
  });

  it.each(SHOWN)(
    'held at its end, is over: the room as never darkened, none of its drawing left (%s)',
    async (quality) => {
      const { view } = await lab(quality);
      const before = drawn(view);
      expect(view.devShowStart()).toMatch(/^[a-z0-9-]+$/);
      view.devShowFreeze(SHOW.end);
      view.update(1 / 60);
      expect(view.devShowTime).toBeNull();
      expect(drawn(view)).toEqual(before);
      expect(view.scene.getObjectByName('light-show')?.children).toHaveLength(0);
    },
  );

  // Any change of preset cuts it (GraphicsQualityChanged); Medium and Low have none.
  it('is cut by any change of preset, the room lit as the new preset lights it', async () => {
    const { game, view } = await lab();
    for (const [from, to] of [['high', 'medium']] as const) {
      game.setGraphicsQuality(to);
      view.update(1 / 60);
      const lit = drawn(view); // the room as the new preset lights it
      game.setGraphicsQuality(from);
      view.update(1 / 60);
      expect(view.devShowStart(), from).toMatch(/^[a-z0-9-]+$/);
      view.devShowFreeze(2);
      view.update(1 / 60);
      expect(view.devShowTime, from).toBe(2);
      game.setGraphicsQuality(to);
      view.update(1 / 60);
      expect(view.devShowTime, `${from} → ${to}`).toBeNull();
      expect(drawn(view), `${from} → ${to}`).toEqual(lit);
    }
  });

  it('plays at High only: nothing at Medium or Low', async () => {
    const { game, view } = await lab();
    for (const quality of ['low', 'medium', 'high'] as const) {
      game.setGraphicsQuality(quality);
      view.update(1 / 60);
      const shown = view.devShowStart();
      if (SHOWN.includes(quality)) expect(shown, quality).toMatch(/^[a-z0-9-]+$/);
      else expect(shown, quality).toMatch(/^not drawn here/);
      view.devShowFreeze(SHOW.end); // over: the next preset starts from the lit room
      view.update(1 / 60);
      expect(view.devShowTime, quality).toBeNull();
    }
  });
});

function sampleShowSpec(): ShowSpec {
  const room = RoomDefinitionSchema.parse({
    id: 'dust-test-lab',
    displayName: 'Dust Test Lab',
    bounds: { min: [0, 0, 0], max: [8, 3.6, 6] },
    openings: [{ wall: 'west', center: 3, width: 1.4, height: 2.3 }],
  });
  return {
    room,
    door: [0, 0, 3],
    furnishings: [
      new THREE.Box3(new THREE.Vector3(2, 0, 1), new THREE.Vector3(4, 1, 2.2)),
      new THREE.Box3(new THREE.Vector3(5, 0, 3.5), new THREE.Vector3(7, 1.2, 5)),
    ],
    fixtures: [
      new THREE.Box3(new THREE.Vector3(1.5, 3.4, 2.5), new THREE.Vector3(2.5, 3.5, 3.5)),
      new THREE.Box3(new THREE.Vector3(5.5, 3.4, 2.5), new THREE.Vector3(6.5, 3.5, 3.5)),
    ],
  };
}

function pointsOf(parent: THREE.Object3D): THREE.Points {
  const found: THREE.Points[] = [];
  parent.traverse((o) => {
    if (o instanceof THREE.Points) found.push(o as THREE.Points);
  });
  expect(found).toHaveLength(1);
  return found[0]!;
}

describe('animated dust motes in the point pool', () => {
  it('populates the dust attributes with the expected count, ranges, draft and bokeh mix', () => {
    const root = new THREE.Group();
    const show = new LightShow(root);
    const spec = sampleShowSpec();
    show.start(spec);

    const pts = pointsOf(root);
    const g = pts.geometry;
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const life = g.getAttribute('aLife') as THREE.BufferAttribute;
    const dust = g.getAttribute('aDust') as THREE.BufferAttribute;
    const look = g.getAttribute('aDustLook') as THREE.BufferAttribute;

    expect(dust).toBeDefined();
    expect(look).toBeDefined();
    expect(dust.itemSize).toBe(4);
    expect(look.itemSize).toBe(4);
    expect(dust.count).toBe(pos.count);
    expect(look.count).toBe(pos.count);

    let dustCount = 0;
    let tinyCount = 0;
    let bokehCount = 0;
    let tinySizeSum = 0;
    let bokehSizeSum = 0;
    let nearDraftSum = 0;
    let nearDraftN = 0;
    let farDraftSum = 0;
    let farDraftN = 0;

    for (let i = 0; i < life.count; i++) {
      if (life.getZ(i) !== 2) continue;
      dustCount++;
      const phase = dust.getX(i);
      const speed = dust.getY(i);
      const amp = dust.getZ(i);
      const draft = dust.getW(i);
      const size = look.getX(i);
      const bokeh = look.getY(i);
      const twinklePhase = look.getZ(i);
      const rowOn = look.getW(i);

      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThanOrEqual(Math.PI * 2);
      expect(speed).toBeGreaterThanOrEqual(0.02);
      expect(speed).toBeLessThanOrEqual(0.08);
      expect(amp).toBeGreaterThanOrEqual(0.05);
      expect(amp).toBeLessThanOrEqual(0.11);
      expect(draft).toBeGreaterThanOrEqual(0);
      expect(draft).toBeLessThanOrEqual(1);
      expect(twinklePhase).toBeGreaterThanOrEqual(0);
      expect(twinklePhase).toBeLessThanOrEqual(Math.PI * 2);
      expect(rowOn).toBeGreaterThanOrEqual(SHOW.ceilingAt);

      if (bokeh > 0) {
        bokehCount++;
        bokehSizeSum += size;
      } else {
        tinyCount++;
        tinySizeSum += size;
      }

      const depth = show.depthOf(pos.getX(i), pos.getZ(i));
      const lateral = Math.abs(pos.getZ(i) - 3);
      if (depth < 1.8 && lateral < 1.2) {
        nearDraftSum += draft;
        nearDraftN++;
      } else if (depth > 5.5) {
        farDraftSum += draft;
        farDraftN++;
      }
    }

    expect(dustCount).toBe(DUST);
    expect(tinyCount).toBeGreaterThan(bokehCount);
    expect(bokehCount).toBeGreaterThan(10);
    expect(bokehSizeSum / bokehCount).toBeGreaterThan(tinySizeSum / tinyCount);
    expect(nearDraftN).toBeGreaterThan(0);
    expect(farDraftN).toBeGreaterThan(0);
    expect(nearDraftSum / nearDraftN).toBeGreaterThan((farDraftSum / farDraftN) * 5);

    show.dispose();
  });

  it('advances uTime with update(dt) and holds uTime and uDust steady under freeze', () => {
    const root = new THREE.Group();
    const show = new LightShow(root);
    show.start(sampleShowSpec());

    const mat = pointsOf(root).material as THREE.ShaderMaterial;
    const u = mat.uniforms as Record<string, THREE.IUniform>;
    expect(u.uTime?.value).toBe(0);
    expect(u.uDust?.value).toBe(0);

    show.update(0.05);
    expect(u.uTime?.value).toBeCloseTo(0.05, 6);
    show.update(0.05);
    expect(u.uTime?.value).toBeCloseTo(0.1, 6);

    const heldAt = SHOW.dustAt + 0.9;
    show.freeze(heldAt);
    show.update(0.05);
    const heldDust = u.uDust?.value as number;
    expect(u.uTime?.value).toBeCloseTo(heldAt, 6);
    expect(heldDust).toBeGreaterThan(0);

    for (let i = 0; i < 10; i++) show.update(0.05);
    expect(u.uTime?.value).toBeCloseTo(heldAt, 6);
    expect(u.uDust?.value).toBe(heldDust);

    show.freeze(null);
    show.update(0.05);
    expect(u.uTime?.value).toBeCloseTo(heldAt + 0.05, 6);

    show.dispose();
  });

  it('is a pure deterministic function of t with no CPU buffer updates per frame', () => {
    const spec = sampleShowSpec();
    const targetT = 6.5;

    // Run A: advance frame by frame from 0 to targetT.
    const rootA = new THREE.Group();
    const showA = new LightShow(rootA);
    showA.start(spec);
    const ptsA = pointsOf(rootA);
    const initialPos = new Float32Array(
      (ptsA.geometry.getAttribute('position') as THREE.BufferAttribute).array,
    );
    const initialDust = new Float32Array(
      (ptsA.geometry.getAttribute('aDust') as THREE.BufferAttribute).array,
    );
    for (let i = 0; i < 130; i++) showA.update(0.05);
    const matA = ptsA.material as THREE.ShaderMaterial;
    const uA = matA.uniforms as Record<string, THREE.IUniform>;

    // Buffers never mutate or re-upload on the CPU across update(dt).
    for (const name of ['position', 'aVel', 'aLife', 'aDust', 'aDustLook'] as const) {
      expect((ptsA.geometry.getAttribute(name) as THREE.BufferAttribute).version).toBe(0);
    }
    expect((ptsA.geometry.getAttribute('position') as THREE.BufferAttribute).array).toEqual(
      initialPos,
    );
    expect((ptsA.geometry.getAttribute('aDust') as THREE.BufferAttribute).array).toEqual(
      initialDust,
    );

    // Run B: overshoot to 8.0 s, then rewind via freeze(targetT).
    const rootB = new THREE.Group();
    const showB = new LightShow(rootB);
    showB.start(spec);
    showB.freeze(8.0);
    showB.update(0.05);
    showB.freeze(targetT);
    showB.update(0.05);
    const ptsB = pointsOf(rootB);
    const matB = ptsB.material as THREE.ShaderMaterial;
    const uB = matB.uniforms as Record<string, THREE.IUniform>;

    expect(uA.uTime?.value).toBeCloseTo(uB.uTime?.value as number, 5);
    expect(uA.uDust?.value).toBeCloseTo(uB.uDust?.value as number, 5);
    expect((uA.uAxis?.value as THREE.Vector3).toArray()).toEqual(
      (uB.uAxis?.value as THREE.Vector3).toArray(),
    );
    for (const name of ['position', 'aVel', 'aLife', 'aDust', 'aDustLook'] as const) {
      expect((ptsA.geometry.getAttribute(name) as THREE.BufferAttribute).array).toEqual(
        (ptsB.geometry.getAttribute(name) as THREE.BufferAttribute).array,
      );
    }

    showA.dispose();
    showB.dispose();
  });

  it('reuses the pre-compiled stand-in materials and creates no new materials per show', () => {
    const root = new THREE.Group();
    const show = new LightShow(root);
    const standInMaterials = new Set(
      show.standIns().map((obj) => (obj as THREE.Mesh | THREE.Points).material),
    );
    expect(standInMaterials.size).toBe(4);

    const spec = sampleShowSpec();
    show.start(spec);
    const firstMaterials: THREE.Material[] = [];
    root.traverse((o) => {
      const m = (o as Partial<THREE.Mesh>).material;
      if (m && !Array.isArray(m)) {
        expect(standInMaterials.has(m)).toBe(true);
        firstMaterials.push(m);
      }
    });
    const firstPointsMat = pointsOf(root).material;

    show.clear();
    show.start(spec);
    const secondMaterials: THREE.Material[] = [];
    root.traverse((o) => {
      const m = (o as Partial<THREE.Mesh>).material;
      if (m && !Array.isArray(m)) {
        expect(standInMaterials.has(m)).toBe(true);
        secondMaterials.push(m);
      }
    });
    expect(pointsOf(root).material).toBe(firstPointsMat);
    expect(secondMaterials).toEqual(firstMaterials);

    show.dispose();
  });

  // N11 wing entry (2026-12-14): three keys a program on which of these attributes its geometry
  // has (position among them). Stand-ins that differed compiled programs the show never used, and
  // its own four linked in the frame its door opened.
  it('compiles its stand-ins with the attributes that key a program, as the show draws them', () => {
    const KEYED = ['position', 'normal', 'color', 'uv', 'uv1', 'uv2', 'uv3', 'tangent'];
    const keyOf = (o: THREE.Object3D) => {
      const g = (o as THREE.Mesh).geometry;
      return KEYED.filter((name) => g.hasAttribute(name)).join(',');
    };
    const root = new THREE.Group();
    const show = new LightShow(root);
    const standIn = new Map(
      show.standIns().map((o) => [(o as THREE.Mesh).material as THREE.Material, keyOf(o)]),
    );
    show.start(sampleShowSpec());
    let drawn = 0;
    root.traverse((o) => {
      const m = (o as Partial<THREE.Mesh>).material;
      if (!m || Array.isArray(m)) return;
      drawn++;
      expect(keyOf(o), m.type).toBe(standIn.get(m));
    });
    expect(drawn).toBe(4);
    show.dispose();
  });
});
