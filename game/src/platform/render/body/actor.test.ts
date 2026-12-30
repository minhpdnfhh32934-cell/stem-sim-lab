import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../../content';
import { CharacterDefinitionSchema } from '../../../gameplay/character';
import { Actor } from './actor';
import type { PersonView } from './person';

// Another player's body acting out what they do (2026-11-12): their view's pitch in the head,
// the phone at the chest while dialling, a test paper and a pen while doing a test.

const character = CharacterDefinitionSchema.parse((bundledContent.characters as unknown[])[0]);

function settle(actor: Actor, view: PersonView): void {
  for (let f = 0; f < 120; f++) actor.update(view, 1 / 60, f / 60, null);
}

const person = (more: Partial<PersonView> = {}): PersonView => ({
  id: 'p',
  x: 0,
  z: 0,
  heading: 0,
  speed: 0,
  sit: false,
  gesture: 'idle',
  look: null,
  called: false,
  ...more,
});

describe('a body drawn the first time', () => {
  it('has its bounding spheres already, around the body at rest (three never skins every vertex for them)', () => {
    const actor = new Actor(character, new THREE.MeshBasicMaterial(), 0);
    const skinned: THREE.SkinnedMesh[] = [];
    actor.group.traverse((o) => {
      if ((o as Partial<THREE.SkinnedMesh>).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
    });
    expect(skinned.length).toBeGreaterThan(3);
    const height = character.appearance.heightM;
    for (const mesh of skinned) {
      const sphere = mesh.boundingSphere;
      expect(sphere, mesh.name).not.toBeNull();
      expect(sphere.radius, mesh.name).toBeGreaterThan(0);
      expect(sphere.center.y, mesh.name).toBeGreaterThan(0);
      expect(sphere.center.y, mesh.name).toBeLessThan(height);
    }
    actor.dispose();
  });
});

describe('the teacher standing', () => {
  const teacher = CharacterDefinitionSchema.parse(
    (bundledContent.npcs as { character: unknown }[])[0]?.character,
  );
  const make = (who: typeof teacher) => new Actor(who, new THREE.MeshBasicMaterial(), 3);
  const place = (actor: Actor, bone: 'footL' | 'footR' | 'head' | 'handL') => {
    actor.group.updateMatrixWorld(true);
    return actor.model.bones[bone].getWorldPosition(new THREE.Vector3());
  };

  it('is at ease, on one leg, a forearm bent; both feet stay on the floor; walking undoes it', () => {
    const [him, bind] = [make(teacher), make(teacher)];
    settle(him, person());
    const { bones } = him.model;
    expect(bones.hips.rotation.z).toBeGreaterThan(0.05);
    expect(bones.shinL.rotation.x).toBeLessThan(-0.3);
    expect(bones.foreArmL.rotation.x).toBeGreaterThan(1.2);
    for (const foot of ['footL', 'footR'] as const) {
      expect(Math.abs(place(him, foot).y - place(bind, foot).y), foot).toBeLessThan(0.012);
    }
    expect(Math.abs(place(him, 'head').x)).toBeLessThan(0.02); // over his feet, not falling
    for (let f = 0; f < 120; f++) him.update(person({ speed: 1.1 }), 1 / 60, f / 60, null);
    expect(bones.hips.rotation.z).toBeCloseTo(0, 3);
  });

  it('no one else stands so, and only his mouth and moustache smile', () => {
    const [other, twin] = [make(character), make({ ...teacher, id: 'someone' })];
    settle(other, person());
    expect(other.model.bones.hips.rotation.z).toBe(0);
    const him = make(teacher);
    /** How much higher the mouth's corners are than its middle (m). */
    const lift = (actor: Actor) => {
      const mouth = actor.model.meshes.find((mesh) => mesh.userData.surface === 'mouth');
      const at = mouth?.geometry.getAttribute('position');
      const points = Array.from({ length: at?.count ?? 0 }, (_, i) => [at?.getX(i), at?.getY(i)]);
      points.sort(([a = 0], [b = 0]) => Math.abs(a) - Math.abs(b));
      return (points[points.length - 1]?.[1] ?? 0) - (points[0]?.[1] ?? 0);
    };
    expect(lift(him)).toBeGreaterThan(0.003);
    expect(lift(twin)).toBeLessThan(0.002);
    him.model.meshes.forEach((mesh, i) => {
      const [a, b] = [mesh, twin.model.meshes[i]].map((m) => m?.geometry.getAttribute('position'));
      const same = String(a?.array) === String(b?.array);
      const surface = String(mesh.userData.surface);
      expect(same, surface).toBe(!['mouth', 'hair'].includes(surface));
    });
  });
});

describe('another player acted out', () => {
  it('the head follows their view down', () => {
    const actor = new Actor(character, new THREE.MeshBasicMaterial(), 0);
    settle(actor, person());
    const level = actor.model.bones.head.rotation.x;
    settle(actor, person({ pitch: -0.8 }));
    expect(actor.model.bones.head.rotation.x).toBeLessThan(level - 0.4);
  });

  it('dialling shows the phone at the chest; a test shows the paper and a pen', () => {
    const actor = new Actor(character, new THREE.MeshBasicMaterial(), 0);
    const shown = (name: string) => actor.group.getObjectByName(name)?.visible;
    settle(actor, person({ gesture: 'dial' }));
    expect(shown('phone')).toBe(true);
    const hand = actor.model.bones.handR.getWorldPosition(new THREE.Vector3());
    expect(hand.y).toBeGreaterThan(0.9); // up before the chest, not hanging by the hip
    settle(actor, person({ gesture: 'test', pen: 'blue' }));
    expect(shown('phone')).toBe(false);
    expect(shown('test-sheet')).toBe(true);
    settle(actor, person({ gesture: 'hands' }));
    expect(shown('test-sheet')).toBe(false);
    const left = actor.model.bones.handL.getWorldPosition(new THREE.Vector3());
    expect(left.y).toBeGreaterThan(0.85);
    expect(left.z).toBeLessThan(-0.1); // out in front (the body faces −z)
  });
});
