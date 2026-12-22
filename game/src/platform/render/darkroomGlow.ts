import * as THREE from 'three';
import { SPECTRUM } from './dress/darkroom';
import type { Palette } from './palette';

// The optics darkroom's slow light (Phú 2026-12-11): the spectrum strip breathes in a wave that
// flows from red to violet, the laser shimmers, and a spark runs along the laser's path, mirror to
// mirror. Only the shared finishes' glow and one small mesh change: no light, no shadow, nothing
// allocated per frame, and nothing at all while no darkroom is awake (room sleep). With reduced
// motion asked for (the system's `prefers-reduced-motion`) everything holds still and the spark is
// not drawn.

/** One wave round the six colours (s). */
const FLOW_S = 7;
/** The glow's range: from this share of full up to full. */
const FLOW_LOW = 0.72;
/** The spark's speed along the laser (m/s) and its radius (m). */
const SPARK_SPEED = 2.4;
const SPARK_R = 0.05;

interface Spark {
  readonly roomId: string;
  readonly mesh: THREE.Mesh;
  readonly points: readonly THREE.Vector3[];
  /** Distance along the path at each point (m). */
  readonly at: Float64Array;
}

export class DarkroomGlow {
  private readonly sparks: Spark[] = [];
  private time = 0;
  private spectrum: THREE.MeshStandardMaterial[] | null = null;
  private laser: THREE.MeshStandardMaterial | null = null;

  constructor(
    private readonly palette: Palette,
    private readonly still: boolean,
  ) {}

  /**
   * A darkroom's spark on its laser `path`, added to `group` (its room's shell group, which frees
   * the mesh's geometry and, listed in `materials`, its material).
   */
  add(
    roomId: string,
    group: THREE.Group,
    path: readonly THREE.Vector3[],
    materials: THREE.Material[],
  ) {
    if (path.length < 2) return;
    const material = new THREE.MeshStandardMaterial({
      color: '#e4ffe9',
      emissive: '#9dffb2',
      emissiveIntensity: 2.4,
      roughness: 1,
    });
    materials.push(material);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(SPARK_R, 12, 8), material);
    mesh.userData.part = 'skirting'; // receives shadows, casts none
    mesh.userData.roomId = roomId; // it sleeps with its room
    mesh.visible = !this.still;
    mesh.position.copy(path[0] ?? mesh.position);
    group.add(mesh);
    const at = new Float64Array(path.length);
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      at[i] = (at[i - 1] ?? 0) + (a && b ? a.distanceTo(b) : 0);
    }
    this.sparks.push({ roomId, mesh, points: path, at });
  }

  /** Forgets the sparks drawn in `group` (its scene's rooms cleared). */
  drop(group: THREE.Object3D): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      if (this.sparks[i]?.mesh.parent === group) this.sparks.splice(i, 1);
    }
  }

  /** The glow and the sparks moved on by dt (s), while a darkroom is awake. */
  update(dt: number, awake: (roomId: string) => boolean): void {
    if (this.still || this.sparks.length === 0) return;
    let any = false;
    for (let i = 0; i < this.sparks.length; i++) {
      if (awake(this.sparks[i]?.roomId ?? '')) any = true;
    }
    if (!any) return;
    this.time += dt;
    const t = this.time;
    this.spectrum ??= SPECTRUM.map((finish) => this.palette.finish(finish));
    this.laser ??= this.palette.finish('laser-green');
    for (let i = 0; i < this.spectrum.length; i++) {
      const wave = 0.5 + 0.5 * Math.sin((2 * Math.PI * t) / FLOW_S - (i * Math.PI) / 3);
      const material = this.spectrum[i];
      if (material) material.emissiveIntensity = FLOW_LOW + (1 - FLOW_LOW) * wave;
    }
    this.laser.emissiveIntensity = 0.86 + 0.09 * Math.sin(t * 11.3) + 0.05 * Math.sin(t * 29.7);
    for (let i = 0; i < this.sparks.length; i++) {
      const spark = this.sparks[i];
      if (spark) this.run(spark, t);
    }
  }

  /** Puts a spark where it is at time t: along its path, round again from the head. */
  private run({ mesh, points, at }: Spark, t: number): void {
    const total = at[at.length - 1] ?? 0;
    if (total <= 0) return;
    const d = (t * SPARK_SPEED) % total;
    let k = 1;
    while (k < at.length - 1 && (at[k] ?? 0) < d) k++;
    const [a, b] = [points[k - 1], points[k]];
    if (!a || !b) return;
    const d0 = at[k - 1] ?? 0;
    const f = (d - d0) / Math.max(1e-9, (at[k] ?? 0) - d0);
    mesh.position.lerpVectors(a, b, f);
    const pulse = 1 + 0.25 * Math.sin(t * 17);
    mesh.scale.setScalar(pulse);
  }
}
