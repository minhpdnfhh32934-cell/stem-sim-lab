import * as THREE from 'three';
import type { Registry } from '../../core/Registry';
import type { TopicDefinition } from '../../simulation/experiment';
import type { WorldEntity } from '../../world/World';
import { comingSoonSignRect } from './props/comingSoon';

/** Lit header sign glow intensity (matching WorldRenderer's LIT_SIGN). */
const SIGN_EMISSIVE = 0.85;
/** Canvas resolution (px/m) for crisp header lettering without large texture uploads. */
const SIGN_PX_PER_M = 512;

/**
 * Formats the bilingual lit header text for a `coming-soon-portal`:
 * `"<TOPIC VI UPPER> · <TOPIC EN UPPER> — SẮP RA MẮT · COMING SOON"`.
 * Pure helper (unit-tested without DOM/WebGL).
 */
export function comingSoonHeaderText(
  topic: Pick<TopicDefinition, 'name' | 'vi'> | undefined,
): string {
  if (!topic) return 'SẮP RA MẮT · COMING SOON';
  const vi = (topic.vi?.name ?? topic.name).toLocaleUpperCase('vi-VN');
  const en = topic.name.toUpperCase();
  return `${vi} · ${en} — SẮP RA MẮT · COMING SOON`;
}

interface SignEntry {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  readonly texture: THREE.CanvasTexture | null;
}

/**
 * Lit header signs on `coming-soon-portal` decor placements (Phase N11, 2026-12-13): each portal's
 * geometry is batched across all six fronts by `DecorBatches`, while its per-topic header text
 * (`params.topic`) is drawn once to an emissive canvas plane mounted over the header housing.
 * Zero Three.js lights; each sign sleeps with its room and frees its texture on removal/dispose.
 */
export class ComingSoonSigns {
  readonly group = new THREE.Group();
  private readonly signs = new Map<string, SignEntry>();
  private readonly geometries = new Map<string, THREE.PlaneGeometry>();

  constructor() {
    this.group.name = 'coming-soon-signs';
  }

  /** Mounts the lit header sign for `entity` if its prop is `coming-soon-portal`. */
  add(
    entity: WorldEntity,
    topics: Registry<TopicDefinition>,
    onMesh?: (roomId: string, mesh: THREE.Mesh) => void,
  ): void {
    if (entity.item.visual.prop !== 'coming-soon-portal' || this.signs.has(entity.id)) return;
    const topicId = typeof entity.params.topic === 'string' ? entity.params.topic : '';
    const topic = topicId ? topics.tryGet(topicId) : undefined;
    const text = comingSoonHeaderText(topic);
    const rect = comingSoonSignRect(entity.item.visual.size);
    const geometry = this.planeFor(rect.width, rect.height);
    const texture = drawHeaderTexture(text, rect.width, rect.height);
    const material = new THREE.MeshStandardMaterial({
      color: texture ? '#ffffff' : '#0b121b',
      map: texture,
      roughness: 0.7,
      metalness: 0,
      emissive: texture ? '#ffffff' : '#1b2c3d',
      emissiveMap: texture,
      emissiveIntensity: SIGN_EMISSIVE,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `coming-soon-sign:${entity.id}`;
    const q = new THREE.Quaternion(...entity.pose.rotation);
    const offset = new THREE.Vector3(0, rect.y, rect.z).applyQuaternion(q);
    mesh.position.set(
      entity.pose.position[0] + offset.x,
      entity.pose.position[1] + offset.y,
      entity.pose.position[2] + offset.z,
    );
    mesh.quaternion.copy(q);
    mesh.updateMatrixWorld(true);
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    this.signs.set(entity.id, { mesh, material, texture });
    onMesh?.(entity.roomId, mesh);
  }

  remove(entityId: string): void {
    const entry = this.signs.get(entityId);
    if (!entry) return;
    entry.mesh.removeFromParent();
    entry.material.dispose();
    entry.texture?.dispose();
    this.signs.delete(entityId);
  }

  dispose(): void {
    for (const id of [...this.signs.keys()]) this.remove(id);
    for (const geometry of this.geometries.values()) geometry.dispose();
    this.geometries.clear();
  }

  private planeFor(width: number, height: number): THREE.PlaneGeometry {
    const key = `${width.toFixed(4)}x${height.toFixed(4)}`;
    let geometry = this.geometries.get(key);
    if (!geometry) {
      geometry = new THREE.PlaneGeometry(width, height);
      this.geometries.set(key, geometry);
    }
    return geometry;
  }
}

/** Draws the lit bilingual header onto a 2D canvas; returns null in headless environments. */
function drawHeaderTexture(
  text: string,
  width: number,
  height: number,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const cw = Math.max(64, Math.round(width * SIGN_PX_PER_M));
  const ch = Math.max(32, Math.round(height * SIGN_PX_PER_M));
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#080e16';
  ctx.fillRect(0, 0, cw, ch);

  const border = Math.max(2, Math.round(ch * 0.04));
  ctx.strokeStyle = '#3d6382';
  ctx.lineWidth = border;
  ctx.strokeRect(border / 2, border / 2, cw - border, ch - border);

  // Subtle top accent bar (calm cyan-slate, no red LED).
  ctx.fillStyle = '#4ea8ff';
  ctx.fillRect(border, border, cw - 2 * border, Math.max(2, Math.round(ch * 0.045)));

  // Split around " — " onto two clean lines when wide, or fit single line cleanly.
  const parts = text.split(' — ');
  const lines = parts.length === 2 ? [parts[0] ?? '', parts[1] ?? ''] : [text];
  const font = (px: number, weight = 700) =>
    `${weight} ${px.toFixed(1)}px 'Segoe UI', system-ui, sans-serif`;
  const maxWidth = cw * 0.92;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (lines.length === 2) {
    const [topLine = '', bottomLine = ''] = lines;
    let topSize = ch * 0.34;
    ctx.font = font(topSize, 700);
    const tw = ctx.measureText(topLine).width;
    if (tw > maxWidth) topSize *= maxWidth / tw;
    ctx.font = font(topSize, 700);
    ctx.fillStyle = '#eef4fa';
    ctx.fillText(topLine, cw / 2, ch * 0.37, maxWidth);

    let subSize = ch * 0.24;
    ctx.font = font(subSize, 600);
    const bw = ctx.measureText(bottomLine).width;
    if (bw > maxWidth) subSize *= maxWidth / bw;
    ctx.font = font(subSize, 600);
    ctx.fillStyle = '#9fc5e8';
    ctx.fillText(bottomLine, cw / 2, ch * 0.74, maxWidth);
  } else {
    let size = ch * 0.4;
    ctx.font = font(size, 700);
    const tw = ctx.measureText(text).width;
    if (tw > maxWidth) size *= maxWidth / tw;
    ctx.font = font(size, 700);
    ctx.fillStyle = '#eef4fa';
    ctx.fillText(text, cw / 2, ch * 0.54, maxWidth);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
