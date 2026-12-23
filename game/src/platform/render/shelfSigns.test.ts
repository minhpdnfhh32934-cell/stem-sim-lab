import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import labItems from '../../content/items.json';
import { bootTestGame } from '../../game/testing';
import { type ItemDefinition, ItemDefinitionSchema } from '../../gameplay/item';
import type { WorldEntity } from '../../world/World';
import {
  isShelfHeaderSign,
  isShelfSignItem,
  SHELF_ZONE_ACCENTS,
  ShelfSigns,
  shelfSignContent,
  shelfTierContent,
  shelfZoneAccent,
} from './shelfSigns';

const itemById = (id: string): ItemDefinition => {
  const raw = (labItems as { id: string }[]).find((entry) => entry.id === id);
  if (!raw) throw new Error(`missing item ${id}`);
  return ItemDefinitionSchema.parse(raw);
};

function makeEntity(id: string, item: ItemDefinition, roomId: string): WorldEntity {
  return {
    id,
    roomId,
    item,
    pose: { position: [0, 1.64, 0], rotation: [0, 0, 0, 1] },
    params: {},
  };
}

describe('shelfSignContent and shelfTierContent (N11, 2026-12-14)', () => {
  it('formats a Kinematics shelf sign in vi and en with warm amber accent', () => {
    const pm = itemById('station-shelf-sign-pm');
    expect(shelfSignContent(pm, 'phys-kinematics', 'vi')).toEqual({
      code: 'PM',
      title: 'Chuyển động ném xiên',
      subtitle: 'KỆ LINH KIỆN · PM1–PM3',
      accent: SHELF_ZONE_ACCENTS.kinematics,
    });
    expect(shelfSignContent(pm, 'phys-kinematics', 'en')).toEqual({
      code: 'PM',
      title: 'Projectile motion',
      subtitle: 'PARTS SHELF · PM1–PM3',
      accent: SHELF_ZONE_ACCENTS.kinematics,
    });
    expect(SHELF_ZONE_ACCENTS.kinematics).toBe('#F2A33A');
  });

  it('formats an Electricity shelf sign in vi and en with electric cyan accent', () => {
    const ol = itemById('station-shelf-sign-ol');
    expect(shelfSignContent(ol, 'phys-electricity', 'vi')).toEqual({
      code: 'OL',
      title: 'Định luật Ôm',
      subtitle: 'KỆ LINH KIỆN · OL1–OL3',
      accent: SHELF_ZONE_ACCENTS.electricity,
    });
    expect(shelfSignContent(ol, 'phys-electricity', 'en')).toEqual({
      code: 'OL',
      title: "Ohm's law",
      subtitle: 'PARTS SHELF · OL1–OL3',
      accent: SHELF_ZONE_ACCENTS.electricity,
    });
    expect(SHELF_ZONE_ACCENTS.electricity).toBe('#34C6F4');
  });

  it('gives the Electric Field booth shelf the electric cyan zone accent', () => {
    const ef = itemById('station-shelf-sign-ef');
    expect(shelfSignContent(ef, 'phys-field-booth', 'vi')).toEqual({
      code: 'EF',
      title: 'Điện trường',
      subtitle: 'KỆ LINH KIỆN · EF1–EF3',
      accent: '#34C6F4',
    });
    expect(shelfSignContent(ef, 'phys-field-booth', 'en')).toEqual({
      code: 'EF',
      title: 'Electric field',
      subtitle: 'PARTS SHELF · EF1–EF3',
      accent: '#34C6F4',
    });
    expect(shelfZoneAccent('phys-field-booth')).toBe('#34C6F4');
  });

  it('marks the Magnetism & Nuclear room’s shelves red (N11 phase 2b)', () => {
    expect(SHELF_ZONE_ACCENTS.magnetism).toBe('#D94848');
    expect(shelfZoneAccent('phys-magnetism')).toBe('#D94848');
    expect(shelfZoneAccent('phys-dynamics')).toBe('#3FBF7F');
  });

  it('marks the Dynamics room’s shelves green (N11 phase 2a) and Matter’s blue (phase 2b)', () => {
    expect(SHELF_ZONE_ACCENTS.dynamics).toBe('#3FBF7F');
    expect(shelfZoneAccent('phys-dynamics')).toBe('#3FBF7F');
    expect(SHELF_ZONE_ACCENTS.matter).toBe('#3B82F6');
    expect(shelfZoneAccent('phys-matter')).toBe('#3B82F6');
    expect(shelfZoneAccent('phys-kinematics')).toBe('#F2A33A');
  });

  it('marks the Energy & Momentum room’s shelves orange (N11 phase 2b)', () => {
    expect(SHELF_ZONE_ACCENTS.energy).toBe('#E8892B');
    expect(shelfZoneAccent('phys-energy')).toBe('#E8892B');
  });

  it('marks the Optics room’s shelves violet (N11 phase 2b)', () => {
    expect(SHELF_ZONE_ACCENTS.optics).toBe('#8A5CF0');
    expect(shelfZoneAccent('phys-optics')).toBe('#8A5CF0');
    const rf = itemById('station-shelf-sign-rf');
    expect(shelfSignContent(rf, 'phys-optics', 'vi')).toEqual({
      code: 'RF',
      title: 'Khúc xạ ánh sáng',
      subtitle: 'KỆ LINH KIỆN · RF1–RF3',
      accent: '#8A5CF0',
    });
  });

  it('marks the Waves room’s and its ripple darkroom’s shelves teal (N11 phase 3)', () => {
    expect(SHELF_ZONE_ACCENTS.waves).toBe('#2BB5A8');
    expect(shelfZoneAccent('phys-waves')).toBe('#2BB5A8');
    expect(shelfZoneAccent('phys-ripple-booth')).toBe('#2BB5A8');
  });

  it('parses every station-shelf-sign-* item in items.json cleanly in both vi and en', () => {
    const signs = (labItems as { id: string }[])
      .filter((entry) => entry.id.startsWith('station-shelf-sign-'))
      .map((entry) => ItemDefinitionSchema.parse(entry));
    expect(signs.length).toBeGreaterThanOrEqual(9);
    for (const sign of signs) {
      for (const locale of ['vi', 'en'] as const) {
        const parsed = shelfSignContent(sign, 'phys-kinematics', locale);
        expect(parsed.code).toMatch(/^[A-Z]{2}$/);
        expect(parsed.title.length).toBeGreaterThan(0);
        expect(parsed.subtitle).toContain(`${parsed.code}1–${parsed.code}3`);
      }
    }
  });

  it('extracts tier chip text and room zone accent for PM1..PM3 and OL1..OL3', () => {
    expect(shelfTierContent(itemById('station-shelf-label-pm1'), 'phys-kinematics', 'vi')).toEqual({
      text: 'PM1',
      accent: '#F2A33A',
    });
    expect(shelfTierContent(itemById('station-shelf-label-ol2'), 'phys-electricity', 'en')).toEqual(
      {
        text: 'OL2',
        accent: '#34C6F4',
      },
    );
    expect(shelfTierContent(itemById('station-shelf-label-ef3'), 'phys-field-booth', 'vi')).toEqual(
      {
        text: 'EF3',
        accent: '#34C6F4',
      },
    );
  });

  it('matches only station-shelf-sign-* and station-shelf-label-* items', () => {
    expect(isShelfSignItem('station-shelf-sign-pm')).toBe(true);
    expect(isShelfSignItem('station-shelf-label-pm2')).toBe(true);
    expect(isShelfSignItem('station-shelf')).toBe(false);
    expect(isShelfSignItem('sign-physics-lab')).toBe(false);
    expect(isShelfSignItem('coming-soon-portal')).toBe(false);
  });
});

describe('ShelfSigns scene assembly and resource sharing (N11, 2026-12-14)', () => {
  it('shares geometries and frame/standoff materials across signs, adds zero Three.js lights, and cleans up on remove/dispose', () => {
    const signs = new ShelfSigns();
    const pm = makeEntity(
      'phys-kinematics/shelf-pm-sign',
      itemById('station-shelf-sign-pm'),
      'phys-kinematics',
    );
    const ol = makeEntity(
      'phys-electricity/shelf-ol-sign',
      itemById('station-shelf-sign-ol'),
      'phys-electricity',
    );
    // On the wall at the entrance's side.
    Object.assign(ol.pose, { rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] });
    const pm1 = makeEntity(
      'phys-kinematics/shelf-pm-label-1',
      itemById('station-shelf-label-pm1'),
      'phys-kinematics',
    );
    const shelf = makeEntity(
      'phys-kinematics/shelf-pm',
      itemById('station-shelf'),
      'phys-kinematics',
    );

    const mounted: string[] = [];
    expect(signs.add(shelf, 'vi')).toBe(false);
    expect(signs.add(pm, 'vi', (roomId) => mounted.push(roomId))).toBe(true);
    expect(signs.add(ol, 'vi', (roomId) => mounted.push(roomId))).toBe(true);
    expect(signs.add(pm1, 'vi', (roomId) => mounted.push(roomId))).toBe(true);

    expect(mounted).toEqual(['phys-kinematics', 'phys-electricity', 'phys-kinematics']);
    expect(signs.objectsOf('phys-kinematics')).toHaveLength(2);
    expect(signs.objectsOf('phys-electricity')).toHaveLength(1);

    // Zero Three.js lights anywhere under the shelf-signs group.
    const lights: THREE.Light[] = [];
    signs.group.traverse((o) => {
      if (o instanceof THREE.Light) lights.push(o);
    });
    expect(lights).toHaveLength(0);

    const pmRoot = signs.group.getObjectByName(`shelf-sign:${pm.id}`) as THREE.Group;
    const olRoot = signs.group.getObjectByName(`shelf-sign:${ol.id}`) as THREE.Group;
    const meshOf = (root: THREE.Group, name: string) => root.getObjectByName(name) as THREE.Mesh;

    // Shared geometries across all signs of the same size.
    for (const part of ['frame', 'back', 'standoffs', 'face', 'accent-bar']) {
      expect(meshOf(pmRoot, part).geometry, part).toBe(meshOf(olRoot, part).geometry);
    }
    // Shared structural materials (frame, back, standoffs), zone-specific emissive bottom bar.
    expect(meshOf(pmRoot, 'frame').material).toBe(meshOf(olRoot, 'frame').material);
    expect(meshOf(pmRoot, 'standoffs').material).toBe(meshOf(olRoot, 'standoffs').material);
    expect(meshOf(pmRoot, 'accent-bar').material).not.toBe(meshOf(olRoot, 'accent-bar').material);

    // On a wall beside the way in, once more across it, larger: the same picture on both sides of
    // one board (#481). On the wall opposite the door, none.
    const faces = olRoot.getObjectByName('blade')?.children[1] as THREE.Mesh;
    expect(faces.material).toBe(meshOf(olRoot, 'face').material);
    expect(faces.geometry.getAttribute('position').count).toBe(
      2 * meshOf(olRoot, 'face').geometry.getAttribute('position').count,
    );
    expect(pmRoot.getObjectByName('blade')).toBeUndefined();

    // Per-sign matte self-lit face material (high roughness, emissive glow).
    const pmFaceMat = meshOf(pmRoot, 'face').material as THREE.MeshStandardMaterial;
    const olFaceMat = meshOf(olRoot, 'face').material as THREE.MeshStandardMaterial;
    expect(pmFaceMat).not.toBe(olFaceMat);
    expect(pmFaceMat.roughness).toBeGreaterThanOrEqual(0.85);
    expect(pmFaceMat.emissiveIntensity).toBeCloseTo(0.85, 6);

    // Removing one sign disposes its face material without disposing the shared frame material.
    const onFaceDispose = vi.fn();
    const onFrameDispose = vi.fn();
    pmFaceMat.addEventListener('dispose', onFaceDispose);
    (meshOf(pmRoot, 'frame').material as THREE.Material).addEventListener(
      'dispose',
      onFrameDispose,
    );

    signs.remove(pm.id);
    expect(onFaceDispose).toHaveBeenCalledTimes(1);
    expect(onFrameDispose).not.toHaveBeenCalled();
    expect(signs.objectsOf('phys-kinematics')).toHaveLength(1);

    signs.dispose();
    expect(onFrameDispose).toHaveBeenCalledTimes(1);
    expect(signs.group.children).toHaveLength(0);
  });

  it('hangs every cross sign in its room, clear of everything placed there (#481)', async () => {
    const { game } = await bootTestGame();
    await game.scenes.load('physics-lab');
    const signs = new ShelfSigns();
    const placed = [...game.world.allEntities()];
    const bounds = new Map(game.world.roomsOf('physics-lab').map((r) => [r.id, r.bounds]));
    let hung = 0;
    for (const sign of placed.filter((e) => isShelfHeaderSign(e.item.id))) {
      signs.add(sign, 'vi');
      const blade = signs.group.getObjectByName(`shelf-sign:${sign.id}`)?.getObjectByName('blade');
      if (!blade) continue;
      hung++;
      blade.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(blade, true);
      const { min, max } = bounds.get(sign.roomId)!;
      const room = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
      expect(room.containsBox(box), `${sign.id} in its room`).toBe(true);
      const met = placed.filter((e) => {
        const half = new THREE.Vector3(...e.item.visual.size).multiplyScalar(0.5);
        const at = new THREE.Matrix4().compose(
          new THREE.Vector3(...e.pose.position),
          new THREE.Quaternion(...e.pose.rotation),
          new THREE.Vector3(1, 1, 1),
        );
        return new THREE.Box3(half.clone().negate(), half).applyMatrix4(at).intersectsBox(box);
      });
      expect(
        met.map((e) => e.id),
        sign.id,
      ).toEqual([]);
    }
    expect(hung).toBe(21);
    signs.dispose();
  }, 60_000);
});
