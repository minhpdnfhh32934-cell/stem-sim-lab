/** Metre-scaled Newton apparatus. Rendering choices are illustrative and reviewed in DATA_REVIEW. */
import * as THREE from 'three';
import type { Place } from './place';
import type { SceneKit, Vec3 } from '@/biology/view3d/kit';
import { NEUTRAL } from '@/biology/view3d/kit';
import { Parts, addTimer } from './props';
import { DYNAMICS_CART } from './dynamicsDimensions';

export { DYNAMICS_CART } from './dynamicsDimensions';

export const SURFACES = {
  steel: { token: '--place-steel', roughness: 0.3, metalness: 0.85 },
  paint: { token: '--place-paint', roughness: 0.38, metalness: 0.58 },
  tyre: { token: '--place-ink', roughness: 0.9, metalness: 0 },
  ink: { token: '--place-ink', roughness: 0.72, metalness: 0 },
  deck: { token: '--place-deck', roughness: 0.76, metalness: 0 },
  ball: { token: '--place-ball', roughness: 0.75, metalness: 0 },
  carton: { token: '--place-carton', roughness: 0.95, metalness: 0 },
  tape: { token: '--place-tape', roughness: 0.72, metalness: 0 },
  label: { token: '--place-label', roughness: 0.85, metalness: 0 },
  brass: { token: '--place-brass', roughness: 0.3, metalness: 0.85 },
  ruler: { token: '--place-ruler', roughness: 0.62, metalness: 0 },
} as const;

export type DynamicsSurface = keyof typeof SURFACES;

export function surface(kit: SceneKit, name: DynamicsSurface): THREE.MeshStandardMaterial {
  const spec = SURFACES[name];
  return kit.solid(kit.color(spec.token), {
    roughness: spec.roughness,
    metalness: spec.metalness,
  });
}

export function addBasketballSeams(
  kit: SceneKit,
  parent: THREE.Object3D,
  positions: readonly (readonly [number, number, number])[],
  radius: number,
  name: string,
  rotations?: readonly THREE.Quaternion[],
): THREE.InstancedMesh {
  const ringRadius = 0.12;
  const turns = [
    new THREE.Quaternion(),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)),
  ];
  const seams = kit.instanced(
    kit.geometry(new THREE.TorusGeometry(ringRadius, 0.0025, 6, 32)),
    surface(kit, 'ink'),
    positions.length * turns.length,
    parent,
  );
  seams.name = name;
  seams.castShadow = seams.receiveShadow = true;
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3(radius / ringRadius, radius / ringRadius, radius / ringRadius);
  const rotation = new THREE.Quaternion();
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < positions.length; i++) {
    const center = positions[i];
    if (!center) continue;
    position.set(...center);
    const ballRotation = rotations?.[i];
    for (let j = 0; j < turns.length; j++) {
      const turn = turns[j];
      if (!turn) continue;
      if (ballRotation) rotation.multiplyQuaternions(ballRotation, turn);
      else rotation.copy(turn);
      matrix.compose(position, rotation, scale);
      seams.setMatrixAt(i * turns.length + j, matrix);
    }
  }
  seams.instanceMatrix.needsUpdate = true;
  return seams;
}

export const CARTON_LAYOUT = [
  { id: 'base-a', length: 0.42, width: 0.3, height: 0.4, x: -0.22, y: 0.2, z: 0, angle: 0.04 },
  { id: 'base-b', length: 0.36, width: 0.26, height: 0.4, x: 0.19, y: 0.2, z: 0, angle: -0.05 },
  { id: 'top', length: 0.34, width: 0.24, height: 0.34, x: -0.22, y: 0.6, z: 0, angle: 0.06 },
] as const;

export const BASKET_BALL_CENTERS = [
  [-0.17, 0.32, -0.105],
  [-0.17, 0.32, 0.105],
  [0.17, 0.32, -0.105],
  [0.17, 0.32, 0.105],
  [-0.28, 0.533307, -0.105],
  [-0.28, 0.533307, 0.105],
  [0.28, 0.533307, -0.105],
  [0.28, 0.533307, 0.105],
] as const;

export interface DynamicsCart {
  group: THREE.Group;
  /** Set the cart centre, support height and accumulated rolling distance; no objects are allocated. */
  place(x: number, z: number, distance: number, supportY?: number): void;
}

interface WheelAt {
  x: number;
  y: number;
  z: number;
}

interface WheelSet {
  groups: THREE.Group[];
  set(distance: number): void;
}

const ROTATE_Y_TO_Z = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));

/** Instanced tyres, hubs and bolts follow named pivots without allocating during motion. */
function addWheels(
  kit: SceneKit,
  parent: THREE.Group,
  name: string,
  locations: readonly WheelAt[],
  radius: number,
  thickness: number,
  hubRadius: number,
  boltCount = 0,
): WheelSet {
  const groups = locations.map((at, index) => {
    const pivot = new THREE.Group();
    pivot.name = `${name}-wheel-${index + 1}`;
    pivot.position.set(at.x, at.y, at.z);
    parent.add(pivot);
    return pivot;
  });
  const tyres = kit.instanced(kit.cylinder(24), surface(kit, 'tyre'), locations.length, parent);
  tyres.name = `${name}-tyres`;
  tyres.castShadow = tyres.receiveShadow = true;
  const hubs = kit.instanced(kit.cylinder(20), surface(kit, 'steel'), locations.length * 2, parent);
  hubs.name = `${name}-hubs`;
  hubs.castShadow = hubs.receiveShadow = true;
  const boltInstances = boltCount ? locations.length * 2 * boltCount : 0;
  const bolts = kit.instanced(kit.cylinder(8), surface(kit, 'steel'), boltInstances, parent);
  bolts.name = `${name}-hub-bolts`;
  bolts.castShadow = bolts.receiveShadow = true;

  const tyreLocal = new THREE.Matrix4().compose(
    new THREE.Vector3(),
    ROTATE_Y_TO_Z,
    new THREE.Vector3(radius, thickness, radius),
  );
  const hubThickness = Math.min(0.008, thickness * 0.32);
  const hubLocal: THREE.Matrix4[] = [];
  const boltLocal: THREE.Matrix4[] = [];
  for (let i = 0; i < locations.length; i++) {
    for (const side of [-1, 1]) {
      hubLocal.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(0, 0, side * (thickness / 2 + hubThickness / 2 + 0.001)),
          ROTATE_Y_TO_Z,
          new THREE.Vector3(hubRadius, hubThickness, hubRadius),
        ),
      );
      for (let b = 0; b < boltCount; b++) {
        const angle = (2 * Math.PI * b) / boltCount;
        const boltRadius = hubRadius * 0.72;
        const boltDepth = thickness / 2 + hubThickness + 0.0025;
        boltLocal.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(
              boltRadius * Math.cos(angle),
              boltRadius * Math.sin(angle),
              side * boltDepth,
            ),
            ROTATE_Y_TO_Z,
            new THREE.Vector3(0.004, 0.0025, 0.004),
          ),
        );
      }
    }
  }
  const scratch = new THREE.Matrix4();
  const set = (distance: number) => {
    const spin = -distance / radius;
    for (let i = 0; i < groups.length; i++) {
      const pivot = groups[i];
      if (!pivot) continue;
      pivot.rotation.z = spin;
      pivot.updateMatrix();
      scratch.multiplyMatrices(pivot.matrix, tyreLocal);
      tyres.setMatrixAt(i, scratch);
      for (let side = 0; side < 2; side++) {
        const hubIndex = i * 2 + side;
        const localHub = hubLocal[hubIndex];
        if (localHub) {
          scratch.multiplyMatrices(pivot.matrix, localHub);
          hubs.setMatrixAt(hubIndex, scratch);
        }
        for (let b = 0; b < boltCount; b++) {
          const boltIndex = i * 2 * boltCount + side * boltCount + b;
          const localBolt = boltLocal[boltIndex];
          if (localBolt) {
            scratch.multiplyMatrices(pivot.matrix, localBolt);
            bolts.setMatrixAt(boltIndex, scratch);
          }
        }
      }
    }
    tyres.instanceMatrix.needsUpdate = true;
    hubs.instanceMatrix.needsUpdate = true;
    if (boltCount) bolts.instanceMatrix.needsUpdate = true;
  };
  set(0);
  return { groups, set };
}

export function plywood(kit: SceneKit, place: Place | null): THREE.MeshStandardMaterial {
  const texture = place?.things.wood ?? null;
  return kit.own(
    new THREE.MeshStandardMaterial({
      color: texture ? NEUTRAL : kit.color('--place-deck'),
      map: texture,
      roughness: 0.76,
      metalness: 0,
    }),
  );
}

function ballBasket(kit: SceneKit, parts: Parts, cart: THREE.Object3D): void {
  const steel = surface(kit, 'steel');
  const xHalf = 0.4;
  const zHalf = 0.225;
  const bottom = DYNAMICS_CART.deckTop;
  const top = bottom + 0.38;
  const xCount = Math.round((2 * xHalf) / 0.08);
  const zCount = Math.round((2 * zHalf) / 0.09);
  for (let i = 0; i <= xCount; i++) {
    const x = -xHalf + (2 * xHalf * i) / xCount;
    for (const z of [-zHalf, zHalf]) parts.rod(steel, 0.004, 0.38, [x, bottom + 0.19, z]);
  }
  for (let i = 0; i <= zCount; i++) {
    const z = -zHalf + (2 * zHalf * i) / zCount;
    for (const x of [-xHalf, xHalf]) parts.rod(steel, 0.004, 0.38, [x, bottom + 0.19, z]);
  }
  for (const y of [bottom + 0.004, bottom + 0.19, top - 0.004]) {
    parts.rod(steel, 0.004, 0.8, [0, y, -zHalf], [0, 0, Math.PI / 2]);
    parts.rod(steel, 0.004, 0.8, [0, y, zHalf], [0, 0, Math.PI / 2]);
    parts.rod(steel, 0.004, 0.45, [-xHalf, y, 0], [Math.PI / 2, 0, 0]);
    parts.rod(steel, 0.004, 0.45, [xHalf, y, 0], [Math.PI / 2, 0, 0]);
  }

  const ball = surface(kit, 'ball');
  const positions = BASKET_BALL_CENTERS;
  const spheres = kit.instanced(kit.sphere(1.5), ball, positions.length, cart);
  spheres.name = 'trolley-balls';
  spheres.castShadow = spheres.receiveShadow = true;
  const scales = new THREE.Vector3(0.12, 0.12, 0.12);
  const sphereMatrix = new THREE.Matrix4();
  const rotations: THREE.Quaternion[] = [];
  for (let i = 0; i < positions.length; i++) {
    const position = positions[i];
    if (!position) continue;
    const ballRotation = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(i * 0.47, i * 0.73, i * 0.31),
    );
    rotations[i] = ballRotation;
    sphereMatrix.compose(new THREE.Vector3(...position), ballRotation, scales);
    spheres.setMatrixAt(i, sphereMatrix);
  }
  spheres.instanceMatrix.needsUpdate = true;
  addBasketballSeams(kit, cart, positions, 0.12, 'trolley-ball-seams', rotations);
}

function rotateOffset(x: number, z: number, dx: number, dz: number, angle: number): Vec3 {
  return [
    x + dx * Math.cos(angle) + dz * Math.sin(angle),
    0,
    z - dx * Math.sin(angle) + dz * Math.cos(angle),
  ];
}

function boxLoad(kit: SceneKit, parts: Parts): void {
  const carton = surface(kit, 'carton');
  const tape = surface(kit, 'tape');
  const label = surface(kit, 'label');
  for (const box of CARTON_LAYOUT) {
    const { length, width, height, x, y, z, angle } = box;
    parts.box(carton, [length, height, width], [x, y + height / 2, z], [0, angle, 0]);
    parts.box(tape, [length, 0.001, 0.05], [x, y + height + 0.0005, z], [0, angle, 0]);
    for (const side of [-1, 1]) {
      const [endX, , endZ] = rotateOffset(x, z, (side * length) / 2, 0, angle);
      parts.box(tape, [0.001, height, 0.05], [endX, y + height / 2, endZ], [0, angle, 0]);
    }
    const [labelX, , labelZ] = rotateOffset(x, z, 0, width / 2 + 0.0005, angle);
    parts.box(label, [0.12, 0.065, 0.001], [labelX, y + height * 0.68, labelZ], [0, angle, 0]);
  }
}

export function makeTrolley(
  kit: SceneKit,
  o: { name: string; place: Place | null; load: 'basket' | 'boxes' },
): DynamicsCart {
  const root = new THREE.Group();
  root.name = o.name;
  kit.scene.add(root);
  const parts = new Parts(kit, root);
  const steel = surface(kit, 'steel');
  parts.box(plywood(kit, o.place), [0.9, 0.025, 0.55], [0, 0.1875, 0]);
  for (const z of [-0.235, 0.235]) parts.box(steel, [0.9, 0.03, 0.035], [0, 0.16, z]);
  for (const x of [-0.42, 0.42]) parts.box(steel, [0.035, 0.03, 0.5], [x, 0.16, 0]);

  const handleX = -0.43;
  for (const z of [-0.18, 0.18]) parts.rod(steel, 0.014, 0.75, [handleX, 0.575, z]);
  parts.rod(steel, 0.014, 0.36, [handleX, 0.95, 0], [Math.PI / 2, 0, 0]);
  parts.rod(steel, 0.014, 0.36, [handleX, 0.6, 0], [Math.PI / 2, 0, 0]);
  parts.rod(surface(kit, 'ink'), 0.018, 0.3, [handleX, 0.95, 0], [Math.PI / 2, 0, 0]);

  for (const x of [-0.34, 0.34]) {
    for (const z of [-0.22, 0.22]) {
      for (const side of [-1, 1])
        parts.box(steel, [0.018, 0.1, 0.008], [x, 0.115, z + side * 0.028]);
    }
  }
  if (o.load === 'basket') ballBasket(kit, parts, root);
  else boxLoad(kit, parts);
  parts.done();

  const hook = kit.mesh(
    kit.geometry(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, -0.008, 0),
          new THREE.Vector3(0.018, -0.008, 0),
          new THREE.Vector3(0.03, 0.002, 0),
          new THREE.Vector3(0.022, 0.014, 0),
        ]),
        10,
        0.005,
        6,
        false,
      ),
    ),
    steel,
    root,
  );
  hook.name = `${o.name}-front-hook`;
  hook.position.set(0.42, 0.175, 0);
  hook.castShadow = hook.receiveShadow = true;

  const wheels = addWheels(
    kit,
    root,
    o.name,
    [-0.34, 0.34].flatMap((x) => [-0.22, 0.22].map((z) => ({ x, y: 0.065, z }))),
    0.065,
    0.032,
    0.038,
    5,
  );
  return {
    group: root,
    place(x, z, distance, supportY = 0) {
      root.position.set(x, supportY, z);
      wheels.set(distance);
    },
  };
}

export interface LabCart extends DynamicsCart {
  wheels: THREE.Group[];
}

/** Depth of the lab cart's top (m). */
export const LAB_CART_WIDTH = 0.089;

export function makeLabCart(
  kit: SceneKit,
  /** `color`: the token of the same cart in 2D. */
  o: { name: string; length: number; mass: number; color: string },
): LabCart {
  const root = new THREE.Group();
  root.name = o.name;
  kit.scene.add(root);
  const parts = new Parts(kit, root);
  const body = kit.solid(kit.color(o.color), { roughness: 0.42, metalness: 0.25 });
  parts.box(body, [o.length, 0.035, 0.085], [0, 0.0495, 0]);
  parts.box(surface(kit, 'ink'), [o.length + 0.004, 0.004, LAB_CART_WIDTH], [0, 0.069, 0]);
  const masses = Math.min(6, Math.max(0, Math.floor((o.mass - 0.5) / 0.5)));
  const brass = surface(kit, 'brass');
  const ink = surface(kit, 'ink');
  for (let i = 0; i < masses; i++) {
    const top = 0.071 + (i + 1) * 0.012;
    parts.rod(brass, 0.04, 0.012, [0, top - 0.006, 0]);
    parts.box(ink, [0.035, 0.001, 0.004], [0, top + 0.0005, 0]);
  }
  parts.done();
  const wheels = addWheels(
    kit,
    root,
    o.name,
    [-0.32 * o.length, 0.32 * o.length].flatMap((x) =>
      [-0.032, 0.032].map((z) => ({ x, y: 0.016, z })),
    ),
    0.016,
    0.012,
    0.008,
  );
  return {
    group: root,
    wheels: wheels.groups,
    place(x, z, distance, supportY = 0) {
      root.position.set(x, supportY, z);
      wheels.set(distance);
    },
  };
}

export function addCourse(
  kit: SceneKit,
  length: number,
  fmt: (value: number) => string,
  labelZ = 0.75,
): number {
  const tape = surface(kit, 'ruler');
  const lines = new Parts(kit, kit.scene);
  lines.box(tape, [0.05, 0.002, 1.4], [0, 0.001, 0]);
  lines.box(tape, [0.05, 0.002, 1.4], [length, 0.001, 0]);
  lines.done();

  const markMesh = kit.instanced(
    kit.shared('dynamics-distance-tick-box', () => new THREE.BoxGeometry(1, 1, 1)),
    tape,
    3,
  );
  markMesh.name = 'dynamics-distance-ticks';
  markMesh.receiveShadow = true;
  for (let i = 1; i <= 3; i++) {
    const x = (length * i) / 4;
    markMesh.setMatrixAt(
      i - 1,
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, 0.001, 0),
        new THREE.Quaternion(),
        new THREE.Vector3(0.015, 0.002, 0.25),
      ),
    );
    if (i === 2) kit.label(fmt(x), [x, 0.02, labelZ], 'muted').name = 'dynamics-distance-label';
  }
  markMesh.instanceMatrix.needsUpdate = true;
  for (const [id, x] of [
    ['start', 0],
    ['finish', length],
  ] as const) {
    const label = kit.label(id === 'start' ? '0 m' : fmt(length), [x, 0.02, labelZ], 'value');
    label.name = `dynamics-${id}-label`;
  }
  return 3;
}

export function addTimerStand(kit: SceneKit, place: Place | null, at: Vec3): void {
  const parts = new Parts(kit, kit.scene);
  parts.box(plywood(kit, place), [0.35, 0.3, 0.45], [at[0], 0.15, at[2]]);
  parts.done();
}

export function addCourseTimer(kit: SceneKit, at: Vec3) {
  return addTimer(kit, kit.scene, at);
}

/** The cart's hook and the top of the winch drum (its axis + 0.06 m): the rope pulls along the floor. */
const ROPE_Y = 0.175;
export const WINCH_AXIS_Y = ROPE_Y - 0.06;

export function towRopeEndpoints(hookX: number, drumX: number): { hook: Vec3; drum: Vec3 } {
  return { hook: [hookX, ROPE_Y, 0], drum: [drumX, ROPE_Y, 0] };
}

export function springVisualState(
  time: number,
  contactAt: number,
  naturalLength: number,
  sampledLength: number,
  sampledForce: number,
): { springLength: number; force: number } {
  return time >= contactAt
    ? { springLength: naturalLength, force: 0 }
    : { springLength: sampledLength, force: Math.abs(sampledForce) };
}

export function hasReachedTime(time: number, finishAt: number | null): boolean {
  if (finishAt === null || !Number.isFinite(time) || !Number.isFinite(finishAt)) return false;
  return time >= finishAt || finishAt - time <= Math.abs(finishAt) * 1e-9;
}

export function timerReading(
  time: number,
  finishAt: number | null,
  format: (value: number) => string,
): string {
  return hasReachedTime(time, finishAt) && finishAt !== null ? format(finishAt) : '';
}

export function setTimerOnce(
  timer: { show: (text: string) => void; text: () => string },
  time: number,
  finishAt: number | null,
  format: (value: number) => string,
): void {
  const text = timerReading(time, finishAt, format);
  if (timer.text() !== text) timer.show(text);
}

export function boundsPoints(xMin: number, xMax: number, yMax: number, zHalf: number): Vec3[] {
  return [
    [xMin, 0, -zHalf],
    [xMin, yMax, zHalf],
    [xMax, 0, -zHalf],
    [xMax, yMax, zHalf],
  ];
}
