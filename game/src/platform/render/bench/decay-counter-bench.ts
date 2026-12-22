import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { Assembly, slab } from '../assembly';
import { LOOKS } from '../looks';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// Radioactive decay (a simulation): a sealed source in its holder facing a Geiger–Müller tube on a
// clamp, the tube's lead to a counter. The rig is the counter's lamp, lit with the run's last
// `countRate`. Worked by hand (Phase N5-C): the source, the tube, the counter, the timer and the
// tongs are pieces (their own meshes); the bench keeps the lead holder, the clamp's slide and its
// scale; the lamp is drawn once the counter is fitted (`pose.piece`).

const BASE = 0.02;
const FULL_RATE = 50; // counts per second that light the lamp fully

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };

function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

function frame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  const body = keep(slab(w, d, BASE, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  const y0 = -h / 2 + BASE;
  const steel = own(new THREE.MeshStandardMaterial({ color: '#c9ced3', ...LOOKS.metal }));
  const lead = own(new THREE.MeshStandardMaterial({ color: '#6d727a', ...LOOKS.satin }));
  const white = own(new THREE.MeshStandardMaterial({ color: '#f2f2ee', ...LOOKS.matte }));
  // The source holder: a lead block, its sealed source (a piece) standing in it facing +x.
  mesh(keep(new THREE.BoxGeometry(0.06, 0.06, 0.06)), lead).position.set(-0.17, y0 + 0.03, 0);
  // The tube's clamp on its slide (the item's colour) and the slide's scale before it.
  mesh(keep(new THREE.BoxGeometry(0.02, 0.14, 0.02)), painted).position.set(
    -0.04,
    y0 + 0.07,
    -0.06,
  );
  mesh(keep(new THREE.BoxGeometry(0.012, 0.012, 0.06)), steel).position.set(
    -0.04,
    y0 + 0.06,
    -0.03,
  );
  mesh(keep(new THREE.BoxGeometry(0.1, 0.002, 0.02)), white).position.set(-0.075, y0 + 0.001, 0.03);
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  kit.group.position.copy(topOf(item));
  const glow = kit.mine(
    new THREE.MeshStandardMaterial({ color: '#5a1d16', emissive: '#ff4a2e', emissiveIntensity: 0 }),
  );
  const lamp = kit.mesh(kit.keep(new THREE.SphereGeometry(0.008, 12, 8)), glow);
  lamp.name = 'lamp';
  lamp.castShadow = false;
  lamp.position.set(0.19, BASE + 0.03, 0.06);
  let r = NaN;
  const pose = (p: BenchPose) => {
    lamp.visible = (p.piece?.('counter') ?? FITTED).fitted;
    const { sample } = p;
    const next = Number.isFinite(sample.countRate) ? (sample.countRate ?? 0) : 0;
    if (next === r) return;
    r = next;
    glow.emissiveIntensity = Math.min(r / FULL_RATE, 1) * 1.5;
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

/** The radioactivity station: a source, a GM tube and a counter. */
export const decayCounterBench: BenchModel = {
  frame,
  rig,
  reads: ['countRate'],
  fullScale: { countRate: 50 },
};
