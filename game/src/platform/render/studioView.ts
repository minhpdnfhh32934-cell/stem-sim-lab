import * as THREE from 'three';
import type { Vec3 } from '../../core/math';
import {
  dollyToward,
  forwardOf,
  orbitAbout,
  orbitPivot,
  pan,
  zoomFactor,
  zoomPoint,
  type OrbitPose,
} from '../../core/orbitCamera';
import { type FreeArea, fitDistance, freeArea, type Insets } from '../../core/studioFit';
import { firstMeshHit } from './pickMesh';

const ORIGIN: Readonly<Vec3> = [0, 0, 0];

/** A rectangle of the page's 3D view (CSS px from the host's top left). */
export interface StudioRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** What the window's own chrome covers of its edges (the line of hints): the model keeps off. */
  readonly insets?: Insets | undefined;
}

/** What drawing a studio needs from the device (the WebGL renderer). */
export interface StudioDevice {
  autoClear: boolean;
  clearDepth(): unknown;
  setScissorTest(on: boolean): void;
  setScissor(x: number, y: number, width: number, height: number): void;
  setViewport(x: number, y: number, width: number, height: number): void;
  getPixelRatio(): number;
  getDrawingBufferSize(target: THREE.Vector2): THREE.Vector2;
  render(scene: THREE.Object3D, camera: THREE.Camera): unknown;
}

/** The studio's plain backdrop and soft light (Phú 2026-12-03: plain, soft, no decoration). */
const BACKDROP = '#1d232b';
const FOV = 32;
/** Fallback framing margin when no rectangle is known yet (radii over sin(FOV / 2)). */
const MARGIN = 1.35;
/**
 * Phase N9 (a phone's model was drawn far too small): a model is first framed by its bounds'
 * corners as seen from the first view, to fill this share of the free area (the rectangle less the
 * line of hints) across or up, whichever is tighter: `core/studioFit.ts`.
 */
const FRAME_SHARE = 0.85;
/** Never nearer at first than this many radii. */
const LEAST_FIRST = 2.2;
/** The farthest from the model's centre (× the first distance), as before zoom-to-cursor. */
const FARTHEST = 6;
/** The nearest to the point zoomed to (× the model's radius). */
const NEAREST_POINT = 0.25;
/** The first three-quarter view: round the model (rad) and down onto it. */
const START_YAW = 0.7;
const START_PITCH = 0.42;
/** The drag's turn (rad per CSS px) and its pitch range (up from level), the wheel's rate. */
const TURN_X = 0.008;
const TURN_Y = 0.006;
const PITCH_MIN = -1.45;
const PITCH_MAX = 1.2;
const ZOOM_RATE = 0.001;
/**
 * The wheel's dolly is not done at once (Phú 2026-12-10: the zoom jumped notch by notch): each
 * notch is queued and the eye glides there with a lag of ZOOM_TAU s, towards the point last zoomed
 * at (which stays under the pointer all the way), the same path at any frame rate.
 */
const ZOOM_TAU = 0.09;

/**
 * A small studio (Phase N8a): one model on a plain backdrop under soft light, orbited by the hand —
 * the inspect window's piece, the assembly view's completed model. Drawn after the world's frame
 * into a rectangle of the same canvas with the same device (no second renderer, no second
 * context): only depth is cleared, the backdrop is a sphere drawn first, so it works the same on
 * WebGL and WebGPU. The model is a copy of the world's own views and props (a piece still in its
 * store drawn from the renderer's prop cache and palette: sharing their geometry and materials,
 * nothing of theirs is freed) or boxes it owns (`own`, an item without a prop), freed on `clear`.
 * Nothing is allocated per frame.
 */
export class StudioView {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
  private readonly pivot = new THREE.Group();
  private readonly backdropGeometry = new THREE.SphereGeometry(40, 24, 12);
  private readonly backdropMaterial = new THREE.MeshBasicMaterial({
    color: BACKDROP,
    side: THREE.BackSide,
    depthWrite: false,
  });
  private readonly ownedGeometry: THREE.BufferGeometry[] = [];
  private readonly ownedMaterial: THREE.Material[] = [];
  private readonly projected = new THREE.Vector3();
  private readonly fitTurn = new THREE.Quaternion();
  private readonly fitEuler = new THREE.Euler();
  private readonly box = new THREE.Box3();
  private readonly sphere = new THREE.Sphere();
  private readonly buffer = new THREE.Vector2();
  private rect: StudioRect | null = null;
  /** The camera (no roll; the model centred on the origin), what it zooms and pans by, and the pivot. */
  private readonly view: OrbitPose = { eye: [0, 0, 1], yaw: START_YAW, pitch: -START_PITCH };
  private readonly target: Vec3 = [0, 0, 0];
  private readonly pivotAt: Vec3 = [0, 0, 0];
  private readonly origin: Vec3 = [0, 0, 0];
  private readonly dir: Vec3 = [0, 0, 0];
  private readonly forward: Vec3 = [0, 0, 0];
  private readonly point: Vec3 = [0, 0, 0];
  private readonly hit: Vec3 = [0, 0, 0];
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly hits: THREE.Intersection[] = [];
  private radius = 0.2;
  /**
   * The first framing (Phase N9): the model's bounds' corners as seen from the first view (x right,
   * y up, z towards the eye, round its centre), the free area worked out, the first distance and
   * the rectangle it was worked out for.
   */
  private readonly corners = new Float64Array(24);
  private readonly viewArea: FreeArea = { halfW: 1, halfH: 1, dx: 0, dy: 0 };
  private firstDistance = 1;
  private readonly framedFor = new Float64Array(6).fill(Number.NaN);
  private lastFrame = -1;
  /** The wheel's dolly still to glide (log of the distance factor) and the point it heads for. */
  private zoomLeft = 0;
  private readonly zoomAt: Vec3 = [0, 0, 0];

  constructor() {
    const backdrop = new THREE.Mesh(this.backdropGeometry, this.backdropMaterial);
    backdrop.renderOrder = -1;
    backdrop.frustumCulled = false;
    // Soft and even: a sky–ground fill and one key light from the upper front left, no shadows;
    // Phase N8c: a soft light from behind on the right, so a dark piece (the light gate's black U)
    // stands off the dark backdrop by its edges.
    const fill = new THREE.HemisphereLight('#eef2f6', '#2a3038', 1.6);
    const key = new THREE.DirectionalLight('#ffffff', 1.6);
    key.position.set(-1.5, 2.5, 2);
    const rim = new THREE.DirectionalLight('#dce6f0', 1.8);
    rim.position.set(2, 1.5, -2.5);
    this.scene.add(backdrop, fill, key, rim, this.pivot);
  }

  /** Something is shown and has a place on the screen. */
  get active(): boolean {
    return this.rect !== null && this.pivot.children.length > 0;
  }

  /**
   * Shows `model` (its parts at their places in its own frame), centred and framed, turned to a
   * three-quarter view; `environment` lights its shiny parts as the room's reflections do.
   */
  show(model: THREE.Object3D, environment: THREE.Texture | null): void {
    this.clear();
    this.scene.environment = environment;
    this.pivot.add(model);
    model.updateMatrixWorld(true);
    this.box.setFromObject(model);
    if (this.box.isEmpty())
      this.box.set(new THREE.Vector3(-0.1, -0.1, -0.1), new THREE.Vector3(0.1, 0.1, 0.1));
    this.box.getBoundingSphere(this.sphere);
    model.position.sub(this.sphere.center);
    this.radius = Math.max(0.02, this.sphere.radius);
    // Its bounds' corners round its centre, turned into the first view's frame.
    this.fitTurn.setFromEuler(this.fitEuler.set(-START_PITCH, START_YAW, 0, 'YXZ')).invert();
    const { min, max } = this.box;
    for (let i = 0; i < 8; i++) {
      this.projected
        .set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
        .sub(this.sphere.center)
        .applyQuaternion(this.fitTurn);
      this.corners[i * 3] = this.projected.x;
      this.corners[i * 3 + 1] = this.projected.y;
      this.corners[i * 3 + 2] = this.projected.z;
    }
    this.framedFor.fill(Number.NaN);
    this.firstDistance = this.framing(this.rect);
    if (this.rect) this.framedOn(this.rect);
    const distance = this.base();
    const cos = Math.cos(START_PITCH);
    const { eye } = this.view;
    eye[0] = Math.sin(START_YAW) * cos * distance;
    eye[1] = Math.sin(START_PITCH) * distance;
    eye[2] = Math.cos(START_YAW) * cos * distance;
    this.view.yaw = START_YAW;
    this.view.pitch = -START_PITCH; // looking at the centre
    this.zoomLeft = 0;
    this.target.fill(0);
    this.pivotAt.fill(0);
  }

  /** The first distance to the model's centre (the first framing, for the rectangle now). */
  private base(): number {
    return this.firstDistance;
  }

  /**
   * The first distance for `rect`: without a place yet, MARGIN round its bounding sphere; else its
   * bounds filling FRAME_SHARE of the free area (aspect and chrome counted), never nearer than
   * LEAST_FIRST radii.
   */
  private framing(rect: StudioRect | null): number {
    const fov = THREE.MathUtils.degToRad(FOV);
    if (!rect) return (this.radius * MARGIN) / Math.sin(fov / 2);
    freeArea(rect.width, rect.height, rect.insets, this.viewArea);
    return Math.max(
      this.radius * LEAST_FIRST,
      fitDistance(this.corners, fov, rect.height, this.viewArea, FRAME_SHARE),
    );
  }

  /** Notes that the first framing is now `rect`'s (its size and its chrome). */
  private framedOn(rect: StudioRect): boolean {
    const f = this.framedFor;
    const i = rect.insets;
    const top = i?.top ?? 0;
    const right = i?.right ?? 0;
    const bottom = i?.bottom ?? 0;
    const left = i?.left ?? 0;
    if (
      f[0] === rect.width &&
      f[1] === rect.height &&
      f[2] === top &&
      f[3] === right &&
      f[4] === bottom &&
      f[5] === left
    )
      return false;
    f[0] = rect.width;
    f[1] = rect.height;
    f[2] = top;
    f[3] = right;
    f[4] = bottom;
    f[5] = left;
    return true;
  }

  /**
   * The first framing worked out again when the rectangle or its chrome has changed (the window
   * placed or resized): the view, its pivot and what the wheel heads for scaled round the centre
   * with it, so the model keeps its place on the screen as far zoomed as it was.
   */
  private reframe(rect: StudioRect): void {
    if (!this.framedOn(rect)) return;
    const before = this.firstDistance;
    this.firstDistance = this.framing(rect);
    const k = this.firstDistance / before;
    if (!(k > 0) || !Number.isFinite(k) || k === 1) return;
    for (const p of [this.view.eye, this.target, this.pivotAt, this.zoomAt]) {
      p[0] *= k;
      p[1] *= k;
      p[2] *= k;
    }
  }

  /** A geometry and material made for the shown model only: freed with it. */
  own(geometry: THREE.BufferGeometry, material: THREE.Material): void {
    this.ownedGeometry.push(geometry);
    this.ownedMaterial.push(material);
  }

  /** Takes the model away (what it owned freed; a copy of the world's views shares theirs). */
  clear(): void {
    this.pivot.clear();
    for (const g of this.ownedGeometry) g.dispose();
    for (const m of this.ownedMaterial) m.dispose();
    this.ownedGeometry.length = 0;
    this.ownedMaterial.length = 0;
    this.scene.environment = null;
  }

  /** Where it is drawn (CSS px of the host), or nowhere. */
  setRect(rect: StudioRect | null): void {
    this.rect = rect;
  }

  /**
   * A press at (`x`, `y`) CSS px of the host: the next drag turns round the model's point under it
   * (owner's request 2026-12-07, as Onshape), else round the last pivot.
   */
  grab(x: number, y: number): void {
    const hit = this.pick(x, y) ? this.hit : null;
    orbitPivot(hit, this.target, this.pivotAt);
    if (hit) orbitPivot(hit, this.target, this.target);
  }

  /** Turns the view round the pivot (its place on the screen kept): `dx`, `dy` CSS px of a drag. */
  orbit(dx: number, dy: number): void {
    orbitAbout(this.view, this.pivotAt, -dx * TURN_X, -dy * TURN_Y, PITCH_MIN, PITCH_MAX);
  }

  /**
   * Nearer or farther (a wheel's `deltaY`) towards the model's point under (`x`, `y`) CSS px of the
   * host (else the plane through the pivot facing the view), which stays under the pointer; never
   * nearer that point than NEAREST_POINT radii nor farther from the model than before.
   */
  zoom(deltaY: number, x: number, y: number): void {
    if (!this.rect) return;
    const hit = this.pick(x, y) ? this.hit : null;
    forwardOf(this.view, this.forward);
    zoomPoint(hit, this.origin, this.dir, this.target, this.forward, this.point);
    this.zoomAt[0] = this.point[0];
    this.zoomAt[1] = this.point[1];
    this.zoomAt[2] = this.point[2];
    this.zoomLeft += Math.log(zoomFactor(deltaY, ZOOM_RATE));
    if (hit) orbitPivot(hit, this.target, this.target);
  }

  /** Slides the view with a drag of `dx`, `dy` CSS px (right or middle button, or Shift). */
  pan(dx: number, dy: number): void {
    if (!this.rect) return;
    pan(this.view, this.target, dx, dy, THREE.MathUtils.degToRad(FOV), this.rect.height);
  }

  /**
   * The pointer's ray at (`x`, `y`) CSS px of the host into `origin`, `dir`, and the model's nearest
   * point on it into `hit`: true when the ray meets the model.
   */
  private pick(x: number, y: number): boolean {
    const rect = this.rect;
    if (!rect || !this.active) return false;
    this.place(rect);
    this.ndc.set(((x - rect.x) / rect.width) * 2 - 1, 1 - ((y - rect.y) / rect.height) * 2);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const { origin, direction } = this.raycaster.ray;
    this.origin[0] = origin.x;
    this.origin[1] = origin.y;
    this.origin[2] = origin.z;
    this.dir[0] = direction.x;
    this.dir[1] = direction.y;
    this.dir[2] = direction.z;
    return firstMeshHit(this.raycaster, this.pivot.children, this.hits, this.hit);
  }

  /** Advances the queued wheel dolly a frame (`now` ms). */
  private step(now: number): void {
    const dt = this.lastFrame < 0 ? 0 : Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.glide(dt);
  }

  /**
   * The queued wheel dolly a step `dt` s on: the eye towards (or away from) the point zoomed at by
   * a first-order share of what is left, all of it once nearly there; a limit reached ends it.
   */
  private glide(dt: number): void {
    const left = this.zoomLeft;
    if (left === 0) return;
    const step =
      Math.abs(left) < 1e-4 || dt >= ZOOM_TAU * 20
        ? left
        : left * (1 - Math.exp(-Math.max(0, dt) / ZOOM_TAU));
    if (step === 0) return;
    const k = dollyToward(
      this.view,
      this.zoomAt,
      Math.exp(step),
      this.radius * NEAREST_POINT,
      ORIGIN,
      this.base() * FARTHEST,
    );
    this.zoomLeft = Math.abs(Math.log(k) - step) > 1e-9 ? 0 : left - step;
  }

  /**
   * The camera where the view is, for a `rect`: its picture shifted so the model's centre is the
   * free area's (the line of hints at the foot lifts it), as if the lens were shifted — the same
   * shift for drawing and picking.
   */
  private place(rect: StudioRect): void {
    this.reframe(rect);
    const { eye, yaw, pitch } = this.view;
    const distance = Math.hypot(eye[0], eye[1], eye[2]);
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    this.camera.aspect = width / height;
    this.camera.position.set(eye[0], eye[1], eye[2]);
    this.camera.rotation.set(pitch, yaw, 0, 'YXZ');
    this.camera.near = Math.max(0.005, distance - this.radius * 4);
    this.camera.far = distance + 60;
    const area = freeArea(rect.width, rect.height, rect.insets, this.viewArea);
    if (area.dx !== 0 || area.dy !== 0)
      this.camera.setViewOffset(width, height, -area.dx, -area.dy, width, height);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /**
   * Draws the model into its rectangle of `device`'s canvas, the host being `hostWidth` ×
   * `hostHeight` CSS px; the device's viewport and scissor are put back after.
   */
  render(device: StudioDevice, hostWidth: number, hostHeight: number): void {
    const rect = this.rect;
    if (!rect || !this.active || hostWidth <= 0 || hostHeight <= 0) return;
    const ratio = device.getPixelRatio() || 1;
    device.getDrawingBufferSize(this.buffer);
    // The device's units: CSS px × (drawing buffer / (pixel ratio × CSS size)).
    const k = this.buffer.x / (ratio * hostWidth);
    const x = rect.x * k;
    const y = (hostHeight - rect.y - rect.height) * k; // from the bottom
    const w = Math.max(1, rect.width * k);
    const h = Math.max(1, rect.height * k);
    this.reframe(rect);
    this.step(performance.now());
    this.place(rect);
    const autoClear = device.autoClear;
    try {
      device.autoClear = false;
      device.clearDepth(); // the world's depth is not the studio's (its colour stays outside)
      device.setScissorTest(true);
      device.setScissor(x, y, w, h);
      device.setViewport(x, y, w, h);
      device.render(this.scene, this.camera);
    } finally {
      device.setScissorTest(false);
      // The whole canvas again: the drawing buffer in the device's units.
      device.setViewport(0, 0, this.buffer.x / ratio, this.buffer.y / ratio);
      device.autoClear = autoClear;
    }
  }

  dispose(): void {
    this.clear();
    this.backdropGeometry.dispose();
    this.backdropMaterial.dispose();
  }
}
