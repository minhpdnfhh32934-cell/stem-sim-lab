import * as THREE from 'three';
import type { GuideSlotTarget } from '../../gameplay/task/TaskGuide';

/** Accent colour shared with the assembly view's socket outlines. */
const SLOT_COLOR = '#4fb3d9';

/**
 * The guided task's placement slot outline in the 3D world: a pulsing wireframe box sized to the
 * piece to place, a flat translucent footprint pad underneath, and a front-edge bar (+z) showing
 * the piece's canonical facing. Synced only when `TaskGuide.version` changes; zero per-frame
 * allocation.
 */
export class GuideSlotView {
  readonly group = new THREE.Group();
  private readonly boxEdges: THREE.EdgesGeometry;
  private readonly padGeometry: THREE.PlaneGeometry;
  private readonly frontGeometry: THREE.PlaneGeometry;
  private readonly lineMaterial: THREE.LineBasicMaterial;
  private readonly padMaterial: THREE.MeshBasicMaterial;
  private readonly frontMaterial: THREE.MeshBasicMaterial;
  private readonly outline: THREE.LineSegments;
  private readonly pad: THREE.Mesh;
  private readonly front: THREE.Mesh;
  private active = false;
  private clock = 0;

  constructor() {
    const unit = new THREE.BoxGeometry(1, 1, 1);
    this.boxEdges = new THREE.EdgesGeometry(unit);
    unit.dispose();
    this.padGeometry = new THREE.PlaneGeometry(1, 1);
    this.padGeometry.rotateX(-Math.PI / 2);
    this.frontGeometry = new THREE.PlaneGeometry(0.6, 0.14);
    this.frontGeometry.rotateX(-Math.PI / 2);

    this.lineMaterial = new THREE.LineBasicMaterial({
      color: SLOT_COLOR,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.padMaterial = new THREE.MeshBasicMaterial({
      color: SLOT_COLOR,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.frontMaterial = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.outline = new THREE.LineSegments(this.boxEdges, this.lineMaterial);
    this.pad = new THREE.Mesh(this.padGeometry, this.padMaterial);
    this.front = new THREE.Mesh(this.frontGeometry, this.frontMaterial);
    this.outline.frustumCulled = false;
    this.pad.frustumCulled = false;
    this.front.frustumCulled = false;
    this.group.add(this.outline, this.pad, this.front);
    this.group.visible = false;
    this.group.name = 'guide-slot';
  }

  /** Poses the outline for `slot`, or hides it when null (called on `TaskGuide.version` change). */
  set(slot: Readonly<GuideSlotTarget> | null): void {
    this.active = slot !== null;
    if (!slot) {
      this.group.visible = false;
      return;
    }
    const w = Math.max(0.04, slot.size[0]);
    const h = Math.max(0.02, slot.size[1]);
    const d = Math.max(0.04, slot.size[2]);
    this.group.position.set(slot.position[0], slot.position[1], slot.position[2]);
    this.group.quaternion.set(
      slot.rotation[0],
      slot.rotation[1],
      slot.rotation[2],
      slot.rotation[3],
    );
    this.outline.scale.set(w * 1.04, h * 1.04, d * 1.04);
    this.pad.position.set(0, -h / 2 + 0.003, 0);
    this.pad.scale.set(w * 1.12, 1, d * 1.12);
    this.front.position.set(0, -h / 2 + 0.004, d * 0.52);
    this.front.scale.set(Math.max(0.04, w), 1, Math.max(0.04, d));
    this.group.visible = true;
  }

  /** Gentle pulse while shown; hidden when the assembly close-up is active (no allocation). */
  update(dt: number, hidden = false): void {
    this.group.visible = this.active && !hidden;
    if (!this.group.visible) return;
    this.clock += dt;
    const pulse = 0.55 + 0.45 * Math.abs(Math.sin(this.clock * 2.4));
    this.lineMaterial.opacity = 0.55 + 0.45 * pulse;
    this.padMaterial.opacity = 0.14 + 0.16 * pulse;
  }

  dispose(): void {
    this.group.clear();
    this.boxEdges.dispose();
    this.padGeometry.dispose();
    this.frontGeometry.dispose();
    this.lineMaterial.dispose();
    this.padMaterial.dispose();
    this.frontMaterial.dispose();
  }
}
