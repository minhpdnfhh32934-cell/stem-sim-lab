import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { Assembly, slab } from '../assembly';
import { LOOKS } from '../looks';
import { FINISHES, type Finish } from '../palette';
import { part } from '../props/parts';
import { shift } from '../props/pilot';
import { VIBRATOR, vibratorPieces } from '../props/standing-wave';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// Standing waves on a string: a vibration generator at the left, the string 1 m from its spindle
// over a pulley at the right, slotted masses hanging from it. The rig: the vibrating string drawn as
// the eye sees it, its envelope — ±A·|sin(nπx/L)|, n loops at the run's `amplitude` (a thin line
// without a run) — and the hanging masses for the mass set. Assembled by hand (Phase N5-C,
// `pose.piece`): the generator drawn once clamped, the pulley once on its post at the height the
// hand slid it (the string level at 0), the string once tied over it (sloping from the spindle to
// the pulley's top), the hanger and its masses once hung.

const BASE = 0.02;
const STRING = { from: -0.5, to: 0.5, y: 0.26 };
const POINTS = 161;
const SLOT = { mass: 0.1, radius: 0.025, height: 0.02 };
const MAX_SLOTS = 4;
const THREAD = 0.0007; // the band's least half-height: the string itself

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };
/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;

function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

/** The base (the entity's mesh). */
function frame(item: ItemDefinition): BenchFrame {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const body = kit.keep(slab(w, d, BASE, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

/** The generator, the pulley on its clamp, the string's band and the hanging masses. */
function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const y0 = BASE;
  const thread = own(
    new THREE.MeshStandardMaterial({ color: '#f2efe6', ...LOOKS.matte, side: THREE.DoubleSide }),
  );
  const brass = own(new THREE.MeshStandardMaterial({ color: '#c9a24a', ...LOOKS.metal }));
  const steel = own(new THREE.MeshStandardMaterial({ color: '#b4bcc4', ...LOOKS.metal }));
  const dark = own(new THREE.MeshStandardMaterial({ color: '#2b2f36', ...LOOKS.plastic }));
  // The vibration generator (its item's own model, props/standing-wave.ts) on a block clamped to
  // the board's left end, its spindle tip at the string's end and height.
  const generator = new THREE.Group();
  generator.name = 'generator';
  kit.group.add(generator);
  const plate = STRING.y - 0.035; // the model's clamp plate, above the board
  mesh(keep(slab(0.1, 0.07, plate, 0.006, 0.002)), dark, generator).position.set(
    STRING.from - VIBRATOR.tip - 0.005,
    y0,
    0,
  );
  for (const [finish, list] of Object.entries(
    shift(vibratorPieces(), STRING.from - VIBRATOR.tip, y0 + STRING.y - VIBRATOR.spindleY, 0),
  )) {
    const spec: { color: string; look: keyof typeof LOOKS } =
      finish === 'body' ? { color: '#2b2f36', look: 'plastic' } : FINISHES[finish as Finish];
    mesh(
      keep(part(finish as Finish | 'body', true, list).geometry),
      own(new THREE.MeshStandardMaterial({ color: spec.color, ...LOOKS[spec.look] })),
      generator,
    );
  }
  // The pulley on its clamp at the bench's edge: its top level with the spindle at slide 0.
  const pulley = new THREE.Group();
  pulley.name = 'pulley';
  kit.group.add(pulley);
  mesh(
    keep(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 20).rotateX(Math.PI / 2)),
    steel,
    pulley,
  ).position.set(STRING.to + 0.025, y0 + STRING.y - 0.025, 0);
  mesh(keep(new THREE.BoxGeometry(0.02, STRING.y - 0.03, 0.02)), dark, pulley).position.set(
    STRING.to + 0.025,
    y0 + (STRING.y - 0.03) / 2,
    -0.02,
  );
  // A strip of POINTS columns, two vertices each (top, bottom), in the x–y plane.
  const positions = new Float32Array(POINTS * 2 * 3);
  const index: number[] = [];
  for (let i = 0; i + 1 < POINTS; i++) {
    const [a, b, c, e] = [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 3];
    index.push(a, b, c, b, e, c);
  }
  const geometry = keep(new THREE.BufferGeometry());
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(index);
  const band = mesh(geometry, thread);
  band.name = 'string';
  band.castShadow = false;
  band.position.set(0, y0 + STRING.y, 0);
  // The thread down from the pulley and the slotted masses on its hook (moved with the pulley).
  const hanging = new THREE.Group();
  hanging.name = 'masses';
  kit.group.add(hanging);
  mesh(keep(new THREE.CylinderGeometry(0.0007, 0.0007, 0.1, 5)), thread, hanging).position.set(
    STRING.to + 0.05,
    y0 + STRING.y - 0.075,
    0,
  );
  const slots = Array.from({ length: MAX_SLOTS }, (_, k) => {
    const slot = mesh(
      keep(new THREE.CylinderGeometry(SLOT.radius, SLOT.radius, SLOT.height - 0.002, 18)),
      brass,
      hanging,
    );
    slot.position.set(STRING.to + 0.05, y0 + STRING.y - 0.135 - k * SLOT.height, 0);
    return slot;
  });

  let amplitude = NaN;
  let loops = NaN;
  let rise = NaN;
  let mass = NaN;
  const pose = (p: BenchPose) => {
    const { parameters, sample } = p;
    generator.visible = pieceOf(p, 'vibrator').fitted;
    const pul = pieceOf(p, 'pulley');
    pulley.visible = pul.fitted;
    pulley.position.y = pul.slide;
    // Clamped turned back over the bench (Phase N8d): the hanger rests on the board, the string
    // slack — nothing pulls on it (`hangerFree` 0 in the run).
    const turned = pul.fitted && pul.quarter === 2;
    const shownNow = Math.max(1, Math.round((parameters.hangingMass ?? 0.1) / SLOT.mass));
    const bottom = STRING.y - 0.135 - (shownNow - 1) * SLOT.height - SLOT.height / 2;
    hanging.position.y = turned ? -bottom + 0.001 : pul.slide;
    band.visible = pieceOf(p, 'string').fitted;
    hanging.visible = band.visible && pieceOf(p, 'hanger').fitted;
    const n = parameters.loops ?? 2;
    const a = Number.isFinite(sample.amplitude) ? (sample.amplitude ?? 0) : 0;
    if (a !== amplitude || n !== loops || pul.slide !== rise) {
      amplitude = a;
      loops = n;
      rise = pul.slide;
      const length = STRING.to - STRING.from;
      for (let i = 0; i < POINTS; i++) {
        const u = i / (POINTS - 1);
        const half = Math.max(a * Math.abs(Math.sin(n * Math.PI * u)), THREAD);
        const x = STRING.from + u * length;
        const y = rise * u; // from the spindle to the pulley's top
        positions[i * 6] = x;
        positions[i * 6 + 1] = y + half;
        positions[i * 6 + 2] = 0;
        positions[i * 6 + 3] = x;
        positions[i * 6 + 4] = y - half;
        positions[i * 6 + 5] = 0;
      }
      geometry.getAttribute('position').needsUpdate = true;
      geometry.computeBoundingSphere();
    }
    const m = parameters.hangingMass ?? 0.1;
    if (m !== mass) {
      mass = m;
      const shown = Math.round(m / SLOT.mass);
      for (let k = 0; k < slots.length; k++) {
        const slot = slots[k];
        if (slot) slot.visible = k < shown;
      }
    }
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

export const stringVibrator: BenchModel = {
  frame,
  rig,
  reads: ['amplitude'],
  fullScale: { amplitude: 0.012 },
};
