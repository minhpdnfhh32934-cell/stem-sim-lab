/**
 * Many see-through cells in two draws: faint back faces (their volume) and front faces with a rim
 * and, on the light stage, a deeper outline of the membrane's own colour, so a cell reads as a
 * body on any ground. What is inside stays visible.
 */
import * as THREE from 'three';
import { mixLinear } from '@/ui/three/color';
import { LAYER } from '@/ui/three/layers';
import type { SceneKit } from '../kit';
import { glass } from '../materials';
import { structureColor } from '../palette';
import { shellInkColor } from '../recipes';

export interface CellShells {
  /** Cell i at a point, `sx` wide and `sy` long (along its own axis). */
  put(i: number, x: number, y: number, z: number, sx: number, sy?: number): void;
  /** After the last `put` of a frame. */
  done(): void;
  /** The colour of the outline (a tail, a stalk of the same cell). */
  outline: string;
}

/** `turn`: how every cell's long axis stands (default upright); `detail`: finer for a big cell. */
export function cellShells(
  kit: SceneKit,
  count: number,
  turn: THREE.Quaternion = new THREE.Quaternion(),
  detail = 1.5,
): CellShells {
  const membrane = structureColor((name) => kit.color(name), 'membrane');
  const outline = shellInkColor(membrane);
  const back = glass(mixLinear(membrane, kit.color('--place-ink'), 0.35), {
    opacity: 0.12,
    side: THREE.BackSide,
  });
  const front = glass(membrane, {
    opacity: 0.2,
    rim: {
      color: membrane,
      strength: 0.4,
      alpha: 0.5,
      ink: { color: outline, amount: 0.8, power: 2.2, fill: 0.08 },
    },
  });
  const meshes = [back, front].map((m, k) => {
    // The outline is the front one's: the faint inside can be coarser.
    const mesh = kit.instanced(kit.sphere(k === 0 ? detail / 1.5 : detail), kit.own(m), count);
    mesh.name = 'cell-shells';
    mesh.renderOrder = 5 + k;
    mesh.userData.layer = LAYER.SHELL;
    mesh.raycast = () => undefined;
    return mesh;
  });
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  return {
    outline,
    put(i, x, y, z, sx, sy = sx) {
      m4.compose(pos.set(x, y, z), turn, scl.set(sx, sy, sx));
      for (const m of meshes) m.setMatrixAt(i, m4);
    },
    done() {
      for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    },
  };
}
