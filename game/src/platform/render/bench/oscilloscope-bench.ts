import * as THREE from 'three';
import type { BenchPose, PieceState } from '../../../gameplay/experiment/StationSystem';
import type { ItemDefinition } from '../../../gameplay/item';
import { UNCALIBRATED_SWEEP } from '../../../simulation/models/soundFrequency';
import { Assembly, slab } from '../assembly';
import { LOOKS } from '../looks';
import { FINISHES, type Finish } from '../palette';
import { part } from '../props/parts';
import { oscilloscopePieces, SCOPE_PANEL, SCOPE_SCREEN } from '../props/sound-frequency';
import type { BenchFrame, BenchModel, BenchRig } from './registry';

// Measuring a sound's frequency: a tuning fork on its wooden resonance box, a microphone on a
// stand in front of it, a cable to an oscilloscope whose green screen shows the tone over 10
// divisions of its time base. The rig: the trace — the model's own signal, sin(2πft) across the
// screen at the time base set (redrawn only when f or the time base changes), its height with
// the run's `envelope` (flat without a run). Assembled by hand (Phase N5-C, `pose.piece`): the
// oscilloscope drawn once on the bench, the trace once the microphone is plugged in, as high as
// the microphone's offset screw has it (a division a turn; 0 on the middle line); the fork, the
// microphone and the cursor readout are their own pieces.

const BASE = 0.02;
const SCOPE = { x: 0.12, width: 0.36, height: 0.22, depth: 0.28 };
const SCREEN = {
  width: SCOPE_SCREEN.width,
  height: SCOPE_SCREEN.height,
  divisions: SCOPE_SCREEN.columns,
  rows: SCOPE_SCREEN.rows,
};
const TRACE_POINTS = 600;
const V0 = 2; // the signal's amplitude at the strike (V): its peaks reach 2 of the screen's 4 half-rows
/** The trace's shift for one turn of the microphone's offset screw: one division. */
const PER_TURN = SCREEN.height / SCREEN.rows;

/** Every piece fitted: a desk station's rig, where every part is the apparatus's own. */
const FITTED: Readonly<PieceState> = { fitted: true, slide: 0, turn: 0 };
/** Piece `id` as assembled now (`BenchPose.piece`), every piece at a desk. */
const pieceOf = (p: BenchPose, id: string) => p.piece?.(id) ?? FITTED;

function topOf(item: ItemDefinition): THREE.Vector3 {
  const [x, y, z] = item.bench?.top ?? [0, 0, 0];
  return new THREE.Vector3(x, y - item.visual.size[1] / 2, z);
}

/** The base (the entity's mesh) and the fork's resonance box. */
function frame(item: ItemDefinition): BenchFrame {
  const [w, h, d] = item.visual.size;
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  const wood = own(new THREE.MeshStandardMaterial({ color: '#b08a5a', ...LOOKS.matte }));
  const body = keep(slab(w, d, BASE, 0.01, 0.002));
  body.translate(0, -h / 2, 0);
  const y0 = -h / 2 + BASE;
  mesh(keep(new THREE.BoxGeometry(0.18, 0.07, 0.08)), wood).position.set(-0.24, y0 + 0.035, 0);
  return { body, parts: kit.group, dispose: () => kit.dispose() };
}

/** The oscilloscope: its case, the screen and grid, its knobs; the trace on the screen. */
function rig(item: ItemDefinition): BenchRig {
  const kit = new Assembly();
  const { keep, own, mesh } = kit;
  kit.group.position.copy(topOf(item));
  const green = own(new THREE.LineBasicMaterial({ color: '#7dffb0' }));
  const scope = new THREE.Group();
  scope.name = 'scope';
  kit.group.add(scope);
  // The oscilloscope's own model (props/sound-frequency.ts, one mesh per finish), its feet on the
  // board: its screen's centre is where the trace is drawn.
  scope.position.set(SCOPE.x, BASE + SCOPE.height / 2, 0);
  const pieces = oscilloscopePieces();
  const body = own(new THREE.MeshStandardMaterial({ color: '#3b4652', ...LOOKS.painted }));
  for (const [finish, list] of Object.entries(pieces)) {
    const spec: { color: string; look: keyof typeof LOOKS } = FINISHES[finish as Finish];
    const material =
      finish === 'body'
        ? body
        : own(new THREE.MeshStandardMaterial({ color: spec.color, ...LOOKS[spec.look] }));
    mesh(keep(part(finish as Finish | 'body', true, list).geometry), material, scope);
  }
  const sx = SCOPE.x + SCOPE_SCREEN.x;
  const sy = BASE + SCOPE.height / 2 + SCOPE_SCREEN.y;
  const positions = new Float32Array(TRACE_POINTS * 3);
  const geometry = keep(new THREE.BufferGeometry());
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const trace = new THREE.Line(geometry, green);
  trace.name = 'trace';
  trace.position.set(sx, sy, SCOPE_PANEL.front + 0.0053);
  trace.castShadow = false;
  kit.group.add(trace);

  let f = NaN;
  let base = NaN;
  let level = NaN;
  let offset = NaN;
  const pose = (p: BenchPose) => {
    const { parameters, sample } = p;
    scope.visible = pieceOf(p, 'scope').fitted;
    const mic = pieceOf(p, 'microphone');
    // A run's setup (its own inputs, Phase N8d): the microphone's lead out of INPUT is a flat line
    // on the middle line, the fine knob off CAL stretches each division, the trace's offset (the
    // screw's turns, 1 V a turn) is in the envelope.
    const signal = (parameters.micLead ?? 1) === 1;
    trace.visible = scope.visible && mic.fitted;
    trace.position.y = sy + (signal ? mic.turn * PER_TURN : 0);
    const nf = parameters.frequency ?? 440;
    const nb = parameters.timeBase ?? 0.0005;
    const sweep = (parameters.sweepCal ?? 1) === 1 ? 1 : UNCALIBRATED_SWEEP;
    if (nf !== f || nb * sweep !== base) {
      f = nf;
      base = nb * sweep;
      const span = SCREEN.divisions * base; // the screen's time (s)
      for (let i = 0; i < TRACE_POINTS; i++) {
        const u = i / (TRACE_POINTS - 1);
        positions[i * 3] = (u - 0.5) * SCREEN.width;
        positions[i * 3 + 1] = Math.sin(2 * Math.PI * f * u * span);
        positions[i * 3 + 2] = 0;
      }
      const attribute = geometry.getAttribute('position');
      attribute.needsUpdate = true;
      geometry.computeBoundingSphere();
    }
    // The envelope read against the middle line holds the trace's offset (a run's `traceOffset`):
    // the wave's own height is the envelope less it.
    const shift = signal ? (parameters.traceOffset ?? 0) : 0;
    const env = Number.isFinite(sample.envelope) ? (sample.envelope ?? 0) - shift : 0;
    if (env !== level || shift !== offset) {
      level = env;
      offset = shift;
      // Without a run, a flat line; during one, the peaks at env/V0 of the screen's upper half.
      trace.scale.y = Math.max((env / V0) * (SCREEN.height / 4), 1e-4);
    }
  };
  return { group: kit.group, pose, dispose: () => kit.dispose() };
}

export const oscilloscopeBench: BenchModel = {
  frame,
  rig,
  reads: ['envelope'],
  fullScale: { envelope: 2 },
};
