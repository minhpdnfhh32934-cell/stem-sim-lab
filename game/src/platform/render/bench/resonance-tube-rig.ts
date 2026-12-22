import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { Assembly, slab } from '../assembly';
import { GLASSWARE_LOOK, LOOKS } from '../looks';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// The speed of sound: a glass tube 80 cm tall in a stand, a tuning fork held over its mouth, a hose
// from its foot to a water reservoir on a slide. The rig: the water in the tube up to `column`
// below the top, the reservoir at the same level (as it is lowered), all from the run's `column`.
// Assembled by hand (Phase N5-C, `pose.piece`): the tube and its water drawn once clamped, leaning
// by the turn the hand left in its clamp (0: upright); the fork and the rule are their own pieces.

const BASE = 0.02;
const TUBE = { x: -0.05, radius: 0.018, from: 0.12, length: 0.8 };
const RESERVOIR = { x: 0.15, radius: 0.04, height: 0.12 };
const DEG = Math.PI / 180;

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };
/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;

function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

/** The base (the entity's mesh), the stand, the fork's clamp, the reservoir's slide. */
function frame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  const steel = own(new THREE.MeshStandardMaterial({ color: '#b4bcc4', ...LOOKS.metal }));
  const body = keep(slab(w, d, BASE, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  const y0 = -h / 2 + BASE;
  const top = y0 + TUBE.from + TUBE.length;
  // The stand behind the tube (in the item's colour: focus shows on it), the slide beside it.
  mesh(keep(new THREE.BoxGeometry(0.03, top - y0 + 0.02, 0.03)), painted).position.set(
    TUBE.x,
    y0 + (top - y0 + 0.02) / 2,
    -0.06,
  );
  mesh(keep(new THREE.BoxGeometry(0.02, top - y0, 0.02)), painted).position.set(
    RESERVOIR.x + 0.06,
    y0 + (top - y0) / 2,
    -0.04,
  );
  // The fork's clamp from the stand, over the mouth.
  mesh(keep(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 8)), steel).position.set(
    TUBE.x,
    top + 0.155,
    0,
  );
  mesh(keep(new THREE.BoxGeometry(0.01, 0.01, 0.06)), steel).position.set(
    TUBE.x,
    top + 0.17,
    -0.03,
  );
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

/** The tube and the water in it, the reservoir at the same level, the hose between them. */
function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const y0 = BASE;
  const water = own(
    new THREE.MeshStandardMaterial({ color: '#7fb8d8', ...LOOKS.glass, opacity: 0.6 }),
  );
  const glass = own(new THREE.MeshStandardMaterial({ color: '#cfe8f0', ...GLASSWARE_LOOK }));
  const rubber = own(new THREE.MeshStandardMaterial({ color: '#3a3f46', ...LOOKS.rubber }));
  // The tube turns about its foot (the clamp's lean, about x): the glass and its water with it.
  const tube = new THREE.Group();
  tube.name = 'tube';
  tube.position.set(TUBE.x, y0 + TUBE.from, 0);
  kit.group.add(tube);
  const wall = mesh(
    keep(new THREE.CylinderGeometry(TUBE.radius, TUBE.radius, TUBE.length, 20, 1, true)),
    glass,
    tube,
  );
  wall.name = 'glass';
  wall.position.set(0, TUBE.length / 2, 0);
  const column = mesh(
    keep(
      new THREE.CylinderGeometry(TUBE.radius - 0.002, TUBE.radius - 0.002, 1, 16).translate(
        0,
        0.5,
        0,
      ),
    ),
    water,
    tube,
  );
  column.name = 'water';
  column.castShadow = false;
  const reservoir = new THREE.Group();
  reservoir.name = 'reservoir';
  kit.group.add(reservoir);
  mesh(
    keep(
      new THREE.CylinderGeometry(RESERVOIR.radius, RESERVOIR.radius, RESERVOIR.height, 20, 1, true),
    ),
    glass,
    reservoir,
  ).name = 'vessel';
  mesh(
    keep(
      new THREE.CylinderGeometry(
        RESERVOIR.radius - 0.003,
        RESERVOIR.radius - 0.003,
        RESERVOIR.height / 2,
        16,
      ).translate(0, -RESERVOIR.height / 4, 0),
    ),
    water,
    reservoir,
  ).castShadow = false;
  // A hose down from the tube's foot to the bench, then up to the reservoir's foot (fixed length).
  mesh(keep(new THREE.CylinderGeometry(0.005, 0.005, TUBE.from, 8)), rubber).position.set(
    TUBE.x,
    y0 + TUBE.from / 2,
    0,
  );
  const hose = mesh(
    keep(new THREE.CylinderGeometry(0.005, 0.005, 1, 8).translate(0, 0.5, 0)),
    rubber,
  );
  hose.position.set(RESERVOIR.x, y0, 0);

  let l = NaN;
  const pose = (p: BenchPose) => {
    const t = pieceOf(p, 'tube');
    tube.visible = t.fitted;
    tube.rotation.x = t.turn * DEG;
    const next = Number.isFinite(p.sample.column) ? (p.sample.column ?? 0) : 0.05;
    if (next === l) return;
    l = next;
    const level = TUBE.from + TUBE.length - l; // the water's surface above the base
    column.scale.y = Math.max(level - TUBE.from, 0.001);
    reservoir.position.set(RESERVOIR.x, y0 + level, 0); // its water's surface at the same height
    hose.scale.y = Math.max(level - RESERVOIR.height / 2, 0.01);
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

export const resonanceTubeRig: BenchModel = {
  frame,
  rig,
  reads: ['column'],
  fullScale: { column: 0.8 },
};
