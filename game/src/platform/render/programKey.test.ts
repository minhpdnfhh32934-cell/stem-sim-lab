import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { distinctPrograms, programKey } from './programKey';

const box = () => new THREE.BoxGeometry(1, 1, 1);

describe('programKey', () => {
  it('is the same for objects of one material, whatever their geometry and place', () => {
    const paint = new THREE.MeshStandardMaterial();
    const a = new THREE.Mesh(box(), paint);
    const b = new THREE.Mesh(new THREE.SphereGeometry(1), paint);
    b.position.set(3, 0, 0);
    b.receiveShadow = true; // a scene-wide shadow parameter in three r186, not the object's
    expect(programKey(b)).toBe(programKey(a));
  });

  it('tells apart what makes three pick another program for one material', () => {
    const paint = new THREE.MeshStandardMaterial();
    const plain = programKey(new THREE.Mesh(box(), paint));
    const instanced = new THREE.InstancedMesh(box(), paint, 2);
    const coloured = new THREE.InstancedMesh(box(), paint, 2);
    coloured.setColorAt(0, new THREE.Color('red'));
    const alphas = box();
    alphas.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(24 * 4), 4));
    const tangents = box();
    tangents.setAttribute('tangent', new THREE.Float32BufferAttribute(new Float32Array(24 * 4), 4));
    const flat = box();
    flat.deleteAttribute('normal');
    const morphed = box();
    morphed.morphAttributes.position = [morphed.getAttribute('position').clone()];
    const keys = [
      plain,
      programKey(instanced),
      programKey(coloured),
      programKey(new THREE.Mesh(alphas, paint)),
      programKey(new THREE.Mesh(tangents, paint)),
      programKey(new THREE.Mesh(flat, paint)),
      programKey(new THREE.Mesh(morphed, paint)),
      programKey(new THREE.Mesh(box(), new THREE.MeshStandardMaterial())),
      programKey(new THREE.Mesh(box(), [paint, new THREE.MeshBasicMaterial()])),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps the first object of each key, in order', () => {
    const red = new THREE.MeshBasicMaterial({ color: 'red' });
    const blue = new THREE.MeshBasicMaterial({ color: 'blue' });
    const objects = [
      new THREE.Mesh(box(), red),
      new THREE.Mesh(box(), red),
      new THREE.Mesh(box(), blue),
      new THREE.InstancedMesh(box(), red, 3),
      new THREE.Mesh(box(), blue),
    ];
    expect(distinctPrograms(objects)).toEqual([objects[0], objects[2], objects[3]]);
  });
});
