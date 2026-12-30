/**
 * A wooden desk top and flat slabs with rounded corners (boards, tiles, plinths) for lessons whose
 * picture is a set of things laid out on a table. Illustration only: the grain is noise.
 */
import * as THREE from 'three';
import { mixLinear } from '@/ui/three/color';
import type { SceneKit } from '../kit';
import { fbm3, valueNoise3 } from '../noise';

const GRAIN = 256;
let grain: Uint8Array<ArrayBuffer> | null = null;

/** Grey levels of four planks, their grain along u (made once per session: 65 000 noise samples). */
function plankGrain(): Uint8Array<ArrayBuffer> {
  if (grain) return grain;
  const data = new Uint8Array(new ArrayBuffer(GRAIN * GRAIN * 4));
  for (let y = 0; y < GRAIN; y++) {
    const plank = Math.floor((4 * y) / GRAIN);
    const across = ((4 * y) / GRAIN) % 1;
    // A thin dark joint between two planks, and each plank its own shade.
    const joint = Math.min(across, 1 - across) < 0.018 ? 0.62 : 1;
    const shade = 0.9 + 0.1 * valueNoise3(plank * 7.3, 0, 0, 5);
    for (let x = 0; x < GRAIN; x++) {
      const u = x / GRAIN;
      const rings = fbm3(u * 2.2, across * 5 + plank * 9, 0, 11, 2);
      const fibre = valueNoise3(u * 34, y * 0.9, 1, 17);
      const g =
        joint *
        shade *
        (0.84 + 0.035 * Math.sin(34 * (0.7 * rings + across)) + 0.11 * (fibre - 0.5));
      const k = 4 * (y * GRAIN + x);
      data.fill(Math.round(255 * Math.min(1, Math.max(0, g))), k, k + 3);
      data[k + 3] = 255;
    }
  }
  grain = data;
  return data;
}

/** The oiled wood of the desk. */
export function deskWood(kit: SceneKit, repeat: [number, number]): THREE.MeshStandardMaterial {
  const map = kit.keep(new THREE.DataTexture(plankGrain(), GRAIN, GRAIN, THREE.RGBAFormat));
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
  map.repeat.set(...repeat);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return kit.own(
    new THREE.MeshStandardMaterial({
      color: mixLinear(kit.color('--place-deck'), kit.color('--place-label'), 0.1),
      map,
      roughness: 0.62,
      metalness: 0,
      envMapIntensity: 0.6,
    }),
  );
}

/**
 * The desk: its top is y = 0, its far edge at z = `back`. It goes on to the sides and to the front
 * past the opening view.
 */
export function desk(kit: SceneKit, o: { x: number; back: number; front: number }): THREE.Mesh {
  const w = 70;
  const d = o.front - o.back + 26;
  const top = kit.mesh(
    kit.geometry(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2)),
    deskWood(kit, [w / 9, d / 9]),
  );
  top.position.set(o.x, 0, o.back + d / 2);
  top.receiveShadow = kit.shadows;
  top.name = 'desk';
  const edge = kit.mesh(
    kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1)),
    kit.solid(mixLinear(kit.color('--place-deck'), kit.color('--place-label'), 0.2), {
      roughness: 0.5,
    }),
  );
  edge.scale.set(w, 0.5, 0.12);
  edge.position.set(o.x, -0.25, o.back - 0.06);
  return top;
}

/** A flat slab w × d with corners of radius r and a small bevel, from y = 0 up to y = h. */
export function slabGeometry(w: number, d: number, h: number, r: number): THREE.BufferGeometry {
  const bevel = Math.min(0.05, h / 3);
  const x = w / 2 - bevel;
  const y = d / 2 - bevel;
  const c = Math.min(r, x, y);
  const s = new THREE.Shape();
  s.moveTo(-x + c, -y);
  s.lineTo(x - c, -y);
  s.absarc(x - c, -y + c, c, -Math.PI / 2, 0, false);
  s.lineTo(x, y - c);
  s.absarc(x - c, y - c, c, 0, Math.PI / 2, false);
  s.lineTo(-x + c, y);
  s.absarc(-x + c, y - c, c, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + c);
  s.absarc(-x + c, -y + c, c, Math.PI, 1.5 * Math.PI, false);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: h - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}
