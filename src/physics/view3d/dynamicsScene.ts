/** Shared, static-geometry Newton apparatus and allocation-free time updates. */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { addCartArrows, CART_ARROW, CART_CENTRE_Y } from './cartArrows';
import { addMovingArrow } from './arrow';
import { addPlaceShadows } from './placeShadows';
import { addBench, addRuler, Parts } from './props';
import { enterPlace, type Place } from './place';
import {
  addCourse,
  addCourseTimer,
  addTimerStand,
  boundsPoints,
  DYNAMICS_CART,
  LAB_CART_WIDTH,
  makeLabCart,
  makeTrolley,
  setTimerOnce,
  springVisualState,
  surface,
  towRopeEndpoints,
  WINCH_AXIS_Y,
} from './dynamicsProps';
import { cartWidth, contactTime, stateAt, thirdLawInput } from '../thirdlaw/model';
import { TL, runLength } from '../thirdlaw/engine';
import { cargoArrival } from '../incline/cargoTow/variants';
import { coastingArrival } from '../incline/coastingCart/variants';
import { buildInclinePlaceScene } from './inclinePlaceScene';
import type { Locale } from '@/app/i18n/types';

export type DynamicsMode = 'coastingCart' | 'cargoTow' | 'springLauncher' | 'dumpBed' | 'bagSlide';

export interface DynamicsBuildOptions {
  mode: DynamicsMode;
  params: Record<string, number>;
  place: Place | null;
  read: () => Float64Array | null;
  /** The moment `read` shows, for every frame drawn; without it, the time given to `setTime`. */
  readTime?: () => number;
  locale?: Locale;
  formatDistance: (value: number) => string;
  formatTime: (value: number) => string;
  formatAngle?: (value: number) => string;
}

function fallbackGround(kit: SceneKit, xMin: number, xMax: number): void {
  const ground = kit.mesh(
    kit.shared('dynamics-ground-box', () => new THREE.BoxGeometry(1, 1, 1)),
    kit.solid(kit.color('--border'), { roughness: 0.9 }),
  );
  ground.name = 'dynamics-ground';
  ground.scale.set(xMax - xMin, 0.02, 2.3);
  ground.position.set((xMin + xMax) / 2, -0.01, 0);
  ground.receiveShadow = true;
}

function sceneBounds(points: Vec3[], centerX: number, centerY: number, xSpan: number) {
  return {
    center: [centerX, centerY, 0] as Vec3,
    radius: Math.max(1.2, xSpan / 2),
    points,
  };
}

interface Winch {
  drum: THREE.Group;
  rope: THREE.Mesh;
  set(distance: number, frontX: number): void;
}

const ROPE_RADIUS = 0.008;
const CYLINDER_TO_Z = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));

function makeWinch(kit: SceneKit, x: number): Winch {
  const base = new Parts(kit, kit.scene);
  const steel = surface(kit, 'steel');
  base.box(steel, [0.5, 0.015, 0.4], [x, 0.0075, 0]);
  for (const dx of [-0.21, 0.21])
    for (const z of [-0.16, 0.16]) base.rod(steel, 0.012, 0.004, [x + dx, 0.017, z]);
  for (const z of [-0.13, 0.13]) base.box(steel, [0.24, 0.24, 0.015], [x, 0.135, z]);
  base.done();

  const drum = new THREE.Group();
  drum.name = 'cargo-winch-drum';
  drum.position.set(x, WINCH_AXIS_Y, 0);
  kit.scene.add(drum);
  const drumParts = kit.instanced(kit.cylinder(32), steel, 3, drum);
  drumParts.name = 'cargo-winch-drum-parts';
  drumParts.castShadow = drumParts.receiveShadow = true;
  const drumMatrices = [
    new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, 0),
      CYLINDER_TO_Z,
      new THREE.Vector3(0.06, 0.22, 0.06),
    ),
    ...[-0.116, 0.116].map((z) =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(0, 0, z),
        CYLINDER_TO_Z,
        new THREE.Vector3(0.1, 0.008, 0.1),
      ),
    ),
  ];
  drumMatrices.forEach((matrix, index) => drumParts.setMatrixAt(index, matrix));
  drumParts.instanceMatrix.needsUpdate = true;
  const drumBolts = kit.instanced(kit.cylinder(8), surface(kit, 'ink'), 5, drum);
  drumBolts.name = 'cargo-winch-flange-bolts';
  drumBolts.castShadow = drumBolts.receiveShadow = true;
  for (let i = 0; i < 5; i++) {
    const a = (2 * Math.PI * i) / 5;
    drumBolts.setMatrixAt(
      i,
      new THREE.Matrix4().compose(
        new THREE.Vector3(0.071 * Math.cos(a), 0.071 * Math.sin(a), 0.122),
        CYLINDER_TO_Z,
        new THREE.Vector3(0.006, 0.003, 0.006),
      ),
    );
  }
  drumBolts.instanceMatrix.needsUpdate = true;

  const motor = new THREE.Group();
  motor.name = 'cargo-winch-motor';
  motor.position.set(x, 0.1, -0.28);
  kit.scene.add(motor);
  const motorParts = kit.instanced(kit.cylinder(32), surface(kit, 'paint'), 6, motor);
  motorParts.name = 'cargo-winch-motor-and-ribs';
  motorParts.castShadow = motorParts.receiveShadow = true;
  motorParts.setMatrixAt(
    0,
    new THREE.Matrix4().compose(
      new THREE.Vector3(),
      CYLINDER_TO_Z,
      new THREE.Vector3(0.085, 0.24, 0.085),
    ),
  );
  for (let i = 0; i < 5; i++) {
    motorParts.setMatrixAt(
      i + 1,
      new THREE.Matrix4().compose(
        new THREE.Vector3(0, 0, -0.09 + i * 0.045),
        CYLINDER_TO_Z,
        new THREE.Vector3(0.092, 0.006, 0.092),
      ),
    );
  }
  motorParts.instanceMatrix.needsUpdate = true;

  const ropeGeometry = kit.geometry(
    kit
      .cylinder(12)
      .clone()
      .rotateZ(-Math.PI / 2),
  );
  const rope = kit.mesh(ropeGeometry, surface(kit, 'ink'));
  rope.name = 'cargo-tow-rope';
  rope.castShadow = rope.receiveShadow = true;
  const xAxis = new THREE.Vector3(1, 0, 0);
  const direction = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const midpoint = new THREE.Vector3();
  const set = (distance: number, frontX: number) => {
    drum.rotation.z = -distance / 0.06;
    const ends = towRopeEndpoints(frontX, x);
    from.set(...ends.hook);
    to.set(...ends.drum);
    direction.subVectors(to, from);
    const length = direction.length();
    midpoint.addVectors(from, to).multiplyScalar(0.5);
    rope.position.copy(midpoint);
    rope.quaternion.setFromUnitVectors(xAxis, direction.multiplyScalar(1 / length));
    rope.scale.set(length, ROPE_RADIUS, ROPE_RADIUS);
  };
  return { drum, rope, set };
}

function buildCartCourse(kit: SceneKit, o: DynamicsBuildOptions): Bio3DScene {
  const p = o.params;
  const length = p.length ?? (o.mode === 'cargoTow' ? 4 : 6);
  const cargo = o.mode === 'cargoTow';
  const arrival = cargo ? cargoArrival(p) : coastingArrival(p);
  const xMin = -DYNAMICS_CART.length;
  const timerX = length + 0.2;
  const winchX = length + 0.65;
  const xMax = cargo ? length + 0.95 : length + CART_ARROW;
  if (o.place) {
    enterPlace(kit, o.place, {
      ground: Math.max(12, xMax - xMin + 4),
      shadow: {
        center: [(xMin + xMax) / 2, 0.45, 0],
        radius: Math.max(3, (xMax - xMin) / 2),
      },
    });
  } else fallbackGround(kit, xMin, xMax);

  const distanceMarks = addCourse(kit, length, o.formatDistance);
  const trolley = makeTrolley(kit, {
    name: cargo ? 'cargo-cart' : 'coasting-cart',
    place: o.place,
    load: cargo ? 'boxes' : 'basket',
  });
  const contactShadows = o.place
    ? addPlaceShadows(kit, [
        {
          object: trolley.group,
          groundY: 0,
          bottomOffset: 0,
          radiusX: DYNAMICS_CART.length / 2,
          radiusZ: DYNAMICS_CART.width / 2,
          fadeHeight: 0,
        },
      ])
    : null;
  const arrows = addCartArrows(kit, {
    place: o.place !== null,
    cargo,
    params: p,
    locale: o.locale ?? 'vi',
  });
  addTimerStand(kit, o.place, [timerX, 0.15, -0.75]);
  const timer = addCourseTimer(kit, [timerX, 0.3, -0.75]);
  const winch = cargo ? makeWinch(kit, winchX) : null;
  const points = boundsPoints(xMin, xMax, CART_CENTRE_Y + CART_ARROW + 0.15, 1.05);
  const bounds = sceneBounds(points, (xMin + xMax) / 2, 0.52, xMax - xMin);
  return {
    kit,
    bounds,
    setTime(t) {
      const state = o.read();
      const s = state?.[0] ?? 0;
      const frontX = s;
      trolley.place(frontX - DYNAMICS_CART.length / 2, 0, s);
      contactShadows?.update();
      arrows.update(state, frontX);
      winch?.set(s, frontX);
      setTimerOnce(timer, t, arrival, o.formatTime);
    },
    state: () => ({
      distanceMarks,
      cartFrontX: trolley.group.position.x + DYNAMICS_CART.length / 2,
      cartRearX: trolley.group.position.x - DYNAMICS_CART.length / 2,
      wheelBottomY: DYNAMICS_CART.wheelRadius - DYNAMICS_CART.wheelRadius,
      winchAngle: winch?.drum.rotation.z ?? null,
      winchX: winch ? winchX : null,
      ropeLength: winch?.rope.scale.x ?? null,
      ropeVisible: winch?.rope.visible ?? false,
      finishX: length,
    }),
  };
}

function addHelix(kit: SceneKit): THREE.Mesh {
  class UnitHelix extends THREE.Curve<THREE.Vector3> {
    constructor(arcLengthDivisions: number) {
      super();
      this.arcLengthDivisions = arcLengthDivisions;
    }

    override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
      const angle = t * Math.PI * 18;
      return target.set(t, 0.016 * Math.cos(angle), 0.016 * Math.sin(angle));
    }
  }
  const mesh = kit.mesh(
    kit.geometry(new THREE.TubeGeometry(new UnitHelix(216), 216, 0.0018, 6, false)),
    surface(kit, 'steel'),
  );
  mesh.name = 'launcher-spring-helix';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function addLatch(kit: SceneKit, parent: THREE.Group, length: number, y: number): THREE.Group {
  const latch = new THREE.Group();
  latch.name = 'spring-latch';
  latch.position.set(length / 2, y, -0.018);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.018, 0),
    new THREE.Vector3(0.018, -0.01, 0),
    new THREE.Vector3(0.018, 0.008, 0),
    new THREE.Vector3(0.006, 0.014, 0),
  ]);
  const hook = kit.mesh(
    kit.geometry(new THREE.TubeGeometry(curve, 10, 0.004, 6, false)),
    surface(kit, 'steel'),
    latch,
  );
  hook.castShadow = hook.receiveShadow = true;
  parent.add(latch);
  return latch;
}

function buildSpringCourse(kit: SceneKit, o: DynamicsBuildOptions): Bio3DScene {
  const q = thirdLawInput({ ...o.params, mu: 0 });
  const tEnd = runLength(q);
  const tSpring = contactTime(q);
  const start = stateAt(q, 0);
  const end = stateAt(q, tEnd);
  const length1 = cartWidth(q.m1);
  const length2 = cartWidth(q.m2);
  const frameMin = Math.min(start.x1 - length1 / 2, end.x1 - length1 / 2);
  const frameMax = Math.max(start.x2 + length2 / 2, end.x2 + length2 / 2);
  const middle = (frameMin + frameMax) / 2;
  const benchWidth = Math.max(1.8, frameMax - frameMin + 0.5);
  const benchMin = middle - benchWidth / 2;
  const benchMax = middle + benchWidth / 2;
  const benchTop = 0.8;
  const trackHeight = 0.02;
  const trackTop = benchTop + trackHeight;
  if (o.place) {
    enterPlace(kit, o.place, {
      ground: Math.max(8, benchWidth + 4),
      shadow: { center: [middle, 0.45, 0], radius: Math.max(2.5, benchWidth / 2) },
    });
    addBench(kit, o.place.things.wood ?? null, {
      width: benchWidth,
      depth: 0.6,
      height: benchTop,
      x: middle,
    });
  } else {
    addBench(kit, null, { width: benchWidth, depth: 0.6, height: benchTop, x: middle });
  }

  const track = new Parts(kit, kit.scene);
  const aluminum = surface(kit, 'steel');
  track.box(aluminum, [benchWidth, trackHeight, 0.1], [middle, benchTop + trackHeight / 2, 0]);
  for (const z of [-0.046, 0.046])
    track.box(aluminum, [benchWidth, 0.008, 0.008], [middle, trackTop + 0.004, z]);
  const stops = surface(kit, 'steel');
  const pads = surface(kit, 'ink');
  for (const side of [-1, 1]) {
    const x = side < 0 ? benchMin + 0.035 : benchMax - 0.035;
    track.box(stops, [0.025, 0.035, 0.1], [x, trackTop + 0.0175, 0]);
    track.box(pads, [0.008, 0.026, 0.075], [x - side * 0.017, trackTop + 0.0175, 0]);
  }
  track.done();
  const rulerLength = benchWidth;
  const ruler = addRuler(kit, kit.scene, {
    cm: Math.ceil(rulerLength * 100),
    width: 0.025,
    zeroAtTop: true,
  });
  ruler.name = 'spring-track-ruler';
  ruler.rotation.z = -Math.PI / 2;
  ruler.position.set(middle, benchTop + 0.0125, 0.0515);
  ruler.scale.y = rulerLength;

  const platform = makeLabCart(kit, {
    name: 'spring-launcher-platform',
    length: length1,
    mass: q.m1,
    color: 'paint',
  });
  const toy = makeLabCart(kit, {
    name: 'spring-launcher-toy',
    length: length2,
    mass: q.m2,
    color: 'steel',
  });
  const shadows = o.place
    ? addPlaceShadows(kit, [
        {
          object: platform.group,
          groundY: trackTop,
          bottomOffset: 0,
          radiusX: length1 / 2,
          radiusZ: LAB_CART_WIDTH / 2,
          fadeHeight: 0,
        },
        {
          object: toy.group,
          groundY: trackTop,
          bottomOffset: 0,
          radiusX: length2 / 2,
          radiusZ: LAB_CART_WIDTH / 2,
          fadeHeight: 0,
        },
      ])
    : null;
  const spring = addHelix(kit);
  const springY = trackTop + 0.0495;
  const latch = addLatch(kit, platform.group, length1, 0.0495);
  const force1 = addMovingArrow(kit, {
    radius: 0.006,
    color: kit.color('--chart-3'),
    name: 'launcher-force-platform',
    overlay: o.place !== null,
  });
  const force2 = addMovingArrow(kit, {
    radius: 0.006,
    color: kit.color('--chart-3'),
    name: 'launcher-force-toy',
    overlay: o.place !== null,
  });
  const label1 = kit.label('F₁', [0, springY + 0.04, 0], 'muted');
  label1.name = 'launcher-force-label-1';
  const label2 = kit.label('F₂', [0, springY + 0.04, 0], 'muted');
  label2.name = 'launcher-force-label-2';
  const timer = addCourseTimer(kit, [middle, benchTop, -0.2]);
  const points = boundsPoints(frameMin, frameMax, 1.02, 0.3).map(
    ([x, y, z]) => [x, Math.max(benchTop, y), z] as Vec3,
  );
  const bounds = sceneBounds(points, middle, 0.88, frameMax - frameMin);
  let currentSpringLength = 0;
  let currentForceLength = 0;
  return {
    kit,
    bounds,
    setTime(t) {
      const state = o.read();
      const x1 = state?.[TL.x1] ?? start.x1;
      const x2 = state?.[TL.x2] ?? start.x2;
      const sampledForce = state?.[TL.F12] ?? (t < tSpring ? q.k * q.d : 0);
      platform.place(x1, 0, x1 - start.x1, trackTop);
      toy.place(x2, 0, x2 - start.x2, trackTop);
      shadows?.update();
      const from = x1 + length1 / 2;
      const gapToToy = x2 - length2 / 2;
      const sampledLength = Math.min(Math.max(0, gapToToy - from), q.l0);
      const visual = springVisualState(t, tSpring, q.l0, sampledLength, sampledForce);
      const force = visual.force;
      currentSpringLength = visual.springLength;
      spring.position.set(from, springY, 0);
      spring.scale.set(currentSpringLength, 1, 1);
      const forceScale = 0.22 / Math.max(q.k * q.d, 1e-9);
      currentForceLength = force * forceScale;
      force1.set(from, springY, 0, -currentForceLength, 0, 0);
      force2.set(from + currentSpringLength, springY, 0, currentForceLength, 0, 0);
      const labelsFit = force > 0 && currentSpringLength >= 0.08 && currentForceLength >= 0.035;
      label1.visible = labelsFit;
      label2.visible = labelsFit;
      label1.position.set(from - currentForceLength - 0.02, springY + 0.035, 0);
      label2.position.set(
        from + currentSpringLength + currentForceLength + 0.02,
        springY + 0.035,
        0,
      );
      latch.rotation.z = t > 0 ? -Math.PI / 2 : 0;
      setTimerOnce(timer, t, tSpring, o.formatTime);
    },
    state: () => ({
      launcherX: platform.group.position.x,
      toyX: toy.group.position.x,
      springLength: currentSpringLength,
      naturalLength: q.l0,
      forceLength: currentForceLength,
      force1Visible: force1.group.visible,
      force2Visible: force2.group.visible,
      label1Visible: label1.visible,
      label2Visible: label2.visible,
      latchOpen: Math.abs(latch.rotation.z) > 0,
      wheelBottomY: trackTop,
      trackTop,
      benchWidth,
      contactTime: tSpring,
    }),
  };
}

export function buildDynamicsScene(kit: SceneKit, o: DynamicsBuildOptions): Bio3DScene {
  const scene =
    o.mode === 'springLauncher'
      ? buildSpringCourse(kit, o)
      : o.mode === 'dumpBed' || o.mode === 'bagSlide'
        ? buildInclinePlaceScene(kit, o.mode, o)
        : buildCartCourse(kit, o);
  const { readTime } = o;
  const { setTime } = scene;
  if (!readTime || !setTime) return scene;
  const place = () => {
    setTime(readTime());
  };
  return { ...scene, setTime: place, tick: place };
}
