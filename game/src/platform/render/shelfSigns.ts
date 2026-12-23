import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Language } from '../../core/i18n';
import type { ItemDefinition } from '../../gameplay/item';
import type { WorldEntity } from '../../world/World';
import { PaintedTexture } from './paintedTexture';
import { makeStillTree } from './stillMatrices';

// Modern station parts-shelf signs and tier chips (N11, 2026-12-14): replaces the flat navy box
// + sticker label on every station shelf in the Physics wing with a slim recessed aluminium-framed
// panel on brushed-metal standoffs and matching rounded zone-coloured tier chips (PM1..PM3, etc.).
// Visual only: item ids, placements, footprints and label strings in content JSON stay unchanged.

const SIGN_PREFIX = 'station-shelf-sign-';
const TIER_PREFIX = 'station-shelf-label-';

/** Texels per metre and maximum canvas width, matching WorldRenderer's LABEL_PX_PER_M / LABEL_MAX_PX. */
const LABEL_PX_PER_M = 1000;
const LABEL_MAX_PX = 4096;
/** Minimum canvas width for tiny 10 cm tier chips so their bold code stays sharp up close. */
const TIER_MIN_PX = 256;

/** Self-lit face glow intensity (matching comingSoonSigns.ts / WorldRenderer's LIT_SIGN). */
const SIGN_EMISSIVE = 0.85;
/** Soft self-glow for tier chips so bottom-tier labels stay legible in shadow or dim booths. */
const TIER_EMISSIVE = 0.45;
/** Emissive intensity of the slim zone-colour accent strip along the bottom edge of the panel. */
const ACCENT_BAR_EMISSIVE = 1.15;

/** Zone accent palette by Physics wing room id (N11, 2026-12-14). */
export const SHELF_ZONE_ACCENTS = {
  kinematics: '#F2A33A',
  electricity: '#34C6F4',
  /** Dynamics (phase 2a, 2026-12-14): green, as its door outline and route stripe. */
  dynamics: '#3FBF7F',
  /** Energy & Momentum (phase 2b, 2026-12-15): orange, as its door outline and route stripe. */
  energy: '#E8892B',
  /** Optics (phase 2b, 2026-12-15): violet, as its door outline and route stripe. */
  optics: '#8A5CF0',
  /** Fluids, Heat & Gases (phase 2b, 2026-12-15): blue, as its door outline and route stripe. */
  matter: '#3B82F6',
  /** Oscillations & Waves and its ripple darkroom (phase 3, 2026-12-15): teal, as its door outline. */
  waves: '#2BB5A8',
  /** Magnetism & Nuclear (phase 2b, 2026-12-15): red, as its door outline and route stripe. */
  magnetism: '#D94848',
} as const;

const FACE_BG_TOP = '#121c26';
const FACE_BG_BOTTOM = '#1c2d3d';
const FACE_TITLE_COLOR = '#f2f6fa';
const FACE_SUBTITLE_COLOR = '#9eb3c7';
const BADGE_TEXT_COLOR = '#16212b';

/** Frame border width (m), corner radius (m) and machined bevel (m) of the slim panel. */
const FRAME_WIDTH = 0.006;
const PANEL_RADIUS = 0.016;
const FRAME_BEVEL = 0.0008;
const FRAME_CORE_DEPTH = 0.0144; // + 2 * 0.0008 bevel = 0.016 m total depth (wall clearance behind)
const FACE_Z = 0.0045; // recessed ~3.5 mm inside the +0.008 m front bezel lip
const BACK_DEPTH = 0.006;
const BACK_Z = -0.0045; // spans -0.0075 .. -0.0015 behind the recessed face
const ACCENT_BAR_HEIGHT = 0.003;
const ACCENT_BAR_DEPTH = 0.0035;
const ACCENT_BAR_Z = 0.0062;
/**
 * Gap between the sign's bottom edge and the shelf top below it (m). Every station-shelf (top
 * 1.45 m, sign y 1.52 m) and deep-shelf (top 1.80 m, sign y 1.87 m) in lab-placements.json shares
 * this exact 70 mm clearance, so the standoffs land cleanly on the shelf top on every unit.
 */
const STANDOFF_CLEARANCE = 0.07;

/**
 * A header sign again square to its wall, over the shelf (#481): flat on the long wall it was read
 * only from in front, never from the door. The same picture, larger, on both sides of a thin board.
 * Only on the walls beside the way in: on the one opposite the flat sign faces the door already, and
 * this one would be seen edge-on.
 */
const BLADE = { scale: 1.45, up: 1.25, gap: 0.03 };
/** The rooms entered along x (the wing's end); every other one along z. */
const ENTERED_ALONG_X: ReadonlySet<string> = new Set(['phys-optics']);

/** Tier chip rounded corner radius and subtle machined bevel (m). */
const CHIP_RADIUS = 0.007;
const CHIP_BEVEL = 0.0005;

/** Parsed display content for a station parts-shelf header sign. */
export interface ShelfSignContent {
  readonly code: string;
  readonly title: string;
  readonly subtitle: string;
  readonly accent: string;
}

/** Parsed display content for a small shelf tier chip (e.g. "PM1"). */
export interface ShelfTierContent {
  readonly text: string;
  readonly accent: string;
}

/** Minimal item shape read by the pure content helpers (unit-testable without full ItemDefinition). */
export type ShelfSignItemLike = Pick<ItemDefinition, 'id'> & {
  readonly visual: Pick<ItemDefinition['visual'], 'label'>;
};

/** Whether an item id is a station shelf header sign (`station-shelf-sign-*`). */
export function isShelfHeaderSign(itemId: string): boolean {
  return itemId.startsWith(SIGN_PREFIX);
}

/** Whether an item id is a station shelf tier label (`station-shelf-label-*`). */
export function isShelfTierLabel(itemId: string): boolean {
  return itemId.startsWith(TIER_PREFIX);
}

/**
 * Whether an item id is rendered by `ShelfSigns` (either a shelf header sign or a tier chip).
 * Used by `WorldRenderer` to skip the generic box + sticker label path so nothing draws twice.
 */
export function isShelfSignItem(itemId: string): boolean {
  return isShelfHeaderSign(itemId) || isShelfTierLabel(itemId);
}

/**
 * Returns the zone accent hex colour for a shelf placement's room:
 * - Kinematics (`phys-kinematics`): warm amber `#F2A33A`
 * - Electricity (`phys-electricity`) and Electric Field booth (`phys-field-booth`): electric cyan `#34C6F4`
 * - Dynamics (`phys-dynamics`): green `#3FBF7F`
 * - Energy & Momentum (`phys-energy`): orange `#E8892B`
 * - Optics (`phys-optics`): violet `#8A5CF0`
 * - Oscillations & Waves (`phys-waves`) and its ripple darkroom (`phys-ripple-booth`): teal `#2BB5A8`
 * - Magnetism & Nuclear (`phys-magnetism`): red `#D94848`
 */
export function shelfZoneAccent(roomId: string): string {
  if (roomId === 'phys-optics') return SHELF_ZONE_ACCENTS.optics;
  if (roomId === 'phys-dynamics') return SHELF_ZONE_ACCENTS.dynamics;
  if (roomId === 'phys-energy') return SHELF_ZONE_ACCENTS.energy;
  if (roomId === 'phys-matter') return SHELF_ZONE_ACCENTS.matter;
  if (roomId === 'phys-waves' || roomId === 'phys-ripple-booth') return SHELF_ZONE_ACCENTS.waves;
  if (roomId === 'phys-magnetism') return SHELF_ZONE_ACCENTS.magnetism;
  if (roomId === 'phys-electricity' || roomId === 'phys-field-booth') {
    return SHELF_ZONE_ACCENTS.electricity;
  }
  return SHELF_ZONE_ACCENTS.kinematics;
}

/**
 * Pure helper (N11, 2026-12-14): extracts the modern shelf sign's station badge code, experiment
 * title, uppercase shelf subtitle (e.g. `"KỆ LINH KIỆN · PM1–PM3"` / `"PARTS SHELF · PM1–PM3"`),
 * and room-driven zone accent from the item's existing `visual.label` data in `locale`.
 */
export function shelfSignContent(
  item: ShelfSignItemLike,
  roomId: string,
  locale: Language,
): ShelfSignContent {
  const label = item.visual.label;
  const raw = locale === 'vi' ? (label?.vi?.text ?? label?.text ?? '') : (label?.text ?? '');
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const headerLine = lines[0] ?? '';
  const fallbackCode = item.id.startsWith(SIGN_PREFIX)
    ? item.id.slice(SIGN_PREFIX.length).toUpperCase()
    : '';
  const dotIndex = headerLine.indexOf('·');
  const code = (dotIndex >= 0 ? headerLine.slice(0, dotIndex).trim() : fallbackCode).toUpperCase();
  const shelfKind =
    dotIndex >= 0
      ? headerLine.slice(dotIndex + 1).trim()
      : locale === 'vi'
        ? 'KỆ LINH KIỆN'
        : 'PARTS SHELF';
  const title = lines[1] ?? headerLine;
  const upperKind = shelfKind.toLocaleUpperCase(locale === 'vi' ? 'vi-VN' : 'en-US');
  const range = code ? ` · ${code}1–${code}3` : '';
  return {
    code,
    title,
    subtitle: `${upperKind}${range}`,
    accent: shelfZoneAccent(roomId),
  };
}

/** Pure helper: extracts the tier label chip text (e.g. `"PM1"`) and room zone accent. */
export function shelfTierContent(
  item: ShelfSignItemLike,
  roomId: string,
  locale: Language,
): ShelfTierContent {
  const label = item.visual.label;
  const raw = locale === 'vi' ? (label?.vi?.text ?? label?.text ?? '') : (label?.text ?? '');
  const fallback = item.id.startsWith(TIER_PREFIX)
    ? item.id.slice(TIER_PREFIX.length).toUpperCase()
    : '';
  return {
    text: raw.trim() || fallback,
    accent: shelfZoneAccent(roomId),
  };
}

interface SignGeometries {
  readonly frame: THREE.ExtrudeGeometry;
  readonly back: THREE.ExtrudeGeometry;
  readonly face: THREE.ShapeGeometry;
  /** The blade's two, back to back: one draw. */
  readonly faces: THREE.BufferGeometry;
  readonly standoffs: THREE.BufferGeometry;
  readonly accentBar: THREE.BoxGeometry;
}

interface ChipGeometries {
  readonly body: THREE.ExtrudeGeometry;
  readonly face: THREE.ShapeGeometry;
}

interface ShelfSignEntry {
  readonly entityId: string;
  readonly roomId: string;
  readonly root: THREE.Group;
  readonly faceMaterial: THREE.MeshStandardMaterial;
  readonly texture: THREE.CanvasTexture | null;
}

/**
 * Custom-drawn modern station parts-shelf signs and tier chips (N11, 2026-12-14).
 *
 * Follows the `ComingSoonSigns` lifecycle pattern in `WorldRenderer`:
 * - geometries (frame, backing, recessed rounded face, merged standoffs, accent bar, tier chip)
 *   and structural materials (satin aluminium, dark backing, brushed metal, zone accent strips)
 *   are created once and shared across all signs;
 * - each sign or chip owns one `PaintedTexture`, painted at its first draw and on a language change;
 * - zero Three.js lights and zero per-frame work (all transforms frozen via `makeStillTree`);
 * - each root joins room sleep (`sleep.adopt` + `objectsOf`), attach precompilation (`holdForAttach`),
 *   and frees its canvas texture and face material on `remove` and `dispose`.
 */
export class ShelfSigns {
  readonly group = new THREE.Group();
  private readonly entries = new Map<string, ShelfSignEntry>();
  private readonly signGeometries = new Map<string, SignGeometries>();
  private readonly chipGeometries = new Map<string, ChipGeometries>();
  private readonly accentBarMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly chipBodyMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly frameMaterial: THREE.MeshStandardMaterial;
  private readonly backMaterial: THREE.MeshStandardMaterial;
  private readonly standoffMaterial: THREE.MeshStandardMaterial;
  private language: Language = 'vi';

  constructor() {
    this.group.name = 'shelf-signs';
    // Satin-aluminium bezel: light metallic tone readable on Low/Medium without an env map.
    this.frameMaterial = new THREE.MeshStandardMaterial({
      color: '#cfd6dd',
      roughness: 0.34,
      metalness: 0.32,
    });
    // Dark anodised rear plate enclosing the recessed housing.
    this.backMaterial = new THREE.MeshStandardMaterial({
      color: '#18222c',
      roughness: 0.65,
      metalness: 0.25,
    });
    // Slightly darker brushed-steel standoffs for subtle contrast against the satin frame.
    this.standoffMaterial = new THREE.MeshStandardMaterial({
      color: '#9ba5b0',
      roughness: 0.32,
      metalness: 0.45,
    });
  }

  /**
   * Mounts a custom shelf header sign or tier chip when `entity.item.id` matches
   * `station-shelf-sign-*` or `station-shelf-label-*`. Returns `true` when handled (including if
   * already mounted) so `WorldRenderer.addEntity` skips building the generic box + sticker view.
   */
  add(
    entity: WorldEntity,
    locale: Language,
    onMounted?: (roomId: string, root: THREE.Group, texture: THREE.CanvasTexture | null) => void,
  ): boolean {
    const isSign = isShelfHeaderSign(entity.item.id);
    const isTier = !isSign && isShelfTierLabel(entity.item.id);
    if (!isSign && !isTier) return false;
    this.language = locale;
    if (this.entries.has(entity.id)) return true;

    const entry = isSign
      ? this.buildHeaderSign(entity, locale)
      : this.buildTierChip(entity, locale);

    this.group.add(entry.root);
    this.entries.set(entity.id, entry);

    onMounted?.(entity.roomId, entry.root, entry.texture);
    return true;
  }

  /**
   * Has every mounted sign painted again in `locale` at its next draw, onto its existing texture. Called by `WorldRenderer` on `LanguageChanged`.
   */
  setLanguage(locale: Language): void {
    if (locale === this.language) return;
    this.language = locale;
    for (const { texture } of this.entries.values()) if (texture) texture.needsUpdate = true;
  }

  /** All mounted sign/chip roots standing in `roomId`, so `RoomSleep` and light shows include them. */
  objectsOf(roomId: string): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const entry of this.entries.values()) {
      if (entry.roomId === roomId) out.push(entry.root);
    }
    return out;
  }

  /** Unmounts one entity's sign or chip and frees its per-sign face material and canvas texture. */
  remove(entityId: string): void {
    const entry = this.entries.get(entityId);
    if (!entry) return;
    entry.root.removeFromParent();
    entry.faceMaterial.dispose();
    entry.texture?.dispose();
    this.entries.delete(entityId);
  }

  /** Frees every mounted sign/chip plus all shared geometries and materials. */
  dispose(): void {
    for (const id of [...this.entries.keys()]) this.remove(id);
    for (const geo of this.signGeometries.values()) {
      geo.frame.dispose();
      geo.back.dispose();
      geo.face.dispose();
      geo.faces.dispose();
      geo.standoffs.dispose();
      geo.accentBar.dispose();
    }
    this.signGeometries.clear();
    for (const geo of this.chipGeometries.values()) {
      geo.body.dispose();
      geo.face.dispose();
    }
    this.chipGeometries.clear();
    for (const mat of this.accentBarMaterials.values()) mat.dispose();
    this.accentBarMaterials.clear();
    for (const mat of this.chipBodyMaterials.values()) mat.dispose();
    this.chipBodyMaterials.clear();
    this.frameMaterial.dispose();
    this.backMaterial.dispose();
    this.standoffMaterial.dispose();
  }

  private buildHeaderSign(entity: WorldEntity, locale: Language): ShelfSignEntry {
    const [w, h, d] = entity.item.visual.size;
    const geos = this.signGeometryFor(w, h, d);
    const content = shelfSignContent(entity.item, entity.roomId, locale);

    const innerW = Math.max(0.02, w - 2 * FRAME_WIDTH);
    const innerH = Math.max(0.02, h - 2 * FRAME_WIDTH);
    const texture = faceTexture(innerW, innerH, false, (canvas) => {
      paintHeaderCanvas(canvas, shelfSignContent(entity.item, entity.roomId, this.language));
    });

    // Matte self-lit face: high roughness avoids specular glare while emissiveMap keeps it crisp in dim rooms.
    const faceMaterial = new THREE.MeshStandardMaterial({
      color: texture ? '#ffffff' : FACE_BG_TOP,
      map: texture,
      roughness: 0.92,
      metalness: 0,
      emissive: texture ? '#ffffff' : FACE_BG_BOTTOM,
      emissiveMap: texture,
      emissiveIntensity: SIGN_EMISSIVE,
    });

    const root = new THREE.Group();
    root.name = `shelf-sign:${entity.id}`;
    root.position.fromArray(entity.pose.position);
    root.quaternion.fromArray(entity.pose.rotation);

    const frameMesh = new THREE.Mesh(geos.frame, this.frameMaterial);
    frameMesh.name = 'frame';
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;

    const backMesh = new THREE.Mesh(geos.back, this.backMaterial);
    backMesh.name = 'back';
    backMesh.position.z = BACK_Z;
    backMesh.castShadow = true;
    backMesh.receiveShadow = true;

    const standoffsMesh = new THREE.Mesh(geos.standoffs, this.standoffMaterial);
    standoffsMesh.name = 'standoffs';
    standoffsMesh.castShadow = true;
    standoffsMesh.receiveShadow = true;

    const faceMesh = new THREE.Mesh(geos.face, faceMaterial);
    faceMesh.name = 'face';
    faceMesh.position.z = FACE_Z;

    const accentMesh = new THREE.Mesh(geos.accentBar, this.accentBarMaterialFor(content.accent));
    accentMesh.name = 'accent-bar';
    accentMesh.position.set(0, -h / 2 + FRAME_WIDTH + ACCENT_BAR_HEIGHT / 2, ACCENT_BAR_Z);

    root.add(frameMesh, backMesh, standoffsMesh, faceMesh, accentMesh);
    const outX = Math.abs(new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion).x);
    if (outX > 0.5 !== ENTERED_ALONG_X.has(entity.roomId)) {
      root.add(this.blade(geos, faceMaterial, w));
    }
    makeStillTree(root);

    return {
      entityId: entity.id,
      roomId: entity.roomId,
      root,
      faceMaterial,
      texture,
    };
  }

  /** The sign's second copy, standing out from the wall above it: its board, a face on each side. */
  private blade(geos: SignGeometries, face: THREE.Material, w: number): THREE.Group {
    const blade = new THREE.Group();
    blade.name = 'blade';
    const back = new THREE.Mesh(geos.back, this.backMaterial);
    back.scale.z = 2; // both faces' plate in one
    blade.add(
      back,
      new THREE.Mesh(geos.faces, face),
      new THREE.Mesh(geos.frame, this.frameMaterial),
    );
    blade.rotation.y = Math.PI / 2;
    blade.scale.setScalar(BLADE.scale);
    blade.position.set(0, BLADE.up, (w / 2) * BLADE.scale + BLADE.gap);
    return blade;
  }

  private buildTierChip(entity: WorldEntity, locale: Language): ShelfSignEntry {
    const [w, h, d] = entity.item.visual.size;
    const geos = this.chipGeometryFor(w, h, d);
    const content = shelfTierContent(entity.item, entity.roomId, locale);

    const texture = faceTexture(w, h, true, (canvas) => {
      paintTierCanvas(canvas, shelfTierContent(entity.item, entity.roomId, this.language));
    });
    const faceMaterial = new THREE.MeshStandardMaterial({
      color: texture ? '#ffffff' : content.accent,
      map: texture,
      roughness: 0.85,
      metalness: 0,
      emissive: texture ? '#ffffff' : content.accent,
      emissiveMap: texture,
      emissiveIntensity: TIER_EMISSIVE,
    });

    const root = new THREE.Group();
    root.name = `shelf-tier-label:${entity.id}`;
    root.position.fromArray(entity.pose.position);
    root.quaternion.fromArray(entity.pose.rotation);

    const bodyMesh = new THREE.Mesh(geos.body, this.chipBodyMaterialFor(content.accent));
    bodyMesh.name = 'chip-body';
    bodyMesh.receiveShadow = true;

    const faceMesh = new THREE.Mesh(geos.face, faceMaterial);
    faceMesh.name = 'chip-face';
    faceMesh.position.z = d / 2 + 0.0003;

    root.add(bodyMesh, faceMesh);
    makeStillTree(root);

    return {
      entityId: entity.id,
      roomId: entity.roomId,
      root,
      faceMaterial,
      texture,
    };
  }

  private accentBarMaterialFor(accent: string): THREE.MeshStandardMaterial {
    let mat = this.accentBarMaterials.get(accent);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: accent,
        roughness: 0.4,
        metalness: 0,
        emissive: accent,
        emissiveIntensity: ACCENT_BAR_EMISSIVE,
      });
      this.accentBarMaterials.set(accent, mat);
    }
    return mat;
  }

  private chipBodyMaterialFor(accent: string): THREE.MeshStandardMaterial {
    let mat = this.chipBodyMaterials.get(accent);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: accent,
        roughness: 0.6,
        metalness: 0.05,
      });
      this.chipBodyMaterials.set(accent, mat);
    }
    return mat;
  }

  private signGeometryFor(w: number, h: number, d: number): SignGeometries {
    const key = `${w.toFixed(4)}x${h.toFixed(4)}x${d.toFixed(4)}`;
    let cached = this.signGeometries.get(key);
    if (cached) return cached;

    const r = Math.min(PANEL_RADIUS, w * 0.25, h * 0.25);
    const innerW = Math.max(0.02, w - 2 * FRAME_WIDTH);
    const innerH = Math.max(0.02, h - 2 * FRAME_WIDTH);
    const innerR = Math.max(0.002, r - FRAME_WIDTH);

    // Outer frame shrunk by bevelSize so final machined width/height stays exact w × h; inner hole
    // expanded by bevelSize so the visible recessed opening stays exact innerW × innerH.
    const frameShape = roundedRectShape(
      w - 2 * FRAME_BEVEL,
      h - 2 * FRAME_BEVEL,
      Math.max(0.002, r - FRAME_BEVEL),
    );
    frameShape.holes.push(
      roundedRectPath(
        innerW + 2 * FRAME_BEVEL,
        innerH + 2 * FRAME_BEVEL,
        Math.max(0.002, innerR + FRAME_BEVEL),
      ),
    );
    const frame = new THREE.ExtrudeGeometry(frameShape, {
      depth: FRAME_CORE_DEPTH,
      bevelEnabled: true,
      bevelThickness: FRAME_BEVEL,
      bevelSize: FRAME_BEVEL,
      bevelSegments: 2,
      curveSegments: 8,
    });
    frame.translate(0, 0, -FRAME_CORE_DEPTH / 2);

    const backShape = roundedRectShape(innerW + 0.002, innerH + 0.002, innerR + 0.001);
    const back = new THREE.ExtrudeGeometry(backShape, {
      depth: BACK_DEPTH,
      bevelEnabled: false,
      curveSegments: 6,
    });
    back.translate(0, 0, -BACK_DEPTH / 2);

    const face = roundedRectFaceGeometry(innerW, innerH, innerR);
    const out = face.clone().translate(0, 0, BACK_DEPTH + 0.001);
    const faces = mergeGeometries([out, out.clone().rotateY(Math.PI)]);
    const standoffs = buildStandoffsGeometry(w, h);
    const accentBar = new THREE.BoxGeometry(
      Math.max(0.04, w - 2 * r),
      ACCENT_BAR_HEIGHT,
      ACCENT_BAR_DEPTH,
    );

    cached = { frame, back, face, faces, standoffs, accentBar };
    this.signGeometries.set(key, cached);
    return cached;
  }

  private chipGeometryFor(w: number, h: number, d: number): ChipGeometries {
    const key = `${w.toFixed(4)}x${h.toFixed(4)}x${d.toFixed(4)}`;
    let cached = this.chipGeometries.get(key);
    if (cached) return cached;

    const r = Math.min(CHIP_RADIUS, w * 0.25, h * 0.42);
    const bevel = Math.min(CHIP_BEVEL, d * 0.2);
    const coreDepth = Math.max(0.0008, d - 2 * bevel);
    const bodyShape = roundedRectShape(w - 2 * bevel, h - 2 * bevel, Math.max(0.001, r - bevel));
    const body = new THREE.ExtrudeGeometry(bodyShape, {
      depth: coreDepth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 1,
      curveSegments: 6,
    });
    body.translate(0, 0, -coreDepth / 2);

    const faceInset = bevel * 1.4;
    const face = roundedRectFaceGeometry(
      Math.max(0.01, w - 2 * faceInset),
      Math.max(0.006, h - 2 * faceInset),
      Math.max(0.001, r - faceInset),
    );

    cached = { body, face };
    this.chipGeometries.set(key, cached);
    return cached;
  }
}

/** Counter-clockwise rounded rectangle shape centred at the origin (for +Z facing geometry). */
function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + cr, -hh);
  shape.lineTo(hw - cr, -hh);
  shape.absarc(hw - cr, -hh + cr, cr, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hh - cr);
  shape.absarc(hw - cr, hh - cr, cr, 0, Math.PI / 2, false);
  shape.lineTo(-hw + cr, hh);
  shape.absarc(-hw + cr, hh - cr, cr, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hh + cr);
  shape.absarc(-hw + cr, -hh + cr, cr, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/** Clockwise rounded rectangle path centred at the origin (for inner frame cutouts). */
function roundedRectPath(w: number, h: number, r: number): THREE.Path {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  const path = new THREE.Path();
  path.moveTo(-hw + cr, -hh);
  path.absarc(-hw + cr, -hh + cr, cr, Math.PI * 1.5, Math.PI, true);
  path.lineTo(-hw, hh - cr);
  path.absarc(-hw + cr, hh - cr, cr, Math.PI, Math.PI / 2, true);
  path.lineTo(hw - cr, hh);
  path.absarc(hw - cr, hh - cr, cr, Math.PI / 2, 0, true);
  path.lineTo(hw, -hh + cr);
  path.absarc(hw - cr, -hh + cr, cr, 0, -Math.PI / 2, true);
  path.lineTo(-hw + cr, -hh);
  return path;
}

/** Flat +Z-facing rounded rectangle with normalised [0..1] planar UVs for a canvas texture. */
function roundedRectFaceGeometry(w: number, h: number, r: number): THREE.ShapeGeometry {
  const geometry = new THREE.ShapeGeometry(roundedRectShape(w, h, r), 8);
  const pos = geometry.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + w / 2) / w;
    uv[i * 2 + 1] = (pos.getY(i) + h / 2) / h;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/**
 * Merges two slim cylindrical brushed-metal standoffs (post + top collar + flanged shelf-top foot)
 * into a single shared BufferGeometry. Foot back edge sits at z = -0.010 m so it stays clear of
 * the wall behind the shelf (-0.012 m) while landing cleanly at y = -h/2 - STANDOFF_CLEARANCE.
 */
function buildStandoffsGeometry(w: number, h: number): THREE.BufferGeometry {
  const offsetX = Math.min(0.36, w * 0.33);
  const shelfTopY = -h / 2 - STANDOFF_CLEARANCE;
  const postTopY = -h / 2 + 0.004; // tucked slightly into the bottom rail so there is no gap
  const postHeight = postTopY - shelfTopY;
  const footHeight = 0.005;
  const collarHeight = 0.006;

  const pieces: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const x = side * offsetX;
    const post = new THREE.CylinderGeometry(0.0065, 0.0065, postHeight, 12);
    post.translate(x, (shelfTopY + postTopY) / 2, 0);
    const collar = new THREE.CylinderGeometry(0.0095, 0.0095, collarHeight, 12);
    collar.translate(x, -h / 2 - collarHeight / 2, 0);
    const foot = new THREE.CylinderGeometry(0.013, 0.013, footHeight, 12);
    foot.translate(x, shelfTopY + footHeight / 2, 0.003);
    pieces.push(post, collar, foot);
  }
  for (const piece of pieces) piece.deleteAttribute('uv');
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return merged;
}

/** Allocates an offscreen canvas and matching sRGB CanvasTexture; returns nulls in headless tests. */
function faceTexture(
  w: number,
  h: number,
  isTier: boolean,
  paint: (canvas: HTMLCanvasElement) => void,
): PaintedTexture | null {
  if (typeof document === 'undefined') return null;
  const rawW = Math.round(w * LABEL_PX_PER_M);
  const cw = Math.min(LABEL_MAX_PX, isTier ? Math.max(TIER_MIN_PX, rawW) : Math.max(64, rawW));
  return new PaintedTexture(cw, Math.max(32, Math.round((cw * h) / w)), paint);
}

/** Rounded rectangle path helper for 2D canvas drawing (works without ctx.roundRect). */
function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const cr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

/** Measures `text` drawn with manual horizontal letter-spacing `tracking` (px). */
function measureTrackedText(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  let total = 0;
  let count = 0;
  for (const ch of text) {
    if (count > 0) total += tracking;
    total += ctx.measureText(ch).width;
    count++;
  }
  return total;
}

/** Draws `text` left-aligned at (x, y) with manual horizontal letter-spacing `tracking` (px). */
function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
): void {
  let cursor = x;
  for (const ch of text) {
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + tracking;
  }
}

/** Paints the modern station parts-shelf header face onto `canvas`. */
function paintHeaderCanvas(canvas: HTMLCanvasElement, content: ShelfSignContent): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width: cw, height: ch } = canvas;

  // Deep graphite/navy vertical gradient background.
  const bg = ctx.createLinearGradient(0, 0, 0, ch);
  bg.addColorStop(0, FACE_BG_TOP);
  bg.addColorStop(1, FACE_BG_BOTTOM);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cw, ch);

  // Subtle top bevel sheen inside the recessed face.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fillRect(0, 0, cw, Math.max(2, Math.round(ch * 0.012)));

  // Left: rounded-square zone-accent badge holding the station code in heavy bold.
  const padY = Math.round(ch * 0.14);
  const padX = Math.round(ch * 0.16);
  const badgeSize = ch - padY * 2;
  const badgeR = Math.round(badgeSize * 0.18);

  traceRoundedRect(ctx, padX, padY, badgeSize, badgeSize, badgeR);
  ctx.fillStyle = content.accent;
  ctx.fill();

  // Subtle inner highlight along the badge edge so it reads like anodised enamel.
  traceRoundedRect(
    ctx,
    padX + 1.5,
    padY + 1.5,
    badgeSize - 3,
    badgeSize - 3,
    Math.max(2, badgeR - 1.5),
  );
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = Math.max(1.5, ch * 0.009);
  ctx.stroke();

  if (content.code) {
    let codePx = badgeSize * 0.52;
    const codeMaxW = badgeSize * 0.82;
    ctx.font = `800 ${codePx.toFixed(1)}px system-ui, sans-serif`;
    const measured = ctx.measureText(content.code).width;
    if (measured > codeMaxW) codePx *= codeMaxW / measured;
    ctx.font = `800 ${codePx.toFixed(1)}px system-ui, sans-serif`;
    ctx.fillStyle = BADGE_TEXT_COLOR;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(content.code, padX + badgeSize / 2, padY + badgeSize / 2 + codePx * 0.03);
  }

  // Right column: experiment title, thin accent bar, and uppercase letter-spaced subtitle.
  const textX = padX + badgeSize + Math.round(ch * 0.19);
  const textMaxW = Math.max(40, cw - textX - padX);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  let titlePx = ch * 0.31;
  ctx.font = `600 ${titlePx.toFixed(1)}px system-ui, sans-serif`;
  const titleW = ctx.measureText(content.title).width;
  if (titleW > textMaxW) titlePx *= textMaxW / titleW;
  ctx.font = `600 ${titlePx.toFixed(1)}px system-ui, sans-serif`;
  ctx.fillStyle = FACE_TITLE_COLOR;
  ctx.fillText(content.title, textX, ch * 0.37);

  // Thin accent bar dividing title and subtitle, with a delicate muted rule extending across.
  const barY = Math.round(ch * 0.59);
  const barH = Math.max(3, Math.round(ch * 0.019));
  const accentSegW = Math.min(textMaxW * 0.45, Math.max(84, Math.round(ch * 0.52)));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fillRect(textX, barY, textMaxW, Math.max(1.5, Math.round(barH * 0.55)));
  ctx.fillStyle = content.accent;
  ctx.fillRect(textX, barY, accentSegW, barH);

  // Small, letter-spaced, uppercase muted subtitle (e.g. "KỆ LINH KIỆN · PM1–PM3").
  let subPx = ch * 0.135;
  let tracking = subPx * 0.14;
  ctx.font = `600 ${subPx.toFixed(1)}px system-ui, sans-serif`;
  const subW = measureTrackedText(ctx, content.subtitle, tracking);
  if (subW > textMaxW) {
    const scale = textMaxW / subW;
    subPx *= scale;
    tracking *= scale;
    ctx.font = `600 ${subPx.toFixed(1)}px system-ui, sans-serif`;
  }
  ctx.fillStyle = FACE_SUBTITLE_COLOR;
  drawTrackedText(ctx, content.subtitle, textX, ch * 0.77, tracking);

  // Subtle ambient bounce strip along the very bottom edge echoing the physical emissive bar.
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = content.accent;
  ctx.fillRect(
    0,
    ch - Math.max(4, Math.round(ch * 0.025)),
    cw,
    Math.max(4, Math.round(ch * 0.025)),
  );
  ctx.restore();
}

/** Paints a rounded zone-coloured tier chip face (e.g. "PM1") onto `canvas`. */
function paintTierCanvas(canvas: HTMLCanvasElement, content: ShelfTierContent): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width: cw, height: ch } = canvas;

  ctx.fillStyle = content.accent;
  ctx.fillRect(0, 0, cw, ch);

  // Subtle top highlight so the chip feels gently domed rather than flat.
  const sheen = ctx.createLinearGradient(0, 0, 0, ch);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
  sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, cw, ch);

  // Crisp inset hairline border.
  const inset = Math.max(3, Math.round(ch * 0.07));
  traceRoundedRect(ctx, inset, inset, cw - inset * 2, ch - inset * 2, Math.max(4, ch * 0.18));
  ctx.strokeStyle = 'rgba(22, 33, 43, 0.22)';
  ctx.lineWidth = Math.max(1.5, ch * 0.03);
  ctx.stroke();

  let fontPx = ch * 0.6;
  let tracking = fontPx * 0.06;
  const maxW = cw * 0.78;
  ctx.font = `800 ${fontPx.toFixed(1)}px system-ui, sans-serif`;
  const textW = measureTrackedText(ctx, content.text, tracking);
  if (textW > maxW) {
    const scale = maxW / textW;
    fontPx *= scale;
    tracking *= scale;
    ctx.font = `800 ${fontPx.toFixed(1)}px system-ui, sans-serif`;
  }
  const finalW = measureTrackedText(ctx, content.text, tracking);
  ctx.fillStyle = BADGE_TEXT_COLOR;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  drawTrackedText(ctx, content.text, (cw - finalW) / 2, ch * 0.53, tracking);
}
