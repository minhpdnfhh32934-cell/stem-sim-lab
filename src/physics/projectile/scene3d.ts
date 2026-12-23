/**
 * The 3D scene of the throw lessons (Rơi tự do, Ném ngang, Ném xiên; three.js on the biology
 * scene kit; 1 world unit = 1 m): the ground with metre marks, the launch platform of height
 * h₀, the predicted path of `throw3d` (dots), the highest point H and the landing point L, and
 * the ball where the lesson's engine puts it (`sim.renderState`) with its shadow on the ground,
 * its velocity v⃗ (and the two components) and its acceleration g⃗ — the 2D picture's colours
 * and overview scales. The close follow view scales the vectors together for the smaller window.
 * `setTime` and renderer ticks place the body at the displayed interpolated time; ticks never
 * advance physics.
 */
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { Bio3DCameraMode, Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, addMovingArrow, LINE_PX, tagBeyond, type Vec3 } from '../view3d/arrow';
import { enterPlace, type Place } from '../view3d/place';
import { addPlaceShadows } from '../view3d/placeShadows';
import { addBench, addRuler } from '../view3d/props';
import { addBasketballSeams, surface } from '../view3d/dynamicsProps';
import { addTower, towerWidth } from '../view3d/tower';
import type { ProjectileInput } from './analytic';
import { addBasketCourt3d } from './basketCourt3d';
import {
  drawnThrowBallRadius,
  drawnThrowObjectRadius,
  FREE_FALL_BALL_RADIUS,
  hasThrowTower,
  throwDeliveryIllustrationScale,
  THROW_MARBLE_RADIUS_SHARE,
  throwDotCoverage,
  type ThrowDrawingState,
  type ThrowDotCoverage,
} from './drawing';
import { PS } from './engine';
import { throw3d, visibleDistanceMarks } from './projectile3d';
import {
  BASKET_COURT,
  BASKET_SHOT_DISTANCE,
  BASKETBALL,
  DELIVERY_DRONE_WIDTH,
  DRONE_BOX,
  DRONE_LANDING_MAT,
  DRONE_LANDING_MAT_DISTANCE,
  DRONE_LANDING_TOLERANCE,
  GLASS_MARBLE,
  SHOT_PUT,
  SHOT_PUT_GROUND_MARK_STEP,
  TABLE_BENCH,
} from './variants';

/** The ruler on the floor from the foot of the table (m): its middle and its printed face. */
const FLOOR_RULER = { length: 1.5, y: 0.006, top: 0.0075 };
const DRONE_BODY_HALF_HEIGHT = 0.035;
const DELIVERY_DRONE_GAP = 0.02;
const DRONE_TOP_HEIGHT = 0.053;
export const SHOT_PUT_DISTANCE_LABEL_LIMIT = 3;
const BASKET_VIEW_MIN_X = -0.25;
const BASKET_VIEW_MAX_X = BASKET_SHOT_DISTANCE + BASKET_COURT.poleBehindRing + 0.25;
const BASKET_VIEW_TOP = 4.2;

/**
 * Turns the field throw to the side of the photo with open grass and sky behind the whole path
 * (chosen by eye among 15 directions: elsewhere trees, buildings or café tables are behind it).
 */
export const OBLIQUE_PLACE_YAW = (156 * Math.PI) / 180;
export const OBLIQUE_PLACE_VIEW_DIR: Vec3 = [
  Math.sin(OBLIQUE_PLACE_YAW),
  0,
  Math.cos(OBLIQUE_PLACE_YAW),
];

function rotatePlacePoint([x, y, z]: Vec3): Vec3 {
  const sin = Math.sin(OBLIQUE_PLACE_YAW);
  const cos = Math.cos(OBLIQUE_PLACE_YAW);
  return [cos * x + sin * z, y, -sin * x + cos * z];
}

export function shotPutMarkStep(distance: number): number {
  // Steps longer than a quarter of the distance leave at most three marks inside it.
  const target = Math.max(
    SHOT_PUT_GROUND_MARK_STEP,
    distance / (SHOT_PUT_DISTANCE_LABEL_LIMIT + 1),
  );
  const power = 10 ** Math.floor(Math.log10(target));
  for (const factor of [1, 2, 5, 10]) {
    const step = factor * power;
    if (step >= target) return step;
  }
  return 10 * power;
}

export interface ThrowScene extends Bio3DScene {
  state(): { x: number; y: number; vx: number; vy: number; landed: boolean; path: number };
  drawingState(): ThrowDrawingState;
}

export function buildThrowScene(
  kit: SceneKit,
  o: {
    inp: ProjectileInput;
    object?: 'sphere' | 'parcel' | 'marble' | 'shot' | 'basketball';
    sceneId?: string;
    /** The predicted path means something only while nobody intervened (as in 2D). */
    showPath: boolean;
    /** Shared with the caption so its wording describes the samples actually drawn. */
    pathCoverage?: ThrowDotCoverage;
    texts: { H: string | null; L: string | null; v: string; a: string };
    fmtX: (x: number) => string;
    /** The real place around the throw; null: the plain stage. */
    place: Place | null;
    read: () => Float64Array | null;
    /** The time represented by `read()`; read again on each playing renderer frame. */
    readTime?: () => number;
    onDrawingState?: (state: Readonly<ThrowDrawingState>) => void;
    path?: readonly { x: number; y: number }[];
    comparisonPath?: readonly { x: number; y: number }[];
  },
): ThrowScene {
  const { inp } = o;
  const object = o.object ?? 'sphere';
  const tableEdge = o.sceneId === 'tableEdge';
  // Beside the table the marble lands on the ruler where that lies, not on the floor below it.
  const groundAt = (x: number) =>
    tableEdge && x >= 0 && x <= FLOOR_RULER.length ? FLOOR_RULER.top : 0;
  const droneDrop = o.sceneId === 'droneDrop';
  const shotPut = o.sceneId === 'shotPut';
  const basketShot = o.sceneId === 'basketShot' || o.sceneId === 'basketShotDrag';
  const obliquePlace = o.place !== null && o.sceneId === 'obliqueProjectile' && object === 'sphere';
  const T = throw3d(inp);
  const { r, s, xMin, xMax } = T;
  const circleRadius = SHOT_PUT.circleInsideDiameter / 2;
  const minX = basketShot
    ? -0.35
    : tableEdge
      ? -TABLE_BENCH.width
      : shotPut
        ? Math.min(xMin, -circleRadius - 0.15)
        : xMin;
  const baseMaxX = basketShot
    ? Math.max(xMax, BASKET_COURT.freeThrowFromEndLine + 0.25)
    : tableEdge
      ? Math.max(xMax, 1.5 + 0.15)
      : droneDrop
        ? Math.max(xMax, DRONE_LANDING_MAT_DISTANCE + DRONE_LANDING_MAT.width / 2 + 0.2)
        : xMax;
  const maxX = shotPut ? Math.max(baseMaxX, circleRadius + SHOT_PUT_GROUND_MARK_STEP) : baseMaxX;
  const groundMarkStep = shotPut ? shotPutMarkStep(maxX - circleRadius) : null;
  const zHalf = basketShot
    ? Math.max(T.zHalf, BASKET_COURT.backboardWidth / 2 + 0.2)
    : shotPut
      ? Math.max(T.zHalf, maxX * Math.tan(SHOT_PUT.sectorAngle / 2) + 0.2)
      : T.zHalf;
  const top = Math.max(
    r.maxHeight + 0.15 * s,
    droneDrop ? inp.h0 + 0.4 : 0,
    basketShot ? BASKET_COURT.backboardBottom + BASKET_COURT.backboardHeight + 0.4 : 0,
  );
  const hasRangeLabel = Math.abs(r.vx0) > 1e-9 * Math.max(1, inp.v0) && Boolean(o.texts.L);
  const rangeLabelX = tableEdge ? r.range - 0.1 * s : r.range;
  const rangeLabelY = droneDrop || tableEdge || shotPut ? -0.1 * s : 0.05 * s;
  const rangeLabelZ = tableEdge ? 0.06 : droneDrop ? zHalf + 0.08 * s : 0.08 * s;
  const marbleRadius = GLASS_MARBLE.diameter / 2;
  const shotRadius = SHOT_PUT.diameter / 2;
  // Scene scale sets overview illustration sizes; close views restore every assumed dimension.
  const radius =
    object === 'marble'
      ? drawnThrowObjectRadius(marbleRadius, s, 'overview', 0, THROW_MARBLE_RADIUS_SHARE)
      : object === 'shot'
        ? drawnThrowObjectRadius(shotRadius, s, 'overview', 0, THROW_MARBLE_RADIUS_SHARE)
        : object === 'basketball'
          ? BASKETBALL.diameter / 2
          : drawnThrowBallRadius(s, 'overview', 0);
  let deliverySetScale = droneDrop
    ? throwDeliveryIllustrationScale(DRONE_BOX.height, s, 'overview', 0)
    : 1;
  let ballRadius = object === 'parcel' ? (DRONE_BOX.height * deliverySetScale) / 2 : radius;

  const box = kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1));
  const markColor = kit.color('--text-faint');
  if (o.place) {
    enterPlace(kit, o.place, {
      ground: Math.max(60, 5 * s),
      shadow: {
        center: [(minX + maxX) / 2, top / 2, 0],
        radius: 0.7 * Math.hypot(maxX - minX, top),
      },
    });
  } else {
    // The ground: a slab with its top at y = 0.
    const ground = kit.mesh(box, kit.solid(kit.color('--border'), { roughness: 0.9 }));
    ground.name = 'throw-ground';
    ground.scale.set(maxX - minX, 0.02 * s, 2 * zHalf);
    ground.position.set((minX + maxX) / 2, -0.01 * s, 0);
  }
  const placeObjects = new Set(kit.scene.children);
  if (basketShot) {
    addBasketCourt3d(kit);
  }
  if (shotPut) {
    const circleY = 0.003;
    const groundLineColor = kit.color('--place-ruler');
    const shotPutSegments: number[] = [];
    const addShotPutSegment = (from: Vec3, to: Vec3) => {
      shotPutSegments.push(...from, ...to);
    };
    const ringSegments = 40;
    for (let i = 0; i < ringSegments; i++) {
      const a0 = (i / ringSegments) * 2 * Math.PI;
      const a1 = ((i + 1) / ringSegments) * 2 * Math.PI;
      addShotPutSegment(
        [circleRadius * Math.cos(a0), circleY, circleRadius * Math.sin(a0)],
        [circleRadius * Math.cos(a1), circleY, circleRadius * Math.sin(a1)],
      );
    }
    const halfSector = SHOT_PUT.sectorAngle / 2;
    const sectorZ = maxX * Math.tan(halfSector);
    addShotPutSegment([0, circleY, 0], [maxX, circleY, sectorZ]);
    addShotPutSegment([0, circleY, 0], [maxX, circleY, -sectorZ]);
    const distanceLabelStep = groundMarkStep ?? SHOT_PUT_GROUND_MARK_STEP;
    let distanceMarkCount = 0;
    for (
      let distance = distanceLabelStep;
      circleRadius + distance <= maxX && distanceMarkCount < SHOT_PUT_DISTANCE_LABEL_LIMIT;
      distance += distanceLabelStep
    ) {
      distanceMarkCount++;
      const x = circleRadius + distance;
      addShotPutSegment([x, circleY, -0.12], [x, circleY, 0.12]);
      const label = kit.label(o.fmtX(distance), [x, 0, 0.16], 'muted', 10);
      label.name = `shot-put-distance-label-${distance}`;
    }
    const groundLines = new LineSegments2(
      kit.geometry(new LineSegmentsGeometry().setPositions(shotPutSegments)),
      kit.own(new LineMaterial({ color: groundLineColor, linewidth: LINE_PX })),
    );
    groundLines.name = 'shot-put-ground-lines';
    kit.scene.add(groundLines);
  }
  if (tableEdge) {
    addBench(kit, o.place?.things.wood ?? null, {
      ...TABLE_BENCH,
      x: -TABLE_BENCH.width / 2,
    });
    const ruler = addRuler(kit, kit.scene, {
      cm: FLOOR_RULER.length * 100,
      width: 0.12,
      zeroAtTop: true,
    });
    // Its zero is at the table foot (x = 0); the printed face points up and the scale runs +x.
    ruler.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(-1, 0, 0),
        new THREE.Vector3(0, 1, 0),
      ),
    );
    ruler.position.set(FLOOR_RULER.length / 2, FLOOR_RULER.y, 0);
  }
  let landingMat: THREE.LineSegments | null = null;
  if (droneDrop) {
    landingMat = new THREE.LineSegments(
      kit.geometry(new THREE.EdgesGeometry(box)),
      kit.own(new THREE.LineBasicMaterial({ color: kit.color('--place-ruler') })),
    );
    landingMat.name = 'drone-landing-mat';
    kit.scene.add(landingMat);
    landingMat.scale.set(
      DRONE_LANDING_MAT.width * deliverySetScale,
      DRONE_LANDING_MAT.thickness * deliverySetScale,
      DRONE_LANDING_MAT.depth * deliverySetScale,
    );
    landingMat.position.set(
      DRONE_LANDING_MAT_DISTANCE,
      (DRONE_LANDING_MAT.thickness * deliverySetScale) / 2 + 0.002,
      0,
    );
    landingMat.receiveShadow = true;

    const scoringFootprint = new THREE.LineSegments(
      kit.geometry(new THREE.EdgesGeometry(box)),
      kit.own(
        new THREE.LineDashedMaterial({
          color: kit.color('--chart-4'),
          dashSize: 0.08,
          gapSize: 0.04,
        }),
      ),
    );
    scoringFootprint.name = 'drone-scoring-footprint';
    scoringFootprint.scale.set(2 * DRONE_LANDING_TOLERANCE, 0.002, DRONE_LANDING_MAT.depth);
    scoringFootprint.position.set(DRONE_LANDING_MAT_DISTANCE, 0.004, 0);
    scoringFootprint.computeLineDistances();
    kit.scene.add(scoringFootprint);
  }
  // Metre marks along its front edge (a vertical fall has its marks on the tower).
  const distanceMarks = visibleDistanceMarks(T.ticks, r.range, 3, obliquePlace);
  for (const x of T.vertical || tableEdge || shotPut ? [] : distanceMarks) {
    addLine(
      kit,
      [
        [x, 0.001 * s, zHalf],
        [x, 0.001 * s, zHalf - 0.04 * s],
      ],
      markColor,
    );
    const launchMark = obliquePlace && x === 0;
    const label = kit.label(
      o.fmtX(x),
      [x, 0, zHalf + 0.03 * s],
      launchMark ? 'value' : 'muted',
      launchMark ? 70 : 10,
    );
    label.name = `throw-distance-label-${x}`;
  }

  // The launch platform: a tower whose paint changes at every height mark.
  let leftEnd = minX;
  if (hasThrowTower(inp.h0, o.sceneId)) {
    const w = towerWidth(inp.h0);
    // Clear of the ball, which is drawn larger for a throw that goes far or high.
    const reach = Math.max(0.7 * w, 1.2 * radius);
    const left = -reach - w;
    leftEnd = Math.min(minX, left - 0.2 * s);
    addTower(kit, inp.h0, T.heightTick, { reach, stop: radius });
    for (const y of T.heights) kit.label(o.fmtX(y), [left - 0.05 * s, y, w / 2], 'scale');
  }

  // The predicted path, H and L.
  let pathCount = 0;
  let cameraMode: Bio3DCameraMode = 'overview';
  let followWindowHeight = 0;
  let pathPoints: [number, number][] = [];
  const pathCoverage =
    o.pathCoverage ??
    throwDotCoverage({
      showPath: o.showPath,
      place: o.place !== null,
      vertical: T.vertical,
      upward: r.apexTime > 0,
    });
  let dots: THREE.InstancedMesh | null = null;
  let comparisonDots: THREE.InstancedMesh | null = null;
  const m4 = new THREE.Matrix4();
  const one = new THREE.Quaternion();
  const dotPosition = new THREE.Vector3();
  const dotScale = new THREE.Vector3();
  const overviewDotSize = (tableEdge ? 0.035 : o.place ? 0.008 : 0.005) * s;
  const drawDots = () => {
    if (!dots) return;
    const size =
      cameraMode === 'follow' && followWindowHeight > 0
        ? Math.min(overviewDotSize, 0.005 * followWindowHeight)
        : overviewDotSize;
    dotScale.setScalar(size);
    pathPoints.forEach(([x, y], i) =>
      dots?.setMatrixAt(i, m4.compose(dotPosition.set(x, y, 0), one, dotScale)),
    );
    dots.instanceMatrix.needsUpdate = true;
  };
  if (pathCoverage !== 'none') {
    // In a place every fourth one: they are equal times apart, and the gaps show it.
    // In a place a vertical throw uses only the way down; on a plain stage both ways stay visible.
    const sourcePath = o.path ?? T.path.map(([x, y]) => ({ x, y }));
    pathPoints = sourcePath
      .filter((_, i) => {
        const everyFourth = !o.place || i % 4 === 0;
        const fallingHalf =
          pathCoverage !== 'down' || (i / (sourcePath.length - 1)) * r.flightTime >= r.apexTime;
        return everyFourth && fallingHalf;
      })
      .map((point) => [point.x, point.y]);
    dots = kit.instanced(kit.sphere(0.5), kit.solid(markColor), pathPoints.length);
    dots.name = 'throw-path';
    drawDots();
    pathCount = pathPoints.length;
    if (o.comparisonPath?.length) {
      const comparisonPoints = o.comparisonPath.filter((_, i) => !o.place || i % 4 === 0);
      const comparisonMaterial = kit.own(
        new THREE.MeshBasicMaterial({ color: markColor, transparent: true, opacity: 0.32 }),
      );
      comparisonDots = kit.instanced(kit.sphere(0.5), comparisonMaterial, comparisonPoints.length);
      comparisonDots.name = 'basket-no-drag-path';
      comparisonPoints.forEach((point, i) =>
        comparisonDots?.setMatrixAt(
          i,
          m4.compose(
            dotPosition.set(point.x, point.y, -0.08),
            one,
            dotScale.setScalar(overviewDotSize * 0.72),
          ),
        ),
      );
      comparisonDots.instanceMatrix.needsUpdate = true;
    }
    const hasHeightMark = r.apexTime > 0 || droneDrop || tableEdge;
    if (hasHeightMark && o.texts.H) {
      const ax = r.apexTime > 0 ? r.vx0 * r.apexTime : -0.15 * s;
      // On a vertical path in a place the tower has the heights, and the line would join the dots.
      const beside = o.place !== null && T.vertical;
      if (!beside)
        addLine(
          kit,
          [
            [ax, 0, 0],
            [ax, r.maxHeight, 0],
          ],
          markColor,
          'throw-apex',
        );
      // On the right: h₀ has the left.
      const hTag = beside
        ? kit.label(o.texts.H, [1.5 * radius, r.maxHeight, 0], 'value', 50)
        : kit.label(o.texts.H, [ax, r.maxHeight + 0.06 * s, 0], 'value', 50);
      if (beside) hTag.center.set(0, 0.5);
      hTag.name = 'throw-label-H';
    }
    // A vertical throw has no range (cos 90° is not exactly 0 in floating point).
    if (hasRangeLabel && o.texts.L) {
      const mark = kit.mesh(kit.cylinder(), kit.solid(markColor));
      mark.name = 'throw-landing-mark';
      mark.scale.set(0.03 * s, 0.002 * s, 0.03 * s);
      mark.position.set(r.range, groundAt(r.range) + 0.001 * s, 0);
      const lTag = kit.label(o.texts.L, [rangeLabelX, rangeLabelY, rangeLabelZ], 'value', 60);
      if (droneDrop || tableEdge) {
        // Right-align the range under the landing mark, clear of the landing object's label space.
        lTag.center.set(1, 0.5);
      }
      lTag.name = 'throw-label-L';
    }
  }

  // The ball, its shadow and its vectors.
  const ballMaterial =
    object === 'parcel'
      ? surface(kit, 'carton')
      : o.place
        ? object === 'shot'
          ? kit.solid(kit.color('--place-steel'), { roughness: 0.22, metalness: 0.88 })
          : object === 'marble'
            ? kit.glass(kit.color('--place-ball'), { opacity: 0.35 })
            : surface(kit, 'ball')
        : kit.solid(kit.color('--chart-2'), { roughness: 0.4 });
  const ball = kit.mesh(object === 'parcel' ? box : kit.sphere(), ballMaterial);
  ball.name =
    object === 'parcel'
      ? 'throw-parcel'
      : object === 'shot'
        ? 'shot-put-ball'
        : object === 'basketball'
          ? 'basketball-ball'
          : 'throw-ball';
  if (object === 'parcel')
    ball.scale.set(
      DRONE_BOX.width * deliverySetScale,
      DRONE_BOX.height * deliverySetScale,
      DRONE_BOX.depth * deliverySetScale,
    );
  else ball.scale.setScalar(radius);
  if (object === 'basketball')
    addBasketballSeams(kit, ball, [[0, 0, 0]], 1, 'basketball-ball-seams');
  ball.castShadow = ball.receiveShadow = true;
  let shadowRadius =
    object === 'parcel'
      ? (Math.max(DRONE_BOX.width, DRONE_BOX.depth) * deliverySetScale) / 2
      : radius;
  const shadowTarget = {
    object: ball,
    groundY: 0,
    bottomOffset: ballRadius,
    radiusX: shadowRadius,
    radiusZ: shadowRadius,
    fadeHeight: object === 'parcel' ? r.maxHeight : Math.max(0, r.maxHeight - ballRadius),
  };
  const shadows = addPlaceShadows(kit, [shadowTarget]);
  let drone: THREE.Group | null = null;
  if (droneDrop) {
    drone = new THREE.Group();
    drone.name = 'delivery-drone';
    kit.scene.add(drone);
    const frame = kit.solid(kit.color('--chart-1'), { roughness: 0.36, metalness: 0.35 });
    const prop = kit.solid(kit.color('--place-ink'), { roughness: 0.5, metalness: 0.25 });
    const core = kit.mesh(box, frame, drone);
    core.name = 'drone-body';
    core.scale.set(0.18, 2 * DRONE_BODY_HALF_HEIGHT, 0.16);
    const motorOffset = DELIVERY_DRONE_WIDTH * 0.4;
    let armIndex = 0;
    for (const xSign of [-1, 1])
      for (const zSign of [-1, 1]) {
        const dx = xSign * (motorOffset - 0.09);
        const dz = zSign * (motorOffset - 0.08);
        const arm = kit.mesh(box, frame, drone);
        arm.name = `drone-arm-${armIndex}`;
        arm.scale.set(Math.hypot(dx, dz), 0.018, 0.022);
        arm.position.set(
          (xSign * (motorOffset + 0.09)) / 2,
          0.012,
          (zSign * (motorOffset + 0.08)) / 2,
        );
        arm.rotation.y = Math.atan2(-dz, dx);

        const motor = kit.mesh(kit.cylinder(20), frame, drone);
        motor.name = `drone-motor-${armIndex}`;
        motor.scale.set(0.027, 0.018, 0.027);
        motor.position.set(xSign * motorOffset, 0.039, zSign * motorOffset);
        const rotor = kit.mesh(kit.cylinder(20), prop, drone);
        rotor.name = `drone-rotor-${armIndex}`;
        rotor.scale.set(0.06, 0.004, 0.06);
        rotor.position.set(xSign * motorOffset, 0.051, zSign * motorOffset);
        armIndex++;
      }
    drone.scale.setScalar(deliverySetScale);
  }
  const vColor = kit.color('--chart-1');
  const thick = 0.004 * s;
  const overlay = o.place !== null;
  const v = addMovingArrow(kit, { radius: thick, color: vColor, name: 'throw-v', overlay });
  const vx = addMovingArrow(kit, { radius: thick * 0.6, color: vColor, overlay });
  const vy = addMovingArrow(kit, { radius: thick * 0.6, color: vColor, overlay });
  const a = addMovingArrow(kit, {
    radius: thick,
    color: kit.color('--chart-4'),
    name: 'throw-a',
    overlay,
  });
  const vTag = kit.label(o.texts.v, [0, 0, 0], 'strong', 30);
  const aTag = kit.label(o.texts.a, [0, 0, 0], 'strong', 20);
  vTag.name = 'throw-label-v';
  aTag.name = 'throw-label-a';

  const now = { x: 0, y: 0, vx: 0, vy: 0, landed: false };
  const drawingState: ThrowDrawingState = {
    ballRadius,
    groundMarkStep,
    groundOffset: false,
    ballScale:
      object === 'marble'
        ? ballRadius / marbleRadius
        : object === 'shot'
          ? ballRadius / shotRadius
          : object === 'basketball'
            ? 1
            : object === 'parcel'
              ? deliverySetScale
              : ballRadius / FREE_FALL_BALL_RADIUS,
    deliverySetScale,
    cameraMode,
    accelerationArrow: false,
  };
  const initialState = o.read();
  let reportedBallScale = drawingState.ballScale;
  let reportedDeliverySetScale = deliverySetScale;
  let reportedGroundOffset = drawingState.groundOffset;
  let reportedAccelerationArrow =
    Math.hypot((initialState?.[PS.ax] ?? 0) * T.ka, (initialState?.[PS.ay] ?? -inp.g) * T.ka) >
    1e-9;
  const reportDrawingState = () => {
    reportedBallScale = drawingState.ballScale;
    reportedDeliverySetScale = deliverySetScale;
    reportedGroundOffset = drawingState.groundOffset;
    reportedAccelerationArrow = drawingState.accelerationArrow;
    o.onDrawingState?.(drawingState);
  };
  let currentTime = 0;
  const place = (time = currentTime, reportInitialState = false) => {
    currentTime = time;
    const st = o.read();
    now.x = st?.[PS.x] ?? 0;
    now.y = st?.[PS.y] ?? inp.h0;
    now.vx = st?.[PS.vx] ?? 0;
    now.vy = st?.[PS.vy] ?? 0;
    now.landed = (st?.[PS.landed] ?? 0) > 0.5;
    const ax = st?.[PS.ax] ?? 0;
    const ay = st?.[PS.ay] ?? -inp.g;
    const close = cameraMode === 'follow' && followWindowHeight > 0;
    // In a place the displayed object's lower edge rests on the grass. For an enlarged drawing the
    // offset follows its visible size; the engine position and all computed values stay untouched.
    const restRadius = object === 'parcel' ? 0 : ballRadius;
    const rest =
      o.place && object !== 'parcel' ? Math.min(restRadius, 0.3 * r.maxHeight) : -Infinity;
    const ground = groundAt(now.x);
    const y = Math.max(now.y, rest + ground);
    drawingState.groundOffset = (shotPut || basketShot) && now.y < rest;
    if (object === 'parcel')
      ball.scale.set(
        DRONE_BOX.width * deliverySetScale,
        DRONE_BOX.height * deliverySetScale,
        DRONE_BOX.depth * deliverySetScale,
      );
    else ball.scale.setScalar(ballRadius);
    // Projectile y is the parcel's bottom-centre; only the drawn box centre is half its height above.
    const bodyY = object === 'parcel' ? now.y + (DRONE_BOX.height * deliverySetScale) / 2 : y;
    ball.position.set(now.x, bodyY, 0);
    shadowTarget.groundY = ground;
    shadowTarget.bottomOffset = ballRadius;
    shadowTarget.radiusX = shadowRadius;
    shadowTarget.radiusZ = shadowRadius;
    shadowTarget.fadeHeight =
      object === 'parcel' ? r.maxHeight : Math.max(0, r.maxHeight - ballRadius - ground);
    shadows.update();
    if (drone)
      drone.position.set(
        inp.v0 * currentTime,
        inp.h0 +
          (DRONE_BOX.height + DRONE_BODY_HALF_HEIGHT + DELIVERY_DRONE_GAP) * deliverySetScale,
        0,
      );
    const maxArrowLength = Math.max(Math.hypot(now.vx, now.vy) * T.kv, Math.hypot(ax, ay) * T.ka);
    const arrowScale = close
      ? Math.min(1, followWindowHeight / 3 / Math.max(maxArrowLength, 1e-12))
      : 1;
    const arrowWidthScale = close ? Math.min(1, (followWindowHeight * 0.0025) / thick) : 1;
    const kv = T.kv * arrowScale;
    const ka = T.ka * arrowScale;
    v.set(now.x, y, 0, now.vx * kv, now.vy * kv, 0, arrowWidthScale);
    vx.set(now.x, y, 0, now.vx * kv, 0, 0, arrowWidthScale);
    vy.set(now.x, y, 0, 0, now.vy * kv, 0, arrowWidthScale);
    tagBeyond(vTag, now.x, y, 0, now.vx * kv, now.vy * kv);
    if (tableEdge) {
      // Keep labels anchored at their arrow tips, on different sides of the near-ground arrows.
      vTag.center.set(0, 0);
    } else if (basketShot) {
      // The launch velocity follows the path, so keep its tip-anchored label above and left of it.
      vTag.center.set(1, 1);
    }
    vTag.visible = v.group.visible;
    // Beside the ball, as in 2D: g points down like v_y, and on it the two would merge (in a place
    // the tower stands on the left).
    const gx =
      now.x +
      (close ? (o.place ? 0.04 : -0.04) * followWindowHeight : (o.place ? 0.05 : -0.05) * s);
    a.set(gx, y, 0, ax * ka, ay * ka, 0, arrowWidthScale);
    tagBeyond(aTag, gx, y, 0, ax * ka, ay * ka);
    if (tableEdge) aTag.center.set(-0.5, 1);
    aTag.visible = a.group.visible;
    drawingState.ballRadius = ballRadius;
    drawingState.ballScale =
      object === 'marble'
        ? ballRadius / marbleRadius
        : object === 'shot'
          ? ballRadius / shotRadius
          : object === 'basketball'
            ? 1
            : object === 'parcel'
              ? deliverySetScale
              : ballRadius / FREE_FALL_BALL_RADIUS;
    drawingState.deliverySetScale = deliverySetScale;
    drawingState.cameraMode = cameraMode;
    drawingState.accelerationArrow = a.group.visible;
    const changedGroundOffset = drawingState.groundOffset !== reportedGroundOffset;
    const changedScale =
      Math.abs(drawingState.ballScale - reportedBallScale) > 1e-6 ||
      Math.abs(deliverySetScale - reportedDeliverySetScale) > 1e-6;
    if (
      reportInitialState ||
      changedScale ||
      changedGroundOffset ||
      drawingState.accelerationArrow !== reportedAccelerationArrow
    ) {
      reportDrawingState();
    }
  };
  place(0, true);

  // What the camera keeps in view: the ground with its marks, the path, and the velocity arrows
  // at launch and at landing (the landing one points below the ground).
  const points: Vec3[] = [];
  for (const x of [leftEnd, maxX])
    for (const y of [o.place ? 0 : -0.02 * s, top])
      for (const z of [-zHalf, zHalf + 0.06 * s]) points.push([x, y, z]);
  const vyEnd = r.vy0 - inp.g * r.flightTime;
  if (tableEdge) {
    points.push(
      [0, inp.h0, 0],
      [r.range, 0, 0],
      [r.range - 0.32 * s, 0.18 * s, 0],
      [r.range + 0.32 * s, 0.18 * s, 0],
    );
    points.push([-TABLE_BENCH.width, TABLE_BENCH.height, TABLE_BENCH.depth / 2]);
    points.push([0, TABLE_BENCH.height, -TABLE_BENCH.depth / 2]);
    points.push([0, 0.006, 0], [1.5, 0.006, 0]);
  }
  if (shotPut) points.push([0, inp.h0, 0], [r.range, 0, 0]);
  if (basketShot)
    points.push(
      [0, inp.h0, 0],
      [BASKET_SHOT_DISTANCE, BASKET_COURT.ringHeight, 0],
      [
        BASKET_SHOT_DISTANCE + BASKET_COURT.backboardBehindRing,
        BASKET_COURT.backboardBottom,
        -BASKET_COURT.backboardWidth / 2,
      ],
      [
        BASKET_SHOT_DISTANCE + BASKET_COURT.backboardBehindRing,
        BASKET_COURT.backboardBottom + BASKET_COURT.backboardHeight,
        BASKET_COURT.backboardWidth / 2,
      ],
      [BASKET_COURT.freeThrowFromEndLine, 0, 0],
      [BASKET_SHOT_DISTANCE + BASKET_COURT.poleBehindRing, top, 0],
    );
  if (hasRangeLabel) points.push([rangeLabelX, rangeLabelY, rangeLabelZ]);
  if (droneDrop) {
    points.push(
      [0, inp.h0, 0],
      [r.range, 0, 0],
      [
        DRONE_LANDING_MAT_DISTANCE - (DRONE_LANDING_MAT.width * deliverySetScale) / 2,
        0,
        -(DRONE_LANDING_MAT.depth * deliverySetScale) / 2,
      ],
      [
        DRONE_LANDING_MAT_DISTANCE + (DRONE_LANDING_MAT.width * deliverySetScale) / 2,
        DRONE_LANDING_MAT.thickness * deliverySetScale + 0.002,
        (DRONE_LANDING_MAT.depth * deliverySetScale) / 2,
      ],
      [
        0,
        inp.h0 +
          (DRONE_BOX.height + DRONE_BODY_HALF_HEIGHT + DELIVERY_DRONE_GAP + DRONE_TOP_HEIGHT) *
            deliverySetScale,
        0,
      ],
      [0, inp.h0 + DRONE_BOX.height * deliverySetScale, 0],
    );
  }
  points.push([r.vx0 * T.kv, inp.h0 + r.vy0 * T.kv, 0]);
  if ((r.apexTime > 0 || droneDrop || tableEdge) && o.texts.H) {
    const hX = r.apexTime > 0 ? r.vx0 * r.apexTime : -0.15 * s;
    const hTagY = r.maxHeight + 0.06 * s;
    points.push([hX, hTagY, 0]);
  }
  if (o.place) {
    const floorHeight = object === 'parcel' ? 0 : Math.min(ballRadius, 0.3 * r.maxHeight);
    const launchHeight = Math.max(inp.h0, floorHeight);
    const arrowSide = 0.05 * s;
    points.push(
      [r.range + r.vx0 * T.kv, floorHeight + vyEnd * T.kv, 0],
      [arrowSide, launchHeight - inp.g * T.ka, 0],
      [r.range + arrowSide, floorHeight - inp.g * T.ka, 0],
    );
  }
  // In a place the arrow may run below the ground and behind the caption: the tower stays large.
  if (!o.place) points.push([r.range + r.vx0 * T.kv, vyEnd * T.kv - 0.04 * s, 0]);
  const framePoints: Vec3[] = basketShot
    ? [
        [BASKET_VIEW_MIN_X, 0, -zHalf],
        [BASKET_VIEW_MIN_X, 0, zHalf],
        [BASKET_VIEW_MAX_X, 0, -zHalf],
        [BASKET_VIEW_MAX_X, 0, zHalf],
        [BASKET_VIEW_MIN_X, BASKET_VIEW_TOP, -zHalf],
        [BASKET_VIEW_MIN_X, BASKET_VIEW_TOP, zHalf],
        [BASKET_VIEW_MAX_X, BASKET_VIEW_TOP, -zHalf],
        [BASKET_VIEW_MAX_X, BASKET_VIEW_TOP, zHalf],
        [0, inp.h0, 0],
        [BASKET_SHOT_DISTANCE, BASKET_COURT.ringHeight, 0],
        [
          BASKET_SHOT_DISTANCE + BASKET_COURT.backboardBehindRing,
          BASKET_COURT.backboardBottom,
          -BASKET_COURT.backboardWidth / 2,
        ],
        [
          BASKET_SHOT_DISTANCE + BASKET_COURT.backboardBehindRing,
          BASKET_COURT.backboardBottom + BASKET_COURT.backboardHeight,
          BASKET_COURT.backboardWidth / 2,
        ],
        [BASKET_SHOT_DISTANCE + BASKET_COURT.poleBehindRing, 0, 0],
        [BASKET_SHOT_DISTANCE + BASKET_COURT.poleBehindRing, BASKET_VIEW_TOP, 0],
      ]
    : obliquePlace
      ? [
          [-radius, 0, 0],
          [r.range + radius, 0, 0],
          [r.vx0 * r.apexTime, r.maxHeight + 0.06 * s, 0],
          [rangeLabelX, rangeLabelY, rangeLabelZ],
          [r.vx0 * T.kv, inp.h0 + r.vy0 * T.kv, 0],
        ]
      : points;
  const frameCenter: Vec3 = basketShot
    ? [(BASKET_VIEW_MIN_X + BASKET_VIEW_MAX_X) / 2, BASKET_VIEW_TOP / 2, 0]
    : obliquePlace
      ? [r.range / 2, r.maxHeight / 2, 0]
      : [(minX + maxX) / 2, top / 2, 0];
  const frameRadius = basketShot
    ? Math.hypot((BASKET_VIEW_MAX_X - BASKET_VIEW_MIN_X) / 2, BASKET_VIEW_TOP / 2, zHalf)
    : obliquePlace
      ? Math.hypot(r.range / 2 + radius, r.maxHeight / 2, radius)
      : Math.hypot((maxX - minX) / 2, top / 2, zHalf);
  if (obliquePlace) {
    const throwGroup = new THREE.Group();
    throwGroup.name = 'oblique-field-throw';
    for (const child of [...kit.scene.children]) {
      if (!placeObjects.has(child)) throwGroup.add(child);
    }
    throwGroup.rotation.y = OBLIQUE_PLACE_YAW;
    kit.scene.add(throwGroup);
  }
  const boundsCenter = obliquePlace ? rotatePlacePoint(frameCenter) : frameCenter;
  const boundsPoints = obliquePlace ? framePoints.map(rotatePlacePoint) : framePoints;
  return {
    kit,
    bounds: {
      center: boundsCenter,
      radius: frameRadius,
      points: boundsPoints,
      ...(o.place && !basketShot
        ? { labelInsets: { top: 16, right: 56, bottom: 48, left: 56 } }
        : {}),
    },
    setTime: (t) => {
      place(t);
    },
    tick: () => {
      place(o.readTime?.() ?? currentTime);
    },
    drawingState: () => ({ ...drawingState }),
    setCameraMode: (mode, viewHeight) => {
      const nextHeight =
        mode === 'follow' && viewHeight !== undefined && Number.isFinite(viewHeight)
          ? Math.max(0, viewHeight)
          : 0;
      if (mode === cameraMode && Math.abs(nextHeight - followWindowHeight) < 1e-4) return;
      cameraMode = mode;
      followWindowHeight = nextHeight;
      deliverySetScale = droneDrop
        ? throwDeliveryIllustrationScale(DRONE_BOX.height, s, mode, followWindowHeight)
        : 1;
      ballRadius =
        object === 'marble'
          ? drawnThrowObjectRadius(
              marbleRadius,
              s,
              mode,
              followWindowHeight,
              THROW_MARBLE_RADIUS_SHARE,
            )
          : object === 'shot'
            ? drawnThrowObjectRadius(
                shotRadius,
                s,
                mode,
                followWindowHeight,
                THROW_MARBLE_RADIUS_SHARE,
              )
            : object === 'basketball'
              ? BASKETBALL.diameter / 2
              : object === 'parcel'
                ? (DRONE_BOX.height * deliverySetScale) / 2
                : drawnThrowBallRadius(s, mode, followWindowHeight);
      if (drone) drone.scale.setScalar(deliverySetScale);
      if (landingMat) {
        landingMat.scale.set(
          DRONE_LANDING_MAT.width * deliverySetScale,
          DRONE_LANDING_MAT.thickness * deliverySetScale,
          DRONE_LANDING_MAT.depth * deliverySetScale,
        );
        landingMat.position.y = (DRONE_LANDING_MAT.thickness * deliverySetScale) / 2 + 0.002;
      }
      shadowRadius =
        object === 'parcel'
          ? (Math.max(DRONE_BOX.width, DRONE_BOX.depth) * deliverySetScale) / 2
          : ballRadius;
      drawDots();
      place();
    },
    state: () => ({ ...now, path: pathCount }),
  };
}
