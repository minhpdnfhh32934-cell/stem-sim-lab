import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { bootTestGame } from '../../game/testing';
import { SELF_LAYER } from './body/BodyModel';
import { type GlassSpec, Mirrors, reflectedOffset, screenRect } from './mirrors';
import { QUALITY } from './quality';

const reflectors = (mirrors: Mirrors) =>
  mirrors.group.children.filter((o) => (o as { isReflector?: boolean }).isReflector);

async function preparationRoom() {
  const { game } = await bootTestGame();
  await game.newGame('researcher-female'); // the preparation room
  const mirror = game.world.entity('preparation-room/mirror');
  if (!mirror) throw new Error('no mirror in the preparation room');
  return { game, mirror };
}

describe('mirrors (Phase H-1)', () => {
  it('reflect at the preset’s scale: Medium and up whole, Low none', () => {
    expect([QUALITY.low.mirrorScale, QUALITY.medium.mirrorScale, QUALITY.high.mirrorScale]).toEqual(
      [0, 1, 1],
    );
  });

  it('lay a reflection over the glass, facing the room, that sees the whole body', async () => {
    const { game, mirror } = await preparationRoom();
    const hands = new THREE.Group();
    const mirrors = new Mirrors(hands);
    mirrors.add(mirror);
    expect(reflectors(mirrors)).toHaveLength(0); // no scale yet (Low): the glass alone
    mirrors.setScale(1, 1600, 900);
    const [reflector] = reflectors(mirrors);
    if (!reflector) throw new Error('no reflection');
    // On the west wall (x −3), its glass 1.5 cm proud of it, facing east into the room.
    const at = reflector.getWorldPosition(new THREE.Vector3());
    expect(at.x).toBeCloseTo(-3 + 0.03 - 0.004 + 0.0005, 4);
    expect(at.y).toBeCloseTo(0.15 + 0.8, 6);
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(
      reflector.getWorldQuaternion(new THREE.Quaternion()),
    );
    expect(facing.x).toBeCloseTo(1, 4);
    const camera = new THREE.PerspectiveCamera();
    const reflection = (
      reflector as unknown as { getReflectionCamera(c: THREE.Camera): THREE.Camera }
    ).getReflectionCamera(camera);
    expect(reflection.layers.isEnabled(0)).toBe(true);
    expect(reflection.layers.isEnabled(SELF_LAYER)).toBe(true); // the head and arms
    // Out of range it is not drawn; near, it is.
    mirrors.update(new THREE.Vector3(2.5, 1.6, 0));
    expect(reflector.visible).toBe(true);
    mirrors.update(new THREE.Vector3(10, 1.6, 0));
    expect(reflector.visible).toBe(false);
    // Off (Low) and removed: nothing left.
    mirrors.setScale(0, 1600, 900);
    expect(reflectors(mirrors)).toHaveLength(0);
    mirrors.setScale(0.5, 1600, 900);
    expect(reflectors(mirrors)).toHaveLength(1);
    mirrors.remove(mirror.id);
    expect(reflectors(mirrors)).toHaveLength(0);
    mirrors.dispose();
    game.dispose();
  });

  it('give another device’s glass the crop and what to hide (the removed WebGPU path)', async () => {
    const { game, mirror } = await preparationRoom();
    const hands = new THREE.Group();
    const mirrors = new Mirrors(hands);
    mirrors.add(mirror);
    mirrors.setScale(1, 1600, 900);
    const specs: GlassSpec[] = [];
    mirrors.useGlass((geometry, s) => {
      specs.push(s);
      return Object.assign(new THREE.Mesh(geometry), { dispose: () => undefined });
    });
    expect(reflectors(mirrors)).toHaveLength(0); // the device's glass, not WebGL's Reflector
    expect(mirrors.group.children).toHaveLength(1);
    const [spec] = specs;
    if (!spec) throw new Error('no glass made');
    // Seen from the room, the glass's part of the view (mirrored) and a camera seeing the body.
    const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 50);
    camera.position.set(0, 1.6, 0.5);
    camera.lookAt(-3, 1.2, 0.3);
    camera.updateMatrixWorld();
    mirrors.group.updateMatrixWorld(true);
    const seen = spec.view(camera);
    expect(seen.camera).not.toBe(camera);
    expect(seen.camera.layers.isEnabled(SELF_LAYER)).toBe(true);
    const [x, y, w, h] = seen.part;
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThan(1);
    expect(x + w).toBeLessThanOrEqual(1);
    expect(y + h).toBeLessThanOrEqual(1);
    // TRAA jitters the frame’s camera by a view offset: still cropped (to a pixel), seeing the head.
    camera.setViewOffset(1600, 900, 0.3, -0.2, 1600, 900);
    const jittered = spec.view(camera);
    expect(jittered.camera).not.toBe(camera);
    expect(jittered.camera.layers.isEnabled(SELF_LAYER)).toBe(true);
    [x, y, w, h].forEach((v, i) => expect(jittered.part[i]).toBeCloseTo(v, 2));
    camera.clearViewOffset();
    spec.hide(true);
    expect([hands.visible, mirrors.group.visible]).toEqual([false, false]);
    spec.hide(false);
    expect([hands.visible, mirrors.group.visible]).toEqual([true, true]);
    mirrors.useGlass(null); // back to WebGL
    expect(reflectors(mirrors)).toHaveLength(1);
    mirrors.dispose();
    game.dispose();
  });

  it('draw a reflection for the glass’s own part of the view, never past its edges', () => {
    const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 50);
    camera.position.set(0, 1.6, 2);
    camera.updateMatrixWorld();
    const vp = new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    // A 0.5 × 1.2 m glass straight ahead: a narrow, tall rectangle in the middle of the view.
    const glass = [
      [-0.25, 1, 0],
      [0.25, 1, 0],
      [-0.25, 2.2, 0],
      [0.25, 2.2, 0],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const rect = screenRect(glass, vp, 1920, 1080)!;
    expect(rect.x + rect.w / 2).toBeCloseTo(960, -1);
    expect(rect.w).toBeLessThan(1920 / 3);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y + rect.h).toBeLessThanOrEqual(1080);
    // A corner behind the eye, or a glass filling the view: the whole view instead.
    const behind = glass.map((p) => p.clone().setZ(p.z + (p.x < 0 ? 3 : 0)));
    expect(screenRect(behind, vp, 1920, 1080)).toBeNull();
    const close = glass.map((p) =>
      p
        .clone()
        .multiplyScalar(4)
        .setZ(1.9)
        .setY(p.y * 4 - 4.8),
    );
    expect(screenRect(close, vp, 1920, 1080)).toBeNull();
  });

  it('crop the reflection where the glass is in the reflected view: off the middle too', () => {
    // A glass on the wall x = 0 facing +x, seen from aside and turned: well off the view's middle.
    const width = 1600;
    const height = 900;
    const camera = new THREE.PerspectiveCamera(70, width / height, 0.05, 50);
    camera.position.set(2, 1.6, 1.2);
    camera.lookAt(0, 1.2, 1.4);
    camera.updateMatrixWorld();
    const normal = new THREE.Vector3(1, 0, 0);
    const centre = new THREE.Vector3(0, 1.2, 0);
    const glass = [
      [0, 0.6, -0.25],
      [0, 0.6, 0.25],
      [0, 1.8, -0.25],
      [0, 1.8, 0.25],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const vp = new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    const rect = screenRect(glass, vp, width, height)!;
    expect(Math.abs(rect.x + rect.w / 2 - width / 2)).toBeGreaterThan(200); // off the middle
    // The reflected camera as three's Reflector makes it (a turn: lookAt with a reflected up).
    const reflect = (p: THREE.Vector3) => p.clone().sub(centre).reflect(normal).add(centre);
    const virtual = new THREE.PerspectiveCamera();
    virtual.copy(camera, false);
    const [x, y] = reflectedOffset(rect, width);
    virtual.setViewOffset(width, height, x, y, rect.w, rect.h);
    virtual.position.copy(reflect(camera.position));
    const rotation = new THREE.Matrix4().extractRotation(camera.matrixWorld);
    virtual.up.set(0, 1, 0).applyMatrix4(rotation).reflect(normal);
    const ahead = new THREE.Vector3(0, 0, -1).applyMatrix4(rotation).add(camera.position);
    virtual.lookAt(reflect(ahead));
    virtual.updateMatrixWorld();
    // Every corner of the glass lands inside the reflection's crop.
    for (const p of glass) {
      const ndc = p.clone().project(virtual);
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1.02);
      expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1.02);
    }
    // Cropped where the glass is in the player's view instead, it falls outside (the streaks).
    virtual.setViewOffset(width, height, rect.x, rect.y, rect.w, rect.h);
    const outside = glass.some((p) => Math.abs(p.clone().project(virtual).x) > 1.5);
    expect(outside).toBe(true);
  });
});

describe('mirrors in a pass drawn in one material (perf audit 2026-12-15)', () => {
  it('draw no reflection for High’s normals pass, one for the world pass', async () => {
    const { game, mirror } = await preparationRoom();
    const hands = new THREE.Group();
    const mirrors = new Mirrors(hands);
    mirrors.add(mirror);
    mirrors.setScale(1, 1600, 900);
    const [reflector] = reflectors(mirrors);
    if (!reflector) throw new Error('no reflection');
    // A renderer that notes every use (the reflection's render) and stops it there.
    let used = 0;
    const renderer = new Proxy({} as THREE.WebGLRenderer, {
      get() {
        used++;
        throw new Error('rendered');
      },
    });
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 50);
    camera.position.set(0, 1.6, 0.5);
    camera.lookAt(-3, 1.2, 0.3);
    camera.updateMatrixWorld();
    mirrors.group.updateMatrixWorld(true);
    const draw = () =>
      reflector.onBeforeRender(
        renderer,
        scene,
        camera,
        (reflector as THREE.Mesh).geometry,
        (reflector as THREE.Mesh).material as THREE.Material,
        new THREE.Group(),
      );
    // The ambient occlusion's normals pass (GTAOPass sets the scene's override): nothing drawn.
    scene.overrideMaterial = new THREE.MeshNormalMaterial();
    draw();
    expect(used).toBe(0);
    expect(hands.visible).toBe(true);
    // The world pass: its reflection drawn, what it must not show hidden for it and shown after.
    scene.overrideMaterial = null;
    expect(draw).toThrow('rendered');
    expect(used).toBeGreaterThan(0);
    expect([hands.visible, mirrors.group.visible]).toEqual([true, true]);
    mirrors.dispose();
    game.dispose();
  });
});

describe('mirrors in rooms not drawn (perf audit 2026-12-16)', () => {
  it('draw no reflection for a mirror whose room is asleep or behind a shut door', async () => {
    const { game, mirror } = await preparationRoom();
    const mirrors = new Mirrors(new THREE.Group());
    mirrors.add(mirror);
    mirrors.setScale(1, 1600, 900);
    const [reflector] = reflectors(mirrors);
    if (!reflector) throw new Error('no reflection');
    const near = new THREE.Vector3(2.5, 1.6, 0);
    const asked: string[] = [];
    mirrors.update(near, (roomId) => {
      asked.push(roomId);
      return false;
    });
    expect(asked).toEqual([mirror.roomId]);
    expect(reflector.visible).toBe(false);
    mirrors.update(near, () => true);
    expect(reflector.visible).toBe(true);
    mirrors.update(near); // no room sleep: in range, drawn as before
    expect(reflector.visible).toBe(true);
    mirrors.update(new THREE.Vector3(10, 1.6, 0), () => true); // out of range, whatever its room
    expect(reflector.visible).toBe(false);
    mirrors.dispose();
    game.dispose();
  });
});

describe('a mirror whose reflection has no programs yet (2026-12-29)', () => {
  it('shows its plain glass until they are made for its own target, then reflects', async () => {
    const { game, mirror } = await preparationRoom();
    const made: (() => void)[] = [];
    const warm = vi.fn(
      (_: THREE.WebGLRenderTarget, _wanted: () => boolean) =>
        new Promise<void>((done) => made.push(done)),
    );
    const mirrors = new Mirrors(new THREE.Group(), undefined, warm);
    mirrors.add(mirror);
    mirrors.setScale(1, 1600, 900);
    const [reflector] = reflectors(mirrors) as Reflector[];
    if (!reflector) throw new Error('no reflection');
    const near = new THREE.Vector3(2.5, 1.6, 0);
    const far = new THREE.Vector3(10, 1.6, 0);
    const settled = () => new Promise((done) => setTimeout(done, 0));
    mirrors.update(far);
    expect(warm).not.toHaveBeenCalled(); // out of range: nothing asked
    for (let i = 0; i < 3; i++) mirrors.update(near);
    expect(warm.mock.calls.map(([target]) => target)).toEqual([reflector.getRenderTarget()]); // asked once
    expect(reflector.visible).toBe(false);
    let ready = false;
    void mirrors.ready().then(() => (ready = true));
    await settled();
    expect(ready).toBe(false);
    made[0]?.();
    await settled();
    expect(ready).toBe(true);
    mirrors.update(near);
    expect(reflector.visible).toBe(true);
    // Something new stands before it: plain again until that has its programs, whatever ends late.
    mirrors.remake();
    mirrors.remake();
    mirrors.update(near);
    expect([warm.mock.calls.length, reflector.visible]).toEqual([3, false]);
    made[1]?.();
    await settled();
    mirrors.update(near);
    expect(reflector.visible).toBe(false);
    made[2]?.();
    await settled();
    mirrors.update(near);
    expect(reflector.visible).toBe(true);
    // Left and come back to: asked again.
    mirrors.update(far);
    mirrors.update(near);
    expect([warm.mock.calls.length, reflector.visible]).toEqual([4, false]);
    // Gone while they are made (Low): its target is freed, nothing more is made for it.
    const wanted = warm.mock.calls[3]?.[1];
    expect(wanted?.()).toBe(true);
    mirrors.setScale(0, 1600, 900);
    expect(wanted?.()).toBe(false);
    mirrors.dispose();
    game.dispose();
  });
});
