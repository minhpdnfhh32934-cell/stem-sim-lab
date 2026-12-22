import * as THREE from 'three';
import type { HandTimelineSample } from './assemblyHandTimeline';

/** One articulated digit (thumb or finger) with 3 chained joint pivots (proximal, middle, distal). */
export interface ArticulatedDigit {
  readonly name: 'thumb' | 'index' | 'middle' | 'ring' | 'little';
  readonly base: THREE.Group;
  readonly joints: readonly [THREE.Group, THREE.Group, THREE.Group];
}

interface FingerSpec {
  readonly name: 'index' | 'middle' | 'ring' | 'little';
  readonly x: number;
  readonly z: number;
  readonly lengths: readonly [number, number, number];
  readonly radius: number;
  readonly splayY: number;
}

const FINGER_SPECS: readonly [FingerSpec, FingerSpec, FingerSpec, FingerSpec] = [
  {
    name: 'index',
    x: -0.028,
    z: -0.088,
    lengths: [0.033, 0.023, 0.017],
    radius: 0.0078,
    splayY: 0.07,
  },
  {
    name: 'middle',
    x: -0.009,
    z: -0.092,
    lengths: [0.037, 0.025, 0.018],
    radius: 0.0082,
    splayY: 0.01,
  },
  {
    name: 'ring',
    x: 0.01,
    z: -0.089,
    lengths: [0.034, 0.023, 0.017],
    radius: 0.0076,
    splayY: -0.04,
  },
  {
    name: 'little',
    x: 0.027,
    z: -0.081,
    lengths: [0.026, 0.018, 0.015],
    radius: 0.0066,
    splayY: -0.1,
  },
];

/** Palm grasp centre in wrist-local space (m): where a held part sits inside the curled fingers. */
export const HAND_GRASP_OFFSET = new THREE.Vector3(0, -0.036, -0.095);

/**
 * Procedural articulated right hand for the assembly view close-up.
 * Local frame: wrist at origin, fingers extending along −z, palm facing down (−y), thumb on inner
 * side (−x). Each finger and the thumb has 3 chained joint groups (`j0` proximal, `j1` middle,
 * `j2` distal) driven in place from `HandTimelineSample` with zero per-frame allocations.
 */
export class AssemblyHandRig {
  readonly root = new THREE.Group();
  readonly wrist = new THREE.Group();
  readonly digits: readonly [
    ArticulatedDigit,
    ArticulatedDigit,
    ArticulatedDigit,
    ArticulatedDigit,
    ArticulatedDigit,
  ];
  private readonly skin = new THREE.MeshStandardMaterial({
    color: '#d4a688',
    roughness: 0.65,
    metalness: 0.02,
    transparent: true,
    opacity: 1,
  });
  private readonly sleeve = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.88,
    metalness: 0,
    transparent: true,
    opacity: 1,
  });
  private readonly cuff = new THREE.MeshStandardMaterial({
    color: '#5b6b7d',
    roughness: 0.85,
    metalness: 0,
    transparent: true,
    opacity: 1,
  });
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly unitSphere: THREE.SphereGeometry;

  constructor() {
    this.unitSphere = this.keep(new THREE.SphereGeometry(1, 10, 8));
    this.root.add(this.wrist);
    this.buildForearm();
    this.buildPalm();
    const thumb = this.buildThumb();
    const [indexSpec, middleSpec, ringSpec, littleSpec] = FINGER_SPECS;
    this.digits = [
      thumb,
      this.buildFinger(indexSpec),
      this.buildFinger(middleSpec),
      this.buildFinger(ringSpec),
      this.buildFinger(littleSpec),
    ];
    this.root.visible = false;
  }

  /** Updates skin/glove and coat/shirt sleeve colours (called on open/equipment change). */
  setAppearance(skinColor: string, sleeveColor: string, cuffColor?: string): void {
    this.skin.color.set(skinColor);
    this.sleeve.color.set(sleeveColor);
    if (cuffColor) this.cuff.color.set(cuffColor);
  }

  /** Drives wrist and all 15 digit joints from `sample` in place (zero allocation). */
  applySample(sample: HandTimelineSample): void {
    const shown = sample.presence > 1e-3;
    this.root.visible = shown;
    if (!shown) return;

    const alpha = sample.presence;
    const solid = alpha >= 0.99;
    this.skin.opacity = alpha;
    this.sleeve.opacity = alpha;
    this.cuff.opacity = alpha;
    this.skin.depthWrite = solid;
    this.sleeve.depthWrite = solid;
    this.cuff.depthWrite = solid;

    // Wrist articulation (orientation turn, insertion pitch, multi-turn screw roll).
    this.wrist.rotation.set(sample.wristPitch, sample.wristYaw, sample.wristRoll);

    // Thumb (digit 0): CMC opposition swings inward across palm (+y / +z) while distal joints curl.
    const thumb = this.digits[0];
    const tAngles = sample.digits[0];
    thumb.joints[0].rotation.set(-0.22 * tAngles[0], 0.95 * tAngles[0], 0.45 * tAngles[0]);
    thumb.joints[1].rotation.set(-tAngles[1] * 0.85, 0, 0.25 * tAngles[1]);
    thumb.joints[2].rotation.set(-tAngles[2] * 0.95, 0, 0);

    // Four fingers (digits 1..4): 3-segment curl towards palm (−y) around local +x, subtle splay.
    const spread = (1 - sample.grip) * 0.65;
    for (let i = 1; i < 5; i++) {
      const digit = this.digits[i];
      const angles = sample.digits[i];
      const spec = FINGER_SPECS[i - 1];
      if (!digit || !angles || !spec) continue;
      // Micro-roll twists index & middle slightly in yaw during in-hand part rotation / screw.
      const yawRoll = i === 1 ? -0.18 * sample.fingerRoll : i === 2 ? 0.14 * sample.fingerRoll : 0;
      digit.joints[0].rotation.set(-angles[0], spec.splayY * spread + yawRoll, 0);
      digit.joints[1].rotation.set(-angles[1], 0, 0);
      digit.joints[2].rotation.set(-angles[2], 0, 0);
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.skin.dispose();
    this.sleeve.dispose();
    this.cuff.dispose();
  }

  private keep<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private mesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D,
  ): THREE.Mesh {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = false;
    m.receiveShadow = false;
    parent.add(m);
    return m;
  }

  private buildForearm(): void {
    // Tapered wrist/forearm skin bridge.
    const wristCyl = this.keep(new THREE.CylinderGeometry(0.027, 0.031, 0.055, 12));
    wristCyl.rotateX(Math.PI / 2);
    wristCyl.scale(1.15, 0.78, 1);
    const wristMesh = this.mesh(wristCyl, this.skin, this.root);
    wristMesh.position.set(0, -0.002, 0.025);

    // Cuff band + lab coat sleeve extending back towards camera.
    const cuffCyl = this.keep(new THREE.CylinderGeometry(0.035, 0.037, 0.028, 12));
    cuffCyl.rotateX(Math.PI / 2);
    cuffCyl.scale(1.15, 0.9, 1);
    const cuffMesh = this.mesh(cuffCyl, this.cuff, this.root);
    cuffMesh.position.set(0, -0.002, 0.062);

    const sleeveCyl = this.keep(new THREE.CylinderGeometry(0.038, 0.048, 0.2, 12));
    sleeveCyl.rotateX(Math.PI / 2);
    sleeveCyl.scale(1.15, 0.95, 1);
    const sleeveMesh = this.mesh(sleeveCyl, this.sleeve, this.root);
    sleeveMesh.position.set(0, -0.002, 0.172);
  }

  private buildPalm(): void {
    // Main metacarpal palm body.
    const palmGeo = this.keep(new THREE.BoxGeometry(0.078, 0.024, 0.086));
    const palm = this.mesh(palmGeo, this.skin, this.wrist);
    palm.position.set(0, -0.002, -0.045);

    // Rounded knuckle ridge across the front of the palm.
    const ridgeGeo = this.keep(new THREE.CylinderGeometry(0.012, 0.012, 0.074, 10));
    ridgeGeo.rotateZ(Math.PI / 2);
    const ridge = this.mesh(ridgeGeo, this.skin, this.wrist);
    ridge.position.set(0, -0.002, -0.086);

    // Soft wrist heel & thenar pad on the thumb side (−x).
    const heel = this.mesh(this.unitSphere, this.skin, this.wrist);
    heel.position.set(0, -0.003, -0.006);
    heel.scale.set(0.036, 0.015, 0.022);

    const thenar = this.mesh(this.unitSphere, this.skin, this.wrist);
    thenar.position.set(-0.028, -0.009, -0.032);
    thenar.scale.set(0.018, 0.013, 0.024);
  }

  /** Builds a 3-segment articulated finger extending along local −z from its knuckle. */
  private buildFinger(spec: FingerSpec): ArticulatedDigit {
    const base = new THREE.Group();
    base.position.set(spec.x, -0.001, spec.z);
    this.wrist.add(base);

    const j0 = new THREE.Group();
    const j1 = new THREE.Group();
    const j2 = new THREE.Group();
    base.add(j0);
    j0.add(j1);
    j1.add(j2);

    const [l0, l1, l2] = spec.lengths;
    j1.position.set(0, 0, -l0);
    j2.position.set(0, 0, -l1);

    this.addSegment(j0, l0, spec.radius, spec.radius * 0.92);
    this.addSegment(j1, l1, spec.radius * 0.9, spec.radius * 0.8);
    this.addSegment(j2, l2, spec.radius * 0.78, spec.radius * 0.64, true);

    return { name: spec.name, base, joints: [j0, j1, j2] };
  }

  /** Builds a 3-segment opposing thumb on the inner (−x) palm edge. */
  private buildThumb(): ArticulatedDigit {
    const base = new THREE.Group();
    base.position.set(-0.036, -0.008, -0.026);
    // Natural anatomical resting angle: forward-outward-downward so j0 opposes across palm.
    base.rotation.set(-0.28, 0.42, 0.35);
    this.wrist.add(base);

    const j0 = new THREE.Group();
    const j1 = new THREE.Group();
    const j2 = new THREE.Group();
    base.add(j0);
    j0.add(j1);
    j1.add(j2);

    const l0 = 0.028;
    const l1 = 0.026;
    const l2 = 0.021;
    j1.position.set(0, 0, -l0);
    j2.position.set(0, 0, -l1);

    this.addSegment(j0, l0, 0.0105, 0.0094);
    this.addSegment(j1, l1, 0.0092, 0.0084);
    this.addSegment(j2, l2, 0.0082, 0.0068, true);

    return { name: 'thumb', base, joints: [j0, j1, j2] };
  }

  /** One phalanx cylinder along −z with a knuckle sphere at its root (and fingertip cap if distal). */
  private addSegment(
    parent: THREE.Group,
    length: number,
    rBase: number,
    rTip: number,
    tipCap = false,
  ): void {
    const knuckle = this.mesh(this.unitSphere, this.skin, parent);
    knuckle.scale.setScalar(rBase * 1.02);

    const cyl = this.keep(new THREE.CylinderGeometry(rTip, rBase, length, 8));
    cyl.rotateX(-Math.PI / 2);
    const bone = this.mesh(cyl, this.skin, parent);
    bone.position.set(0, 0, -length / 2);

    if (tipCap) {
      const tip = this.mesh(this.unitSphere, this.skin, parent);
      tip.position.set(0, 0, -length);
      tip.scale.set(rTip, rTip * 0.92, rTip * 1.15);
    }
  }
}
