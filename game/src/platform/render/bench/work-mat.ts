import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ItemDefinition } from '../../../gameplay/item';
import { LOOKS } from '../looks';
import type { BenchFrame, BenchModel } from './registry';

/*
 * A work position's mat (Phase N: a station worked by hand, ohms-law): a flat insulating mat on the
 * bench (the entity's mesh), with a light square printed where each of its mounts takes a piece.
 * Nothing on it moves: the pieces fitted on it are their own objects, drawn as themselves (the
 * baseboard's circuit by the circuit view). No rig.
 */

/** A printed square's side and its rise over the mat (m). */
const MARK = 0.09;
const INK = 0.0008;

export const workMat: BenchModel = {
  frame(item: ItemDefinition): BenchFrame {
    const [w, h, d] = item.visual.size;
    const body = new THREE.BoxGeometry(w, h, d);
    const parts = new THREE.Group();
    const squares = (item.mounts ?? []).map((m) =>
      new THREE.BoxGeometry(MARK, INK, MARK).translate(m.at[0], h / 2 + INK / 2, m.at[2]),
    );
    const merged = squares.length > 0 ? mergeGeometries(squares) : null;
    for (const g of squares) g.dispose();
    const ink = new THREE.MeshStandardMaterial({ ...LOOKS.matte, color: '#d9e3dc' });
    if (merged) {
      const marks = new THREE.Mesh(merged, ink);
      marks.name = 'mount-marks';
      marks.receiveShadow = true;
      parts.add(marks);
    }
    return {
      body,
      parts,
      dispose() {
        body.dispose();
        merged?.dispose();
        ink.dispose();
      },
    };
  },
};
