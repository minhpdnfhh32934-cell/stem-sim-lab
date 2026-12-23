import * as THREE from 'three';
import { rayBox, rotate, type Quat, type Vec3 } from '../../core/math';
import {
  dollyToward,
  forwardOf,
  lookAlong,
  orbitAbout,
  orbitPivot,
  pan,
  zoomFactor,
  zoomPoint,
  type OrbitPose,
} from '../../core/orbitCamera';
import type { Game } from '../../game/Game';
import { quarterOf, wrapAngle } from '../../gameplay/experiment/fitting';
import type { DropSocket } from '../../gameplay/experiment/StationSystem';
import { headingOf } from '../../gameplay/interaction/hold';
import type { WornOn } from '../../gameplay/item';
import type { AttachKind } from '../../simulation/experiment';
import { AssemblyHandRig, HAND_GRASP_OFFSET } from './assemblyHandRig';
import {
  createHandTimelineSample,
  prefersReducedMotion,
  sampleAssemblyHand,
} from './assemblyHandTimeline';
import { firstMeshHit } from './pickMesh';

/** Seconds to glide from the player's eye to the close-up and back (as the Explain view). */
const GLIDE_S = 0.45;
/** The close-up's first look down (rad) and its range; an apparatus taller than wide: nearly level. */
const PITCH = 0.62;
const PITCH_TALL = 0.18;
const PITCH_MIN = 0.12;
const PITCH_MAX = 1.45;
/** Nearest and farthest (m) the close-up comes to the apparatus' centre. */
const NEAREST_M = 0.3;
const FARTHEST_M = 4.5;
/** The nearest (m) the wheel comes to the point it zooms to (owner's request 2026-12-07). */
const NEAREST_POINT_M = 0.1;
/** A drag's turn (rad per CSS px) round and up, the wheel's rate (per unit of `deltaY`). */
const TURN_X = 0.008;
const TURN_Y = 0.006;
const ZOOM_RATE = 0.0012;
/**
 * The sphere round the apparatus as drawn framed with this much room in the stage, at first
 * (Phase N8c: the old fixed 2.6 radii framed the air track at a quarter of the stage's width, the
 * bench and its neighbours round it).
 */
const FIT = 1.1;
/** Behind the apparatus the world is cut away this far (× its radius) past it: a plain backdrop. */
const BACK_CUT = 1.2;
/** The world camera's far plane when nothing is framed (WorldRenderer's). */
const WORLD_FAR = 200;
/** The one accent colour of the windows (styles.css --accent): sockets, the piece in hand. */
const ACCENT = '#4fb3d9';
/**
 * What letting a dragged piece go on the socket under the pointer would do (owner's feedback
 * 2026-12-04): muted green it goes there, red it cannot go there (the reason is said). A piece that
 * goes there wrongly shows green too: like a real bench, the place does not tell; the run does
 * (wrong setups run physically wrong, the notices say why).
 */
const RIGHT = '#6cc28a';
const REFUSED = '#e06c5f';
/** How long (s) a piece just fitted is outlined, growing out and fading. */
const SNAP_S = 0.4;

/** One socket's outline (a box's edges, the shared unit box scaled to the piece it is for). */
interface Outline {
  readonly socket: DropSocket;
  readonly line: THREE.LineSegments;
  /** "<holder id>/<mount id>", as the next action names its socket. */
  readonly key: string;
}

/**
 * The assembly view's close-up (Phase N8a): the world's own camera glides from the player's eye to
 * an orbit round the apparatus (drag: `grab` then `orbit` round the point under the press; wheel:
 * `zoom` towards the point under the pointer; `pan`: Onshape-like, owner's request 2026-12-07),
 * framed left of the column (`shift`),
 * the world behind it cut away by the far plane onto the plain studio backdrop; the empty sockets
 * outlined in the accent colour, the one the pointer is on brighter, and the held piece's box on it
 * as it would sit (its heading to the nearest quarter turn). The pointer's ray through this camera
 * is what the hands aim along (`ray`, the AssemblySystem's `pointer`). The outlines share one
 * geometry and a few materials; positions are refreshed in place each frame, sockets on changes.
 *
 * Owner's feedback 2026-12-04: every socket a piece is put on by hand is outlined (the drop targets,
 * `assembly.targets()`); the next action's socket glows (a slow pulse), or the fitted piece whose
 * finishing action is next is outlined; a dragged piece is drawn see-through under the pointer —
 * snapped onto the socket it is over, square to it — and that socket says what letting go would do
 * (green, red); a piece just fitted is outlined growing out and fading.
 */
export class AssemblyStage {
  /** The outlines, in the world scene (WorldRenderer adds it). */
  readonly group = new THREE.Group();
  private readonly unitEdges = edgesOfUnitBox();
  private readonly emptyLook = new THREE.LineBasicMaterial({
    color: ACCENT,
    transparent: true,
    opacity: 0.45,
  });
  private readonly hoverLook = new THREE.LineBasicMaterial({ color: ACCENT });
  private readonly heldLook = new THREE.LineBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.85,
  });
  private readonly held = new THREE.LineSegments(this.unitEdges, this.heldLook);
  private readonly nextLook = new THREE.LineBasicMaterial({ color: ACCENT, transparent: true });
  private readonly rightLook = new THREE.LineBasicMaterial({ color: RIGHT });
  private readonly refusedLook = new THREE.LineBasicMaterial({ color: REFUSED });
  private readonly snapLook = new THREE.LineBasicMaterial({
    color: '#ffffff',
    transparent: true,
  });
  private readonly ghostLook = new THREE.MeshBasicMaterial({
    color: 0xe8f6ff,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  /** The fitted piece whose finishing action is next, outlined; a piece just fitted, outlined. */
  private readonly nextBox = new THREE.LineSegments(this.unitEdges, this.nextLook);
  private readonly snapBox = new THREE.LineSegments(this.unitEdges, this.snapLook);
  /** The dragged piece's see-through copy (its view's geometry shared), and whose it is. */
  private ghost: THREE.Object3D | null = null;
  private ghostOf: string | null = null;
  /** The next action's socket ("<holder>/<mount>") and the piece to finish, read on changes. */
  private nextSocket: string | null = null;
  private nextEntity: string | null = null;
  private snap: { entityId: string; t: number } | null = null;
  private clock = 0;
  private readonly projected = new THREE.Vector3();
  private outlines: Outline[] = [];
  private stationId: string | null = null;
  private amount = 0;
  /** The first framing's turn round the apparatus and look down (rad), set on opening. */
  private yaw = 0;
  private pitch = PITCH;
  private distance = 1;
  /**
   * The close-up's camera after framing (owner's request 2026-12-07, as Onshape): eye and heading
   * (no roll), what an empty-space zoom or a pan goes by (`target`), and what a drag turns round
   * (`pivotAt`); all relative to the apparatus' position (`base`).
   */
  private readonly view: OrbitPose = { eye: [0, 0, 1], yaw: 0, pitch: -PITCH };
  private readonly target: Vec3 = [0, 0, 0];
  private readonly pivotAt: Vec3 = [0, 0, 0];
  private readonly base = new THREE.Vector3();
  private readonly hit: Vec3 = [0, 0, 0];
  private readonly zoomAt: Vec3 = [0, 0, 0];
  private readonly forward: Vec3 = [0, 0, 0];
  private readonly hits: THREE.Intersection[] = [];
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private fovY = 1;
  private radius = 0.5;
  private shiftX = 0.25;
  private shiftY = 0;
  /** The first distance is fitted to the stage on the first framed frame (it needs the camera). */
  private fitted = false;
  private readonly center = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly goalTurn = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly at: Vec3 = [0, 0, 0];
  private readonly half: Vec3 = [0, 0, 0];
  private readonly eye: Vec3 = [0, 0, 0];
  private readonly dir: Vec3 = [0, 0, 0];
  private readonly heldTurn: Quat = [0, 0, 0, 1];
  /** The framed sphere's centre from the apparatus' origin (its drawn view's bounds), and a box for it. */
  private readonly offset = new THREE.Vector3();
  private readonly bounds = new THREE.Box3();
  private readonly sphere = new THREE.Sphere();
  /** Articulated first-person hand rig and zero-allocation scratch for assembly action playback. */
  private readonly handRig = new AssemblyHandRig();
  private readonly handSample = createHandTimelineSample();
  private readonly handAnim: {
    active: boolean;
    entityId: string;
    kind: AttachKind;
    t: number;
    reducedMotion: boolean;
    isFinish: boolean;
  } = {
    active: false,
    entityId: '',
    kind: 'place',
    t: 0,
    reducedMotion: false,
    isFinish: false,
  };
  private pickupEntityId: string | null = null;
  private readonly pickupPos = new THREE.Vector3();
  private readonly pickupQuat = new THREE.Quaternion();
  private readonly animFromPos = new THREE.Vector3();
  private readonly animToPos = new THREE.Vector3();
  private readonly animFromQuat = new THREE.Quaternion();
  private readonly animToQuat = new THREE.Quaternion();
  private readonly animApproach = new THREE.Vector3();
  private readonly animLateral = new THREE.Vector3();
  private readonly animPartPos = new THREE.Vector3();
  private readonly animPartQuat = new THREE.Quaternion();
  private readonly animHandQuat = new THREE.Quaternion();
  private readonly animBasis = new THREE.Matrix4();
  private readonly animSide = new THREE.Vector3();
  private readonly animUp = new THREE.Vector3();
  private readonly animSpin = new THREE.Quaternion();
  private readonly animGraspWorld = new THREE.Vector3();

  /**
   * `viewOf`: the apparatus' drawn view (its rig, a pendulum's stand), framed by its bounds: its item
   * box can be only its base (Phase N8c: the pendulum's stand is a 1.6 m plate on the floor).
   */
  constructor(
    private readonly game: Game,
    private readonly viewOf: (entityId: string) => THREE.Object3D | null = () => null,
  ) {
    for (const box of [this.held, this.nextBox, this.snapBox]) {
      box.visible = false;
      box.frustumCulled = false;
      this.group.add(box);
    }
    this.handRig.root.frustumCulled = false;
    this.group.add(this.handRig.root);
    this.group.visible = false;
  }

  /** Entity id currently animated by the detailed assembly hand, or null. */
  get animatingEntity(): string | null {
    return this.handAnim.active ? this.handAnim.entityId : null;
  }

  /** Remembers a piece's loose pose when its drag starts, so the hand reaches there on drop. */
  rememberPickup(entityId: string | null): void {
    this.pickupEntityId = entityId;
    if (!entityId) return;
    const entity = this.game.world.entity(entityId);
    if (!entity) return;
    const [x, y, z] = entity.pose.position;
    const [qx, qy, qz, qw] = entity.pose.rotation;
    this.pickupPos.set(x, y, z);
    this.pickupQuat.set(qx, qy, qz, qw);
  }

  /**
   * Plays the detailed 8-phase articulated hand animation for fitting or finishing `entityId`.
   * During an attach action (`isFinish = false`), the piece's 3D view moves with the hand until
   * release, then rests at its exact authoritative pose.
   */
  playHandAction(entityId: string, kind: AttachKind, isFinish = false): void {
    this.stopHandAction();
    const entity = this.game.world.entity(entityId);
    if (!entity) return;
    const [tx, ty, tz] = entity.pose.position;
    const [tqx, tqy, tqz, tqw] = entity.pose.rotation;
    this.animToPos.set(tx, ty, tz);
    this.animToQuat.set(tqx, tqy, tqz, tqw);

    // Approach axis: from the socket out towards the close-up camera, tilted gently upward.
    this.animApproach.subVectors(this.goal, this.animToPos);
    if (this.animApproach.lengthSq() < 1e-6) this.animApproach.set(0, 0.5, 1);
    else this.animApproach.normalize();
    this.animApproach.y += 0.35;
    this.animApproach.normalize();

    this.animLateral.crossVectors(this.up, this.animApproach);
    if (this.animLateral.lengthSq() < 1e-6) this.animLateral.set(1, 0, 0);
    else this.animLateral.normalize();

    if (isFinish) {
      this.animFromPos.copy(this.animToPos);
      this.animFromQuat.copy(this.animToQuat);
    } else {
      const dist =
        this.pickupEntityId === entityId ? this.pickupPos.distanceTo(this.animToPos) : Infinity;
      if (dist >= 0.05 && dist <= 0.75) {
        this.animFromPos.copy(this.pickupPos);
        this.animFromQuat.copy(this.pickupQuat);
      } else {
        this.animFromPos
          .copy(this.animToPos)
          .addScaledVector(this.animLateral, 0.16)
          .addScaledVector(this.animApproach, 0.14);
        this.animFromQuat.copy(this.animToQuat);
      }
    }

    this.refreshHandAppearance();
    this.handAnim.active = true;
    this.handAnim.entityId = entityId;
    this.handAnim.kind = kind;
    this.handAnim.t = 0;
    this.handAnim.reducedMotion = prefersReducedMotion();
    this.handAnim.isFinish = isFinish;
  }

  /** Ends any active hand animation and restores the animated piece's authoritative view pose. */
  stopHandAction(): void {
    if (!this.handAnim.active) {
      this.handRig.root.visible = false;
      return;
    }
    if (!this.handAnim.isFinish) {
      this.restoreEntityView(this.handAnim.entityId);
    }
    this.handAnim.active = false;
    this.handAnim.entityId = '';
    this.handRig.root.visible = false;
  }

  /** A piece just fitted by a drop (`AssemblyDropped`): outlined growing out and fading. */
  snapAt(entityId: string): void {
    this.snap = { entityId, t: 0 };
  }

  /**
   * Where the next action points on the model (the piece to finish, else the socket to fill) on the
   * screen: CSS px of a `width` × `height` view into `out`; false when there is none or it is not in
   * view (behind the camera, or the close-up not framed). Every frame: no allocation.
   */
  anchor(camera: THREE.Camera, width: number, height: number, out: [number, number]): boolean {
    if (this.amount < 1 || !this.group.visible) return false;
    const p = this.projected;
    const entity = this.nextEntity ? this.game.world.entity(this.nextEntity) : undefined;
    if (entity) {
      const [x, y, z] = entity.pose.position;
      p.set(x, y + entity.item.visual.size[1] / 2, z);
    } else {
      let outline: Outline | null = null;
      for (const o of this.outlines) if (o.key === this.nextSocket) outline = o;
      if (!outline?.line.visible) return false;
      p.copy(outline.line.position);
      p.y += outline.socket.size[1] / 2;
    }
    p.project(camera);
    if (p.z > 1 || p.z < -1) return false;
    out[0] = ((p.x + 1) / 2) * width;
    out[1] = ((1 - p.y) / 2) * height;
    return true;
  }

  /** How far into the close-up (0 the player's eye, 1 framed). */
  get blend(): number {
    return this.amount;
  }

  /** The framed apparatus' centre (world) and radius (m), while a view is open (Phase N8c). */
  focus(out: Vec3): number {
    const position = this.stationId ? this.game.world.entity(this.stationId)?.pose.position : null;
    out[0] = (position?.[0] ?? 0) + this.offset.x;
    out[1] = (position?.[1] ?? 0) + this.offset.y;
    out[2] = (position?.[2] ?? 0) + this.offset.z;
    return this.radius;
  }

  /** Where the apparatus is drawn: `x` of the view's half-width right of it, `y` of its half-height below. */
  shift(x: number, y: number): void {
    // The stage changed (a resize, a phone turned): framed again for it.
    if (x !== this.shiftX || y !== this.shiftY) this.fitted = false;
    this.shiftX = x;
    this.shiftY = y;
  }

  /**
   * A press at (`x`, `y`) CSS px of a `width` × `height` view: the next drag turns round the drawn
   * point under it among `roots` (owner's request 2026-12-07, as Onshape), else round the last one.
   */
  grab(
    x: number,
    y: number,
    width: number,
    height: number,
    camera: THREE.Camera,
    roots: readonly THREE.Object3D[],
  ): void {
    const hit = this.pick(x, y, width, height, camera, roots) ? this.hit : null;
    orbitPivot(hit, this.target, this.pivotAt);
    if (hit) orbitPivot(hit, this.target, this.target);
  }

  /** Turns the close-up round the pivot (its place on the screen kept): `dx`, `dy` CSS px of a drag. */
  orbit(dx: number, dy: number): void {
    if (!this.fitted) return;
    orbitAbout(this.view, this.pivotAt, -dx * TURN_X, -dy * TURN_Y, -PITCH_MAX, -PITCH_MIN);
  }

  /**
   * Nearer or farther (a wheel's `deltaY`) towards the drawn point under (`x`, `y`) CSS px among
   * `roots` (else the plane through the target facing the view), which stays under the pointer;
   * never nearer it than NEAREST_POINT_M nor farther than FARTHEST_M from the apparatus' centre.
   */
  zoom(
    deltaY: number,
    x: number,
    y: number,
    width: number,
    height: number,
    camera: THREE.Camera,
    roots: readonly THREE.Object3D[],
  ): void {
    if (!this.fitted) return;
    const hit = this.pick(x, y, width, height, camera, roots) ? this.hit : null;
    forwardOf(this.view, this.forward);
    if (this.amount >= 1 && width > 0 && height > 0) {
      // The pointer's ray (pick's `eye`, `dir`).
      zoomPoint(hit, this.eye, this.dir, this.target, this.forward, this.zoomAt);
    } else {
      // Still gliding in: towards the target, along the view.
      zoomPoint(null, this.view.eye, this.forward, this.target, this.forward, this.zoomAt);
    }
    const center = this.half;
    center[0] = this.offset.x;
    center[1] = this.offset.y;
    center[2] = this.offset.z;
    dollyToward(
      this.view,
      this.zoomAt,
      zoomFactor(deltaY, ZOOM_RATE),
      NEAREST_POINT_M,
      center,
      FARTHEST_M,
    );
    if (hit) orbitPivot(hit, this.target, this.target);
  }

  /** Slides the close-up with a drag of `dx`, `dy` CSS px on a view `height` CSS px tall. */
  pan(dx: number, dy: number, height: number): void {
    if (this.fitted) pan(this.view, this.target, dx, dy, this.fovY, height);
  }

  /**
   * The pointer's ray at (`x`, `y`) into `eye` and `dir` (relative to the apparatus) and the nearest
   * drawn point of `roots` on it into `hit` (relative): true when it meets one. Only when framed.
   */
  private pick(
    x: number,
    y: number,
    width: number,
    height: number,
    camera: THREE.Camera,
    roots: readonly THREE.Object3D[],
  ): boolean {
    if (this.amount < 1 || !this.ray(x, y, width, height, camera, this.eye, this.dir)) return false;
    this.raycaster.far = camera instanceof THREE.PerspectiveCamera ? camera.far : Infinity;
    const found = firstMeshHit(this.raycaster, roots, this.hits, this.hit);
    this.raycaster.far = Infinity;
    const b = this.base;
    this.eye[0] -= b.x;
    this.eye[1] -= b.y;
    this.eye[2] -= b.z;
    if (found) {
      this.hit[0] -= b.x;
      this.hit[1] -= b.y;
      this.hit[2] -= b.z;
    }
    return found;
  }

  /** Reads the open view's sockets again (opened, a piece fitted or taken off): outlines made or kept. */
  refresh(): void {
    // Every socket a piece is put on by hand (owner's feedback 2026-12-04: the drop targets).
    const sockets = this.game.assembly.targets();
    for (let i = 0; i < Math.max(sockets.length, this.outlines.length); i++) {
      const socket = sockets[i];
      const had = this.outlines[i];
      if (!socket) {
        if (had) this.group.remove(had.line);
        continue;
      }
      const line = had?.line ?? new THREE.LineSegments(this.unitEdges, this.emptyLook);
      line.frustumCulled = false;
      if (!had) this.group.add(line);
      line.scale.set(socket.size[0] || 0.05, socket.size[1] || 0.05, socket.size[2] || 0.05);
      this.outlines[i] = { socket, line, key: `${socket.holder.id}/${socket.mount.id}` };
    }
    this.outlines.length = sockets.length;
    // What the next action points at, read on the change (never per frame).
    const open = this.game.assembly.current;
    const next = open ? this.game.assembly.guide(open.stationId, true) : null;
    this.nextSocket = next?.socket ?? null;
    // The piece to finish, the piece a hand step works (slid, turned, adjusted), and after the
    // assembly the piece to set, to start the run with, to read the results on: outlined, pulsing —
    // the guide card's target (docs/guide-style.md).
    this.nextEntity =
      next?.kind === 'finish' ||
      next?.kind === 'step' ||
      next?.kind === 'setting' ||
      next?.kind === 'run' ||
      next?.kind === 'running' ||
      next?.kind === 'results'
        ? next.entityId
        : null;
  }

  /**
   * One frame (after the world camera is at the player's eye): frames the open view's apparatus,
   * gliding there and back, cuts the world off behind it, poses the outlines. True while the close-up
   * shows anything (the player's hands and body are then hidden).
   */
  update(camera: THREE.PerspectiveCamera, dt: number): boolean {
    const open = this.game.state.session.assembly ?? null;
    const id = open?.stationId ?? null;
    if (id !== this.stationId) this.start(id);
    const entity = id ? this.game.world.entity(id) : undefined;
    const step = dt / GLIDE_S;
    this.amount = entity ? Math.min(1, this.amount + step) : Math.max(0, this.amount - step);
    this.group.visible = entity !== undefined && this.amount > 0.5;
    if (this.amount <= 0) {
      if (camera.far !== WORLD_FAR) {
        camera.far = WORLD_FAR;
        camera.updateProjectionMatrix();
      }
      return false;
    }
    if (entity) this.aim(entity.pose.position, camera);
    const t = this.amount * this.amount * (3 - 2 * this.amount); // smoothstep
    camera.position.lerp(this.goal, t);
    camera.quaternion.slerp(this.goalTurn, t);
    camera.updateMatrixWorld();
    // Framed: the room behind the apparatus is cut away (the plain backdrop shows there).
    const { eye } = this.view;
    const toCenter = Math.hypot(
      eye[0] - this.offset.x,
      eye[1] - this.offset.y,
      eye[2] - this.offset.z,
    );
    const far = this.amount >= 1 ? toCenter + this.radius * BACK_CUT : WORLD_FAR;
    if (camera.far !== far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    this.clock += dt;
    if (this.group.visible) {
      this.pose();
      this.poseGuides(dt);
      this.stepHandAction(dt);
    } else {
      if (this.ghost) this.ghost.visible = false;
      this.handRig.root.visible = false;
    }
    return true;
  }

  /**
   * The pointer's ray at (`x`, `y`) CSS px of a `width` × `height` view through the close-up's
   * camera, into `origin` and `dir` (unit); false while nothing is framed.
   */
  ray(
    x: number,
    y: number,
    width: number,
    height: number,
    camera: THREE.Camera,
    origin: Vec3,
    dir: Vec3,
  ): boolean {
    if (this.amount <= 0 || width <= 0 || height <= 0) return false;
    this.ndc.set((x / width) * 2 - 1, 1 - (y / height) * 2);
    this.raycaster.setFromCamera(this.ndc, camera);
    const { origin: o, direction: d } = this.raycaster.ray;
    origin[0] = o.x;
    origin[1] = o.y;
    origin[2] = o.z;
    dir[0] = d.x;
    dir[1] = d.y;
    dir[2] = d.z;
    return true;
  }

  dispose(): void {
    this.stopHandAction();
    this.handRig.dispose();
    this.group.clear();
    this.outlines = [];
    this.unitEdges.dispose();
    this.dropGhost();
    for (const m of [
      this.emptyLook,
      this.hoverLook,
      this.heldLook,
      this.nextLook,
      this.rightLook,
      this.refusedLook,
      this.snapLook,
      this.ghostLook,
    ]) {
      m.dispose();
    }
  }

  /** A view opened (from the player's side of the apparatus) or closed. */
  private start(id: string | null): void {
    this.stopHandAction();
    this.pickupEntityId = null;
    this.stationId = id;
    const entity = id ? this.game.world.entity(id) : undefined;
    if (!entity) {
      this.refresh();
      return;
    }
    this.refreshHandAppearance();
    const [w, h, d] = entity.item.visual.size;
    const [x, y, z] = entity.pose.position;
    // Framed by what is drawn (once, on opening): its view's bounds, else its item box.
    const view = this.viewOf(entity.id);
    if (view) this.bounds.setFromObject(view);
    else this.bounds.makeEmpty();
    let tall = h > Math.max(w, d);
    if (this.bounds.isEmpty()) {
      this.radius = Math.max(0.2, Math.hypot(w, h, d) / 2);
      this.offset.set(0, 0.06, 0);
    } else {
      this.bounds.getBoundingSphere(this.sphere);
      this.radius = Math.max(0.2, this.sphere.radius);
      this.offset.set(this.sphere.center.x - x, this.sphere.center.y - y, this.sphere.center.z - z);
      const { min, max } = this.bounds;
      tall = max.y - min.y > Math.max(max.x - min.x, max.z - min.z);
    }
    const p = this.game.state.player.position;
    this.yaw = Math.atan2(p[0] - x, p[2] - z);
    this.pitch = tall ? PITCH_TALL : PITCH;
    this.fitted = false;
    this.refresh();
  }

  /**
   * The close-up's pose by the apparatus at `position` into `goal` and `goalTurn` (in place): framed
   * on the first framed frame, then wherever the hand has turned, zoomed and slid it.
   */
  private aim(position: Readonly<Vec3>, camera: THREE.PerspectiveCamera): void {
    this.base.set(position[0], position[1], position[2]);
    this.fovY = THREE.MathUtils.degToRad(camera.fov);
    if (!this.fitted) this.frame(camera);
    const { eye } = this.view;
    this.goal.set(this.base.x + eye[0], this.base.y + eye[1], this.base.z + eye[2]);
    this.goalTurn.setFromEuler(this.euler.set(this.view.pitch, this.view.yaw, 0, 'YXZ'));
  }

  /**
   * The first framing (on opening, on a new stage shape): round the apparatus' centre at the opening
   * turn and look down, the sphere round it fitted in the stage and looked at aside of it (left of
   * the column, or above it on a narrow screen); the pivot and target its centre.
   */
  private frame(camera: THREE.PerspectiveCamera): void {
    this.center.copy(this.base).add(this.offset);
    const cos = Math.cos(this.pitch);
    const sx = Math.sin(this.yaw) * cos;
    const sy = Math.sin(this.pitch);
    const sz = Math.cos(this.yaw) * cos;
    // Looked at aside of it, so it stands left of the column (or above it on a narrow screen).
    const vertical = THREE.MathUtils.degToRad(camera.fov) / 2;
    const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
    // The sphere fitted in the stage: its share of the canvas each way (the column, the hotbar).
    const up = Math.atan(Math.tan(vertical) * (1 - this.shiftY));
    const across = Math.atan(Math.tan(horizontal) * (1 - this.shiftX));
    const half = Math.min(up, across);
    this.distance = THREE.MathUtils.clamp(
      (this.radius * FIT) / Math.sin(half),
      NEAREST_M,
      FARTHEST_M,
    );
    this.fitted = true;
    this.goal.set(
      this.center.x + sx * this.distance,
      this.center.y + sy * this.distance,
      this.center.z + sz * this.distance,
    );
    const right = this.shiftX * this.distance * Math.tan(horizontal);
    const down = this.shiftY * this.distance * Math.tan(vertical);
    // Along the view's right r = up × b = (cos yaw, 0, −sin yaw) and against its up
    // u = b × r = (−sin p·sin yaw, cos p, −sin p·cos yaw), b = (sx, sy, sz) pointing back at it.
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);
    this.look.set(
      this.center.x + cosYaw * right + sy * sinYaw * down,
      this.center.y - cos * down,
      this.center.z - sinYaw * right + sy * cosYaw * down,
    );
    // The free camera starts there (relative to the apparatus), looking as framed.
    const { eye } = this.view;
    eye[0] = this.goal.x - this.base.x;
    eye[1] = this.goal.y - this.base.y;
    eye[2] = this.goal.z - this.base.z;
    const look = this.forward;
    look[0] = this.look.x - this.goal.x;
    look[1] = this.look.y - this.goal.y;
    look[2] = this.look.z - this.goal.z;
    lookAlong(this.view, look);
    this.target[0] = this.offset.x;
    this.target[1] = this.offset.y;
    this.target[2] = this.offset.z;
    this.pivotAt[0] = this.offset.x;
    this.pivotAt[1] = this.offset.y;
    this.pivotAt[2] = this.offset.z;
  }

  /**
   * The outlines where their holders are now: the socket a dragged piece is over in the colour of
   * what letting go would do; else the pointer's socket lit and the held piece's box on it; the next
   * action's socket glowing (a slow pulse).
   */
  private pose(): void {
    const aim = this.game.state.session.aim;
    const aiming = aim !== undefined && aim !== null && !aim.off;
    const drag = this.game.assembly.dragging;
    if (aiming) {
      for (let i = 0; i < 3; i++) {
        this.eye[i] = aim.origin[i] ?? 0;
        this.dir[i] = aim.dir[i] ?? 0;
      }
    }
    // The next action's place: a slow pulse, never a glow (Phú's window design).
    this.nextLook.opacity = 0.55 + 0.45 * Math.abs(Math.sin(this.clock * 2.2));
    let hovered: Outline | null = null;
    let best = Infinity;
    for (const outline of this.outlines) {
      const { socket, line } = outline;
      const { position, rotation } = socket.holder.pose;
      rotate(rotation, socket.at, this.at);
      for (let i = 0; i < 3; i++) this.at[i] = (this.at[i] ?? 0) + (position[i] ?? 0);
      line.position.set(this.at[0], this.at[1], this.at[2]);
      line.quaternion.set(rotation[0], rotation[1], rotation[2], rotation[3]);
      const empty = socket.occupant === null;
      line.visible = empty;
      line.material = outline.key === this.nextSocket ? this.nextLook : this.emptyLook;
      if (!empty) continue;
      if (drag) {
        const over = drag.socket;
        if (over && over.holder.id === socket.holder.id && over.mount.id === socket.mount.id) {
          line.material = drag.verdict === 'refused' ? this.refusedLook : this.rightLook;
        }
        continue;
      }
      if (!aiming) continue;
      for (let i = 0; i < 3; i++) this.half[i] = (socket.size[i] ?? 0) / 2;
      const d = rayBox(this.eye, this.dir, this.at, this.half, rotation);
      if (d !== null && d < best) {
        best = d;
        hovered = outline;
      }
    }
    if (hovered) hovered.line.material = this.hoverLook;
    // The piece in the hands, on the socket the pointer is on, as it would sit (the old click path;
    // a dragged piece is drawn itself, see-through: `poseGuides`).
    const held = this.game.interaction.heldEntity;
    this.held.visible = hovered !== null && held !== null && !drag;
    if (!hovered || !held || drag) return;
    this.squareOn(hovered.socket, held.pose.rotation);
    this.held.position.copy(hovered.line.position);
    this.held.quaternion.set(
      this.heldTurn[0],
      this.heldTurn[1],
      this.heldTurn[2],
      this.heldTurn[3],
    );
    const [hw, hh, hd] = held.item.visual.size;
    this.held.scale.set(hw * 1.02, hh * 1.02, hd * 1.02);
  }

  /** `heldTurn` = holder · yaw(quarter): a piece held at `rotation` square on `socket`'s holder. */
  private squareOn(socket: DropSocket, rotation: Readonly<Quat>): void {
    const holder = socket.holder.pose.rotation;
    const quarter = quarterOf(wrapAngle(headingOf(rotation) - headingOf(holder)));
    const half = (quarter * Math.PI) / 4; // a quarter turn about +y, halved for the quaternion
    const s = Math.sin(half);
    const c = Math.cos(half);
    const [x, y, z, w] = holder;
    this.heldTurn[0] = x * c - z * s;
    this.heldTurn[1] = w * s + y * c;
    this.heldTurn[2] = x * s + z * c;
    this.heldTurn[3] = w * c - y * s;
  }

  /**
   * The dragged piece's see-through copy — on the socket it is over, square to it as it would sit,
   * else where the pointer's ray passes the apparatus, at the heading it is held at; the fitted piece
   * whose finishing action is next, outlined; a piece just fitted, outlined growing out and fading.
   */
  private poseGuides(dt: number): void {
    const drag = this.game.assembly.dragging;
    if (!drag) this.dropGhost();
    else {
      if (this.ghostOf !== drag.entityId) this.makeGhost(drag.entityId);
      const ghost = this.ghost;
      const held = this.game.world.entity(drag.entityId);
      if (ghost && held) {
        const socket = drag.socket;
        if (socket) {
          this.squareOn(socket, held.pose.rotation);
          const { position, rotation } = socket.holder.pose;
          rotate(rotation, socket.at, this.at);
          ghost.position.set(
            this.at[0] + position[0],
            this.at[1] + position[1],
            this.at[2] + position[2],
          );
          ghost.quaternion.set(
            this.heldTurn[0],
            this.heldTurn[1],
            this.heldTurn[2],
            this.heldTurn[3],
          );
        } else {
          ghost.position.set(drag.point[0], drag.point[1], drag.point[2]);
          const q = held.pose.rotation;
          ghost.quaternion.set(q[0], q[1], q[2], q[3]);
        }
        ghost.visible = true;
      }
    }
    // The piece whose finishing action is next (a lead to plug, a screw): outlined, pulsing.
    const finish = this.nextEntity ? this.game.world.entity(this.nextEntity) : undefined;
    this.nextBox.visible = finish !== undefined && !drag;
    if (finish) {
      this.boxOn(
        this.nextBox,
        finish.pose.position,
        finish.pose.rotation,
        finish.item.visual.size,
        1.08,
      );
    }
    // A piece just fitted: outlined growing out and fading.
    const snap = this.snap;
    const snapped = snap ? this.game.world.entity(snap.entityId) : undefined;
    if (snap) snap.t += dt;
    if (!snap || !snapped || snap.t >= SNAP_S) {
      this.snap = null;
      this.snapBox.visible = false;
      return;
    }
    const k = snap.t / SNAP_S;
    this.snapLook.opacity = 1 - k;
    this.snapBox.visible = true;
    this.boxOn(
      this.snapBox,
      snapped.pose.position,
      snapped.pose.rotation,
      snapped.item.visual.size,
      1.02 + 0.22 * k,
    );
  }

  /** A unit-box outline posed on a box of `size` (scaled by `grow`). */
  private boxOn(
    box: THREE.LineSegments,
    position: Readonly<Vec3>,
    rotation: Readonly<Quat>,
    size: Readonly<Vec3>,
    grow: number,
  ): void {
    box.position.set(position[0], position[1], position[2]);
    box.quaternion.set(rotation[0], rotation[1], rotation[2], rotation[3]);
    box.scale.set(size[0] * grow, size[1] * grow, size[2] * grow);
  }

  /** The dragged piece's see-through copy, from its view (its geometry shared; made on a drag start). */
  private makeGhost(entityId: string): void {
    this.dropGhost();
    this.ghostOf = entityId;
    const view = this.viewOf(entityId);
    if (!view) return;
    const copy = view.clone(true);
    copy.traverse((object) => {
      const mesh = object as Partial<THREE.Mesh> & THREE.Object3D;
      if (mesh.isMesh !== true) {
        if (object !== copy && (object as Partial<THREE.Line>).material) object.visible = false;
        return;
      }
      mesh.material = this.ghostLook;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      if (mesh.name.startsWith('outline')) mesh.visible = false;
    });
    copy.visible = true;
    copy.frustumCulled = false;
    this.group.add(copy);
    this.ghost = copy;
  }

  /** The see-through copy gone (its geometry is the piece's view's: never freed here). */
  private dropGhost(): void {
    this.ghost?.removeFromParent();
    this.ghost = null;
    this.ghostOf = null;
  }

  /**
   * Advances the detailed articulated hand animation one frame and moves the animated piece with
   * the hand while gripped (zero allocations per frame).
   */
  private stepHandAction(dt: number): void {
    if (!this.handAnim.active) {
      this.handRig.root.visible = false;
      return;
    }
    this.handAnim.t += dt;
    const sample = this.handSample;
    const alive = sampleAssemblyHand(
      this.handAnim.kind,
      this.handAnim.t,
      this.handAnim.reducedMotion,
      sample,
    );
    this.handRig.applySample(sample);

    // Target grasp point in world space: lerps pickup -> socket, plus lift / approach / lateral.
    this.animPartPos
      .lerpVectors(this.animFromPos, this.animToPos, sample.carryT)
      .addScaledVector(this.animApproach, sample.approachM)
      .addScaledVector(this.animLateral, sample.lateralM);
    this.animPartPos.y += sample.liftM;

    // Move the fitted piece's own 3D view with the hand: waits at pickup while hand reaches & grips,
    // moves and rotates with the hand while carried, then rests at its exact authoritative pose.
    if (!this.handAnim.isFinish) {
      const view = this.viewOf(this.handAnim.entityId);
      if (view) {
        if (sample.carrying) {
          view.position.copy(this.animPartPos);
          this.animPartQuat.copy(this.animFromQuat).slerp(this.animToQuat, sample.carryT);
          const spin = sample.partTwist - sample.screwAngle;
          if (Math.abs(spin) > 1e-5) {
            this.animSpin.setFromAxisAngle(this.animApproach, spin);
            this.animPartQuat.premultiply(this.animSpin);
          }
          view.quaternion.copy(this.animPartQuat);
        } else if (sample.phase === 'reach' || sample.phase === 'grip') {
          view.position.copy(this.animFromPos);
          this.animPartQuat.copy(this.animFromQuat);
          if (Math.abs(sample.partTwist) > 1e-5) {
            this.animSpin.setFromAxisAngle(this.animApproach, sample.partTwist);
            this.animPartQuat.premultiply(this.animSpin);
          }
          view.quaternion.copy(this.animPartQuat);
        } else {
          this.restoreEntityView(this.handAnim.entityId);
        }
      }
    }

    // Orient the hand rig: local +z along +animApproach (forearm back to camera), local −z towards
    // the part/socket, local +y upward, local +x right across the palm.
    this.animUp.copy(this.up).addScaledVector(this.animApproach, -this.up.dot(this.animApproach));
    if (this.animUp.lengthSq() < 1e-6) this.animUp.set(0, 0, -1);
    else this.animUp.normalize();
    this.animSide.crossVectors(this.animUp, this.animApproach).normalize();
    this.animBasis.makeBasis(this.animSide, this.animUp, this.animApproach);
    this.animHandQuat.setFromRotationMatrix(this.animBasis);

    this.handRig.root.quaternion.copy(this.animHandQuat);
    this.animGraspWorld.copy(HAND_GRASP_OFFSET).applyQuaternion(this.animHandQuat);
    this.handRig.root.position.copy(this.animPartPos).sub(this.animGraspWorld);

    if (!alive) this.stopHandAction();
  }

  /** Restores an entity's 3D view to its authoritative world pose. */
  private restoreEntityView(entityId: string): void {
    const entity = this.game.world.entity(entityId);
    const view = this.viewOf(entityId);
    if (!entity || !view) return;
    const [x, y, z] = entity.pose.position;
    const [qx, qy, qz, qw] = entity.pose.rotation;
    view.position.set(x, y, z);
    view.quaternion.set(qx, qy, qz, qw);
  }

  /** Syncs the assembly hand's glove/skin and coat/shirt sleeve colours with worn PPE. */
  private refreshHandAppearance(): void {
    const { state, content } = this.game;
    const gloves = this.wornColor('hands');
    const skinTone = state.player.characterId
      ? content.characters.tryGet(state.player.characterId)?.appearance.skinTone
      : undefined;
    const sleeve = this.wornColor('body') ?? '#5b6b7d';
    this.handRig.setAppearance(gloves ?? skinTone ?? '#c99a7a', sleeve, '#4d5d6e');
  }

  private wornColor(slot: WornOn): string | undefined {
    const { equipment, content } = this.game;
    for (const id of equipment.worn) {
      const item = content.items.tryGet(id);
      if (item?.wornOn === slot) return item.visual.color;
    }
    return undefined;
  }
}

/** The edges of a 1 m box (the box itself freed once its edges are made). */
function edgesOfUnitBox(): THREE.EdgesGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const edges = new THREE.EdgesGeometry(box);
  box.dispose();
  return edges;
}
