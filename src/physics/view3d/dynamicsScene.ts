/** Shared, static-geometry Newton apparatus and allocation-free time updates. */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { addCartArrows, CART_ARROW, CART_CENTRE_Y } from './cartArrows';
import { addLine, addMovingArrow, tagBeyond } from './arrow';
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
} from './dynamicsProps';
import { makeWinch } from './hoistProps';
import { cartWidth, contactTime, finalVelocities, stateAt, thirdLawInput } from '../thirdlaw/model';
import { TL, runLength } from '../thirdlaw/engine';
import { launcherTexts } from '../thirdlaw/springLauncher/variants';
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

  const distanceMarks = addCourse(kit, length, o.formatDistance, cargo ? 0.6 : undefined);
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
      const ends = towRopeEndpoints(frontX, winchX);
      winch?.set(s, ends.hook[0], ends.hook[1], ends.drum[0], ends.drum[1]);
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
  // Room for the timer in front of the track, with all of its foot on the bench.
  const benchDepth = 0.76;
  const trackHeight = 0.02;
  const trackTop = benchTop + trackHeight;
  if (o.place) {
    enterPlace(kit, o.place, {
      ground: Math.max(8, benchWidth + 4),
      shadow: { center: [middle, 0.45, 0], radius: Math.max(2.5, benchWidth / 2) },
    });
    addBench(kit, o.place.things.wood ?? null, {
      width: benchWidth,
      depth: benchDepth,
      height: benchTop,
      x: middle,
    });
  } else {
    addBench(kit, null, { width: benchWidth, depth: benchDepth, height: benchTop, x: middle });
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
    color: '--chart-2',
  });
  const toy = makeLabCart(kit, {
    name: 'spring-launcher-toy',
    length: length2,
    mass: q.m2,
    color: '--chart-5',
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
  // The rows of the 2D picture: the forces over the tallest load, a thin line down to where each one
  // acts, and the speeds over them.
  const forceY = trackTop + 0.165;
  const speedY = forceY + 0.085;
  const arrow = (name: string, color: string, text: string) => {
    const parts = addMovingArrow(kit, {
      radius: 0.006,
      color: kit.color(color),
      name: `launcher-${name}`,
      overlay: o.place !== null,
    });
    const tag = kit.label(text, [0, 0, 0], 'value');
    tag.name = `launcher-${name}-label`;
    return {
      set(x: number, y: number, dx: number) {
        parts.set(x, y, 0, dx, 0, 0);
        tag.visible = parts.group.visible;
        tagBeyond(tag, x, y, 0, dx, 0);
      },
      group: parts.group,
      tag,
    };
  };
  const force1 = arrow('force-platform', '--chart-3', 'F₂→₁');
  const force2 = arrow('force-toy', '--chart-3', 'F₁→₂');
  const speed1 = arrow('speed-platform', '--chart-1', 'v₁');
  const speed2 = arrow('speed-toy', '--chart-1', 'v₂');
  const dropLine = (id: string) =>
    addLine(
      kit,
      [
        [0, springY, 0],
        [0, forceY, 0],
      ],
      kit.color('--place-ink'),
      `launcher-drop-${id}`,
    );
  const drop1 = dropLine('platform');
  const drop2 = dropLine('toy');
  const { v1: end1, v2: end2 } = finalVelocities(q);
  const perSpeed = 0.18 / Math.max(Math.abs(end1), Math.abs(end2), 1e-9);
  // On the bench in front of the spring it times: no cart ever passes before its display. The
  // carts' names stand on both sides of it.
  const timerX = (start.x1 + length1 / 2 + start.x2 - length2 / 2) / 2;
  const timer = addCourseTimer(kit, [timerX, benchTop, 0.25]);
  const texts = launcherTexts(o.locale ?? 'vi', q, null);
  const cartName = (id: 'platform' | 'toy', side: 0 | 1) => {
    const tag = kit.label(texts[id], [0, benchTop, 0.13], 'value');
    tag.name = `spring-launcher-${id}-label`;
    tag.center.x = side;
    return tag;
  };
  const name1 = cartName('platform', 1);
  const name2 = cartName('toy', 0);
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
      force1.set(from, forceY, -currentForceLength);
      force2.set(from + currentSpringLength, forceY, currentForceLength);
      drop1.position.x = from;
      drop2.position.x = from + currentSpringLength;
      drop1.visible = drop2.visible = force > 0;
      speed1.set(x1, speedY, (state?.[TL.v1] ?? 0) * perSpeed);
      speed2.set(x2, speedY, (state?.[TL.v2] ?? 0) * perSpeed);
      name1.position.x = x1 - length1 / 5;
      name2.position.x = x2 + length2 / 5;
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
      label1Visible: force1.tag.visible,
      label2Visible: force2.tag.visible,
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
