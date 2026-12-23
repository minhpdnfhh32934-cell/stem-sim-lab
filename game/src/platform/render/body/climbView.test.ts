import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bootTestGame, placePlayer } from '../../../game/testing';
import {
  climbBodyYaw,
  climbEye,
  createClimbPose,
  sampleClimbPose,
} from '../../../gameplay/player/climb';
import {
  BRACE_S,
  createStumblePose,
  sampleStumble,
  startFall,
} from '../../../gameplay/player/stumble';
import { doingOf } from '../../net/doing';
import { posesFor } from '../HandsView';
import { Actor } from './actor';
import { PALM_DROP } from './BodyModel';
import { BodyView } from './BodyView';
import { oldPhysicsHall } from '../../../game/parkedPhysics';

const H = 1 / 60;

describe('climb animation: first-person hands & third-person full body', () => {
  it('hands press flat on the bench edge in first person and third-person actor animates at height', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    for (let i = 0; i < 10; i++) game.update(H);

    const view = new BodyView(game);
    view.attach({ add: () => undefined } as never);
    const camera = new THREE.PerspectiveCamera(70, 16 / 9);
    const hands = [new THREE.Object3D(), new THREE.Object3D()] as const;
    camera.add(...hands);
    camera.rotation.order = 'YXZ';

    // HandsView climb-press pose puts both palms down in front of the view.
    const lPose: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
    const rPose: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
    posesFor('climb-press', 0.2, lPose, rPose);
    expect(lPose[0]).toBeLessThan(0);
    expect(rPose[0]).toBeGreaterThan(0);
    expect(lPose[2]).toBeLessThan(-0.3);

    // Start a real climb on the desk and verify doingOf reports 'climb' and both palms sit on the edge.
    placePlayer(game, [1.9, 0, -1.75], 0, 0);
    for (let i = 0; i < 10; i++) game.update(H);
    game.input.press('moveForward');
    game.input.press('jump');
    game.update(H);
    game.input.release('jump');
    game.input.release('moveForward');

    const climb = game.state.player.climb!;
    expect(climb).not.toBeNull();
    expect(doingOf(game)).toBe('climb');

    for (let i = 0; i < 24; i++) game.update(H); // ~0.4 s into climb (push phase)
    const pose = sampleClimbPose(climb, game.state.player.height, createClimbPose());
    expect(pose.phase).toBe('push');
    expect(pose.handWeight).toBeCloseTo(1, 5);
    expect(pose.thighR).toBeGreaterThan(0.8);

    const feet = game.state.player.position;
    const p = game.state.player;
    const eye = climbEye(
      pose,
      climb,
      p.eyeHeight,
      p.height,
      feet,
      climbBodyYaw(climb, p.yaw),
      p.yaw,
      [0, 0, 0],
    );
    camera.position.set(eye[0], eye[1], eye[2]);
    camera.rotation.set(
      game.state.player.pitch + game.state.player.glance,
      game.state.player.yaw,
      0,
    );
    camera.updateMatrixWorld(true);
    view.update(H, feet, camera, hands, true, null);

    const palmL = view.group
      .getObjectByName('handL')!
      .localToWorld(new THREE.Vector3(0, -PALM_DROP, 0));
    const palmR = view.group
      .getObjectByName('handR')!
      .localToWorld(new THREE.Vector3(0, -PALM_DROP, 0));
    expect(palmL.distanceTo(new THREE.Vector3(...pose.handL))).toBeLessThan(0.12);
    expect(palmR.distanceTo(new THREE.Vector3(...pose.handR))).toBeLessThan(0.12);

    // Third-person Actor renders climb gesture at elevated Y.
    const actor = new Actor(game.content.characters.all()[0]!, new THREE.MeshBasicMaterial(), 0);
    for (let i = 0; i < 60; i++) {
      actor.update(
        {
          id: 'peer',
          x: 1.9,
          y: 0.75,
          z: -2.4,
          heading: 0,
          speed: 0,
          sit: false,
          gesture: 'climb',
          look: null,
          called: false,
        },
        H,
        i * H,
        null,
      );
    }
    expect(actor.group.position.y).toBeCloseTo(0.75, 4);
    expect(actor.model.bones.spine.rotation.x).toBeLessThan(-0.2);
    expect(actor.model.bones.upperArmR.rotation.x).toBeGreaterThan(0.4);

    actor.dispose();
    view.dispose();
    game.dispose();
  });
});

describe('stumble animation: the body braced on a bench, or down on the floor', () => {
  it('braced: both palms on the desk top; fallen: lying back, the palms on the floor', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    const view = new BodyView(game);
    view.attach({ add: () => undefined } as never);
    const camera = new THREE.PerspectiveCamera(70, 16 / 9);
    const hands = [new THREE.Object3D(), new THREE.Object3D()] as const;
    camera.add(...hands);
    camera.rotation.order = 'YXZ';
    const palm = (name: string) =>
      view.group.getObjectByName(name)!.localToWorld(new THREE.Vector3(0, -PALM_DROP, 0));
    const draw = () => {
      const p = game.state.player;
      camera.position.set(p.position[0], p.position[1] + p.eyeHeight, p.position[2]);
      camera.rotation.set(p.pitch, p.yaw, 0);
      camera.updateMatrixWorld(true);
      for (let i = 0; i < 6; i++) view.update(H, p.position, camera, hands, true, null);
      view.group.updateMatrixWorld(true);
    };

    // The first-person hands: palms down before the view, the brace's low, the catch's wide.
    const l: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
    const r: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
    posesFor('brace', 0, l, r);
    expect(l[0]).toBeLessThan(0);
    expect(r[0]).toBeCloseTo(-l[0], 9);
    posesFor('catch', 0, l, r);
    expect(Math.abs(l[0])).toBeGreaterThan(0.3);

    // Run into the preparation room's desk (as in PlayerSystem.test): braced on it.
    placePlayer(game, [1.65, 0, 0]);
    for (let i = 0; i < 12; i++) game.update(H);
    game.input.press('moveForward');
    game.input.press('run');
    for (let i = 0; i < 60 && !game.state.player.stumble; i++) game.update(H);
    game.input.release('moveForward');
    game.input.release('run');
    const brace = game.state.player.stumble!;
    expect(brace.kind).toBe('brace');
    for (let i = 0; i < 24; i++) game.update(H); // 0.4 s: braced, the palms down
    draw();
    const player = game.state.player;
    const braced = sampleStumble(brace, player.position, player, createStumblePose());
    expect(braced.handWeight).toBeCloseTo(1, 5);
    expect(palm('handL').distanceTo(new THREE.Vector3(...braced.handL))).toBeLessThan(0.12);
    expect(palm('handR').distanceTo(new THREE.Vector3(...braced.handR))).toBeLessThan(0.12);

    // A fall, 1 s in: lying on the back, the head low behind, the palms on the floor.
    player.stumble = null;
    placePlayer(game, [0, 0, 2]);
    for (let i = 0; i < 12; i++) game.update(H);
    const fall = startFall(null, 4.5, 0, 1.2);
    fall.t = 1;
    player.stumble = fall;
    draw();
    expect(sampleStumble(fall, player.position, player, createStumblePose()).phase).toBe('down');
    const head = view.group.getObjectByName('head')!.getWorldPosition(new THREE.Vector3());
    expect(head.y).toBeLessThan(0.5);
    expect(head.z).toBeGreaterThan(2.5); // fell backwards (it ran towards −z)
    expect(palm('handL').y).toBeLessThan(0.2);
    expect(palm('handR').y).toBeLessThan(0.2);

    view.dispose();
    game.dispose();
  });
});

describe('a run into the circuit bench in the real lab (owner, 2026-12-10: "no brace, no palms")', () => {
  it('braced: the palms on its trainer board, and the view looking down at them', async () => {
    const { game } = await bootTestGame({ content: oldPhysicsHall() });
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const view = new BodyView(game);
    view.attach({ add: () => undefined } as never);
    const camera = new THREE.PerspectiveCamera(70, 16 / 9);
    const hands = [new THREE.Object3D(), new THREE.Object3D()] as const;
    camera.add(...hands);
    camera.rotation.order = 'YXZ';
    const player = game.state.player;
    // The view as WorldRenderer draws a stumble (no view bob): the eye moved by the pose, the
    // pitch turned towards its look by its hold, its dip added.
    const draw = () => {
      const brace = player.stumble!;
      const pose = sampleStumble(brace, player.position, player, createStumblePose());
      const [x, y, z] = player.position;
      camera.position.set(
        x - Math.sin(brace.facing) * pose.eyeForward,
        y + player.eyeHeight + pose.eyeUp,
        z - Math.cos(brace.facing) * pose.eyeForward,
      );
      const pitch = player.pitch + (pose.look - player.pitch) * pose.hold + pose.dip;
      camera.rotation.set(pitch, player.yaw, pose.roll);
      camera.updateMatrixWorld(true);
      for (let i = 0; i < 6; i++) view.update(H, player.position, camera, hands, true, null);
      view.group.updateMatrixWorld(true);
      return pose;
    };
    const palm = (name: string) =>
      view.group.getObjectByName(name)!.localToWorld(new THREE.Vector3(0, -PALM_DROP, 0));

    // 2.3 m before the bench's north face (z = 11.2), facing it (+z), looking level; Shift + W
    // through the real PlayerSystem and PhysicsSystem.
    placePlayer(game, [10.05, 0, 8.6], Math.PI, 0);
    for (let i = 0; i < 12; i++) game.update(H);
    game.input.press('moveForward');
    game.input.press('run');
    for (let i = 0; i < 90 && !player.stumble; i++) game.update(H);
    const brace = player.stumble!;
    expect(brace.kind).toBe('brace');
    expect(brace.entityId).toBe('physics-lab/circuit-table');
    // The palms land on the trainer board lying over the bench's front (4 cm over the 0.9 m top).
    expect(brace.edge[1]).toBeCloseTo(0.94, 2);

    for (let i = 0; i < 24; i++) game.update(H); // 0.4 s: braced, the keys still held
    const pose = draw();
    expect(pose.phase).toBe('braced');
    expect(pose.hold).toBe(1);
    for (const [name, at] of [
      ['handL', pose.handL],
      ['handR', pose.handR],
    ] as const) {
      const drawn = palm(name);
      expect(drawn.distanceTo(new THREE.Vector3(...at)), name).toBeLessThan(0.12);
      expect(drawn.y, name).toBeGreaterThan(0.93); // on the board, not inside it
      // In the view, clear of its edges (the level look the run had left them far below it).
      const seen = drawn.clone().project(camera);
      expect(Math.abs(seen.x), name).toBeLessThan(0.8);
      expect(seen.y, name).toBeGreaterThan(-0.8);
      expect(seen.y, name).toBeLessThan(0);
      expect(seen.z, name).toBeLessThan(1);
    }

    // Stood up again: the view is the player's own, and walking on into the bench only stops.
    for (let i = 0; i < Math.round(BRACE_S / H); i++) game.update(H);
    expect(player.stumble ?? null).toBeNull();
    expect(player.pitch).toBe(0);
    game.input.release('run');
    game.input.release('moveForward');

    view.dispose();
    game.dispose();
  });
});
