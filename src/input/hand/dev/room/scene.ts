import * as THREE from 'three';
import { createEnvironment, disposeLightRig, fitShadow, lightRig } from '@/ui/three/lighting';
import { webglRenderer } from '@/ui/three/renderer';
import { StageKeeper } from '@/ui/three/stage';
import { HAND_BONES } from '../../skeleton';
import { BOX, WALLS, type HandState, type HandView, type Lab, type Thing } from './lab';
import { fovOf, ROOM } from './space';

const FLOOR = -0.9;
const JOINTS = 21;
const UP = new THREE.Vector3(0, 1, 0);
/** The drawn hand glides to each reading, so that 30 readings a second do not show as steps (s). */
const GLIDE = 0.02;

const COLORS: Record<string, string> = {
  cube1: '--chart-1',
  cube2: '--chart-2',
  cube3: '--chart-3',
  ball: '--chart-4',
};

/** A hand as drawn: its joints around its place, and how far it is closed (1: takes hold). */
export interface DrawnHand {
  view: HandView;
  joints: THREE.Vector3[];
  closure: number;
}

/** A hand that can take nothing now is faint. */
const FAINT: Partial<Record<HandState, number>> = { empty: 0.4, taken: 0.4 };

type Place = readonly [number, number, number];

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const paint = (name: string, roughness = 0.8) =>
  new THREE.MeshStandardMaterial({ color: token(name), roughness });

const glassy = () =>
  new THREE.MeshStandardMaterial({
    color: token('--bio3d-glass-edge'),
    roughness: 0.08,
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

const lathe = (points: readonly (readonly [number, number])[]) =>
  new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    40,
  );

const beaker = (r: number, h: number) =>
  lathe([
    [0, 0],
    [r * 0.94, 0],
    [r, h * 0.05],
    [r, h * 0.96],
    [r * 1.08, h],
  ]);

const flask = (r: number, h: number) =>
  lathe([
    [0, 0],
    [r * 0.95, 0],
    [r, h * 0.06],
    [r * 0.32, h * 0.65],
    [r * 0.32, h * 0.96],
    [r * 0.4, h],
  ]);

function solid(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  [x, y, z]: Place = [0, 0, 0],
): void {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = !material.transparent;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

/** The room around the bench. Everything but the box is only to look at. */
function furnish(room: THREE.Object3D): void {
  const { width, depth, z } = ROOM.bench;
  const wood = paint('--bio3d-bark');
  const wall = paint('--bio3d-sky-top', 0.95);

  solid(room, box(7, 0.02, 6), paint('--bio3d-rock', 0.6), [0, FLOOR - 0.01, -0.5]);
  const line = token('--border-strong');
  const tiles = new THREE.GridHelper(6, 10, line, line);
  tiles.position.set(0, FLOOR + 0.002, -0.5);
  room.add(tiles);
  solid(room, box(7, 4, 0.05), wall, [0, 1, -2.3]);
  for (const s of [-1, 1]) solid(room, box(0.05, 4, 6), wall, [s * 2.6, 1, -0.5]);

  // The board.
  solid(room, box(2, 0.95, 0.03), paint('--bio3d-glass-edge', 0.35), [0, 0.2, -2.26]);
  solid(room, box(1.92, 0.87, 0.04), paint('--bg-stage', 0.4), [0, 0.2, -2.25]);

  // The bench: a pale top with a wooden edge, on two cupboards.
  solid(room, box(width, 0.03, depth), paint('--bio3d-sand'), [0, -0.015, z]);
  solid(room, box(width + 0.02, 0.04, depth + 0.02), wood, [0, -0.05, z]);
  for (const s of [-1, 1])
    solid(room, box(0.5, -FLOOR - 0.07, depth - 0.1), wood, [s * 0.55, (FLOOR - 0.07) / 2, z]);

  // Two shelves of glassware.
  const glass = glassy();
  const liquids = ['--chart-6', '--chart-3', '--chart-5', '--chart-2'].map((c) => paint(c, 0.3));
  for (const s of [-1, 1]) {
    solid(room, box(1, 0.03, 0.25), wood, [s * 1.7, 0, -2.1]);
    liquids.forEach((liquid, i) => {
      const at: Place = [s * 1.7 - 0.36 + i * 0.24, 0.02, -2.1];
      solid(room, flask(0.085, 0.09), liquid, at);
      solid(room, flask(0.09, 0.22), glass, at);
    });
  }

  const sides = paint('--subject-physics', 0.6);
  for (const w of WALLS) solid(room, box(w.w, BOX.height, w.d), sides, [w.x, BOX.height / 2, w.z]);
}

/** Bones and joints in two instanced meshes, and a ring on what is below. */
class HandMesh {
  private readonly skin = new THREE.MeshStandardMaterial({ roughness: 0.6, transparent: true });
  private readonly bones = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.0085, 0.0085, 1, 12),
    this.skin,
    HAND_BONES.length,
  );
  private readonly joints = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.0105, 16, 12),
    this.skin,
    JOINTS,
  );
  private readonly ring = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: token('--stage-accent') }),
  );
  private readonly open = new THREE.Color(token('--bio3d-creature'));
  private readonly closed = new THREE.Color(token('--m3d-highlight'));
  private readonly shown = Array.from({ length: JOINTS }, () => new THREE.Vector3());
  // Reused: nothing is allocated per frame.
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  constructor(room: THREE.Object3D) {
    for (const m of [this.bones, this.joints]) {
      m.castShadow = true;
      m.frustumCulled = false;
    }
    for (const m of this.parts()) {
      m.visible = false;
      room.add(m);
    }
  }

  private parts(): THREE.Mesh[] {
    return [this.bones, this.joints, this.ring];
  }

  update(hand: DrawnHand | null, glide: number): void {
    const back = !this.joints.visible;
    for (const m of this.parts()) m.visible = hand !== null;
    if (!hand) return;
    const { at, ring, state } = hand.view;
    this.skin.color.copy(state === 'holds' ? this.closed : this.open);
    this.skin.opacity = FAINT[state] ?? 1;
    this.shown.forEach((p, k) => {
      this.a.copy(at);
      const joint = hand.joints[k];
      if (joint) this.a.add(joint);
      p.lerp(this.a, back ? 1 : glide);
      this.joints.setMatrixAt(k, this.matrix.makeTranslation(p.x, p.y, p.z));
    });
    HAND_BONES.forEach(([i, j], k) => {
      const from = this.shown[i];
      const to = this.shown[j];
      if (!from || !to) return;
      const along = this.a.subVectors(to, from);
      const length = along.length() || 1e-6;
      this.turn.setFromUnitVectors(UP, along.divideScalar(length));
      this.b.addVectors(from, to).multiplyScalar(0.5);
      this.bones.setMatrixAt(
        k,
        this.matrix.compose(this.b, this.turn, this.size.set(1, length, 1)),
      );
    });
    this.bones.instanceMatrix.needsUpdate = true;
    this.joints.instanceMatrix.needsUpdate = true;
    // Around a thing it narrows as the hand closes: it is taken when the ring is tight.
    const wide = state === 'near' ? 1.7 - 0.7 * Math.min(1, hand.closure) : 1;
    this.ring.position.set(ring.x, ring.y + 0.002, ring.z);
    this.ring.scale.setScalar(ring.radius * wide);
  }
}

/** The test room as a person at the bench sees it. Colours are theme tokens, read once. */
export class RoomScene {
  readonly camera = new THREE.PerspectiveCamera(ROOM.fov, 1, 0.05, 20);
  private readonly scene = new THREE.Scene();
  private readonly renderer = webglRenderer({ antialias: true, shadows: true });
  private readonly stage = new StageKeeper();
  private readonly environment = createEnvironment(this.renderer);
  private readonly rig = lightRig({ shadows: true, size: 3 });
  private readonly things = new Map<
    string,
    { group: THREE.Group; skin: THREE.MeshStandardMaterial }
  >();
  private readonly hands: HandMesh[];
  private readonly resize: ResizeObserver;

  constructor(host: HTMLElement, things: readonly Thing[], hands: number) {
    this.camera.position.set(...ROOM.eye);
    this.camera.lookAt(...ROOM.lookAt);
    this.scene.background = new THREE.Color(token('--bio3d-sky-horizon'));
    this.scene.environment = this.environment.texture;
    fitShadow(this.rig, [0, 0, ROOM.bench.z], 1);
    this.scene.add(this.rig);
    furnish(this.scene);
    for (const thing of things) this.add(thing);
    this.hands = Array.from({ length: hands }, () => new HandMesh(this.scene));
    // Dim surroundings: the shadows tell how high and how far a thing is.
    this.stage.apply(this.scene, this.renderer, 0.45);

    host.append(this.renderer.domElement);
    const fit = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (w === 0 || h === 0) return;
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.fov = fovOf(w / h);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
    };
    this.resize = new ResizeObserver(fit);
    this.resize.observe(host);
    fit();
  }

  private add(thing: Thing): void {
    const group = new THREE.Group();
    const skin = thing.shape === 'beaker' ? glassy() : paint(COLORS[thing.id] ?? '--chart-1', 0.45);
    // Pointed at or held, it shines in its own colour.
    skin.emissive.copy(skin.color);
    if (thing.shape === 'cube') solid(group, box(thing.side, thing.side, thing.side), skin);
    else if (thing.shape === 'ball')
      solid(group, new THREE.SphereGeometry(thing.radius, 32, 16), skin);
    else solid(group, beaker(thing.radius, thing.height), skin, [0, -thing.height / 2, 0]);
    this.things.set(thing.id, { group, skin });
    this.scene.add(group);
  }

  draw(lab: Lab, hands: readonly (DrawnHand | null)[], dt: number): void {
    for (const { thing, body } of lab.items) {
      const drawn = this.things.get(thing.id);
      if (!drawn) continue;
      const p = body.translation();
      const q = body.rotation();
      drawn.group.position.set(p.x, p.y, p.z);
      drawn.group.quaternion.set(q.x, q.y, q.z, q.w);
      drawn.skin.emissiveIntensity = hands.some((h) => h?.view.thing === thing) ? 0.35 : 0;
    }
    this.hands.forEach((mesh, i) => {
      mesh.update(hands[i] ?? null, 1 - Math.exp(-dt / GLIDE));
    });
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.resize.disconnect();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      (o.material as THREE.Material).dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    disposeLightRig(this.rig);
    this.environment.dispose();
    this.stage.dispose();
    this.renderer.domElement.remove();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
  }
}
