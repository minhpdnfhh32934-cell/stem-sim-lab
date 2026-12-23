/** Static, metre-scaled tipper and bean-bag court scenes for Bài 18. */
import * as THREE from 'three';
import type { Bio3DScene, Bounds, SceneKit, Vec3 } from '@/biology/view3d/kit';
import type { Locale } from '@/app/i18n/types';
import { plain, sym } from '../common/symbols';
import { addMovingArrow } from './arrow';
import { addPlaceShadows } from './placeShadows';
import { Parts } from './props';
import { addCourseTimer, addTimerStand, surface } from './dynamicsProps';
import { enterPlace } from './place';
import type { DynamicsBuildOptions, DynamicsMode } from './dynamicsScene';
import { DUMP_BED_LENGTH, DUMP_TRUCK_LAYOUT, dumpInput } from '../incline/dumpBed/variants';
import {
  BAG_SIZE,
  bagInput,
  BAG_COURT_LENGTH,
  bagPictureEnd,
  bagStopDistance,
  bagStopTime,
  bagStopped,
} from '../incline/bagSlide/variants';
import { accelFor } from '../incline/model';
import { IS } from '../incline/engine';

type PlaceMode = Extract<DynamicsMode, 'dumpBed' | 'bagSlide'>;
type PlaceOptions = Omit<DynamicsBuildOptions, 'mode'>;

function floorFallback(kit: SceneKit, length: number): void {
  const floor = kit.mesh(
    kit.shared('incline-place-fallback-floor', () => new THREE.BoxGeometry(1, 1, 1)),
    kit.solid(kit.color('--place-ruler'), { roughness: 0.9 }),
  );
  floor.name = 'incline-place-fallback-floor';
  floor.scale.set(length, 0.02, 2.7);
  floor.position.set(length / 2, -0.01, 0);
}

function bounds(x0: number, x1: number, y1: number, z1: number): Bounds {
  const points: Vec3[] = [
    [x0, 0, -z1],
    [x0, y1, z1],
    [x1, 0, -z1],
    [x1, y1, z1],
  ];
  return {
    center: [(x0 + x1) / 2, y1 / 2, 0] as Vec3,
    radius: Math.hypot(x1 - x0, y1) / 2,
    points,
  };
}

/** The cross member that carries the foot of the hydraulic cylinder (m). */
const CYLINDER_FOOT_X = 1.65;
/** Height of the cab's window sill (m). */
const WAIST = 1.72;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

function moveLabel(
  label: THREE.Object3D,
  shown: boolean,
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
): void {
  label.visible = shown;
  if (!shown) return;
  const length = Math.hypot(dx, dy, dz);
  const offset = length > 0 ? 0.12 / length : 0;
  label.position.set(x + dx * (1 + offset), y + dy * (1 + offset), z + dz * (1 + offset));
}

function setBetween(
  mesh: THREE.Mesh,
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  direction: THREE.Vector3,
  middle: THREE.Vector3,
): void {
  direction.subVectors(to, from);
  const length = direction.length();
  middle.addVectors(from, to).multiplyScalar(0.5);
  mesh.position.copy(middle);
  mesh.quaternion.setFromUnitVectors(Y_AXIS, direction.multiplyScalar(1 / length));
  mesh.scale.set(radius, length, radius);
}

function wheelMatrices(
  mesh: THREE.InstancedMesh,
  positions: readonly (readonly [number, number, number])[],
  scale: Vec3,
  rotation: THREE.Quaternion,
): void {
  positions.forEach(([x, y, z], index) => {
    mesh.setMatrixAt(
      index,
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        rotation,
        new THREE.Vector3(...scale),
      ),
    );
  });
  mesh.instanceMatrix.needsUpdate = true;
}

function addTruck(
  kit: SceneKit,
  pathLength: number,
  q: ReturnType<typeof dumpInput>,
  locale: Locale,
): {
  shadowAnchor: THREE.Object3D;
  bed: THREE.Group;
  crate: THREE.Group;
  gate: THREE.Group;
  outerRod: THREE.Mesh;
  innerRod: THREE.Mesh;
  update: (s: number, state?: Float64Array | null) => void;
  state: () => unknown;
} {
  const steel = surface(kit, 'steel');
  const paint = surface(kit, 'paint');
  const tyre = surface(kit, 'tyre');
  const ink = surface(kit, 'ink');
  const layout = DUMP_TRUCK_LAYOUT;
  const wheelY = layout.wheelRadius;
  const chassis = new THREE.Group();
  chassis.name = 'dump-truck-chassis';
  kit.scene.add(chassis);

  for (const [side, z] of [
    ['left', -layout.rails.halfWidth],
    ['right', layout.rails.halfWidth],
  ] as const) {
    const rail = kit.mesh(
      kit.geometry(
        new THREE.BoxGeometry(
          layout.rails.endX - layout.rails.startX,
          layout.rails.top - layout.rails.bottom,
          0.12,
        ),
      ),
      ink,
      chassis,
    );
    rail.name = `dump-chassis-rail-${side}`;
    rail.position.set(
      (layout.rails.startX + layout.rails.endX) / 2,
      (layout.rails.top + layout.rails.bottom) / 2,
      z,
    );
  }
  const chassisParts = new Parts(kit, chassis);
  for (const x of [
    layout.hinge.x,
    layout.rearAxleX,
    CYLINDER_FOOT_X,
    layout.frontAxleX,
    layout.rails.endX,
  ])
    chassisParts.box(ink, [0.14, 0.12, 1.42], [x, (layout.rails.top + layout.rails.bottom) / 2, 0]);
  for (const x of [layout.rearAxleX, layout.frontAxleX]) {
    for (const z of [-layout.rails.halfWidth, layout.rails.halfWidth])
      chassisParts.box(ink, [0.12, 0.36, 0.12], [x, 0.6, z]);
  }
  chassisParts.done();

  // A half ring over each wheel, against the rail beside it.
  const mudguard = kit.geometry(
    new THREE.CylinderGeometry(1, 1, 1, 20, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2),
  );
  const rubber = kit.own(ink.clone());
  rubber.side = THREE.DoubleSide;
  const guards = kit.instanced(mudguard, rubber, 4, chassis);
  guards.name = 'dump-truck-mudguards';
  [layout.rearAxleX, layout.frontAxleX].forEach((x, i) => {
    [-0.86, 0.86].forEach((z, k) => {
      guards.setMatrixAt(
        2 * i + k,
        new THREE.Matrix4().makeScale(0.46, 0.46, 0.3).setPosition(x, wheelY, z),
      );
    });
  });
  const tank = kit.mesh(kit.cylinder(24), steel, chassis);
  tank.name = 'dump-truck-tank';
  tank.rotation.z = Math.PI / 2;
  tank.scale.set(0.2, 0.9, 0.2);
  tank.position.set(2.75, 0.68, layout.rails.halfWidth + 0.25);

  const hingePin = kit.mesh(kit.cylinder(20), steel, chassis);
  hingePin.name = 'dump-bed-hinge-pin';
  hingePin.rotation.x = Math.PI / 2;
  hingePin.scale.set(0.07, 0.68, 0.07);
  hingePin.position.set(layout.hinge.x, layout.hinge.y, 0);

  for (const [name, x] of [
    ['rear', layout.rearAxleX],
    ['front', layout.frontAxleX],
  ] as const) {
    const axle = kit.mesh(kit.geometry(new THREE.BoxGeometry(0.1, 0.1, 1.64)), steel, chassis);
    axle.name = `dump-${name}-axle`;
    axle.position.set(x, wheelY, 0);
  }

  const wheelZ = 0.9;
  const wheels = [
    [layout.rearAxleX, wheelY, -wheelZ],
    [layout.rearAxleX, wheelY, wheelZ],
    [layout.frontAxleX, wheelY, -wheelZ],
    [layout.frontAxleX, wheelY, wheelZ],
  ] as const;
  const wheelTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const tyres = kit.instanced(kit.cylinder(20), tyre, wheels.length, chassis);
  tyres.name = 'dump-truck-tyres';
  wheelMatrices(tyres, wheels, [layout.wheelRadius, 0.18, layout.wheelRadius], wheelTurn);
  const hubs = kit.instanced(kit.cylinder(16), steel, wheels.length, chassis);
  hubs.name = 'dump-truck-wheel-hubs';
  wheelMatrices(
    hubs,
    wheels.map(([x, y, z]) => [x, y, z + Math.sign(z) * 0.015] as const),
    [0.16, 0.195, 0.16],
    wheelTurn,
  );
  const boltPositions: [number, number, number][] = [];
  for (const [x, y, z] of wheels)
    for (let i = 0; i < 5; i++) {
      const angle = (2 * Math.PI * i) / 5;
      boltPositions.push([
        x + 0.105 * Math.cos(angle),
        y + 0.105 * Math.sin(angle),
        z + Math.sign(z) * 0.11,
      ]);
    }
  const bolts = kit.instanced(kit.cylinder(8), steel, boltPositions.length, chassis);
  bolts.name = 'dump-truck-wheel-bolts';
  wheelMatrices(bolts, boltPositions, [0.022, 0.018, 0.022], wheelTurn);

  const cab = new THREE.Group();
  cab.name = 'dump-truck-cab';
  chassis.add(cab);
  const cabTop = layout.cab.bottom + layout.cab.height;
  const cabEnd = layout.cab.startX + layout.cab.length;
  // The side of a cab over the axle: upright back, windscreen leaning back over the lamps.
  const BEVEL = 0.03;
  const side = new THREE.Shape();
  side.moveTo(layout.cab.startX + BEVEL, layout.cab.bottom + BEVEL);
  side.lineTo(cabEnd - BEVEL, layout.cab.bottom + BEVEL);
  side.lineTo(cabEnd - BEVEL, WAIST);
  side.lineTo(cabEnd - 0.34, cabTop - BEVEL);
  side.lineTo(layout.cab.startX + 0.1, cabTop - BEVEL);
  side.lineTo(layout.cab.startX + BEVEL, cabTop - 0.12);
  side.closePath();
  const cabShell = kit.mesh(
    kit.geometry(
      new THREE.ExtrudeGeometry(side, {
        depth: layout.cab.width - 2 * BEVEL,
        bevelSize: BEVEL,
        bevelThickness: BEVEL,
        bevelSegments: 2,
      }).translate(0, 0, BEVEL - layout.cab.width / 2),
    ),
    paint,
    cab,
  );
  cabShell.name = 'dump-truck-cab-shell';

  const pane = kit.solid(kit.color('--place-ink'), { roughness: 0.12, metalness: 0.3 });
  const windowSide = new THREE.Shape();
  windowSide.moveTo(layout.cab.startX + 0.42, WAIST + 0.05);
  windowSide.lineTo(cabEnd - 0.16, WAIST + 0.05);
  windowSide.lineTo(cabEnd - 0.44, cabTop - 0.17);
  windowSide.lineTo(layout.cab.startX + 0.42, cabTop - 0.17);
  windowSide.closePath();
  const windows = kit.mesh(
    kit.geometry(
      new THREE.ExtrudeGeometry(windowSide, {
        depth: layout.cab.width + 0.016,
        bevelEnabled: false,
      }).translate(0, 0, -layout.cab.width / 2 - 0.008),
    ),
    pane,
    cab,
  );
  windows.name = 'dump-truck-side-windows';
  const lean = new THREE.Vector2(0.31, cabTop - BEVEL - WAIST);
  const windscreen = kit.mesh(
    kit.geometry(new THREE.BoxGeometry(0.02, 0.8 * lean.length(), layout.cab.width - 0.24)),
    pane,
    cab,
  );
  windscreen.name = 'dump-truck-dark-glass';
  windscreen.rotation.z = Math.atan2(lean.x, lean.y);
  windscreen.position.set(
    cabEnd - BEVEL - lean.x / 2 + BEVEL * Math.cos(windscreen.rotation.z),
    WAIST + lean.y / 2 + BEVEL * Math.sin(windscreen.rotation.z),
    0,
  );

  const cabDetails = new Parts(kit, cab);
  // Grille, door handles, steps and the two mirrors on their arms.
  for (let i = 0; i < 3; i++) cabDetails.box(ink, [0.03, 0.05, 1.1], [cabEnd, 1.25 + 0.1 * i, 0]);
  for (const z of [-1, 1]) {
    cabDetails.box(ink, [0.16, 0.035, 0.03], [layout.cab.startX + 0.55, 1.52, z * 1.01]);
    cabDetails.box(ink, [0.5, 0.05, 0.2], [layout.cab.startX + 0.55, 0.87, z * 0.93]);
    cabDetails.box(ink, [0.03, 0.03, 0.2], [cabEnd - 0.2, 2.2, z * 1.08]);
    cabDetails.box(ink, [0.05, 0.34, 0.16], [cabEnd - 0.2, 2.06, z * 1.2]);
  }
  cabDetails.done();

  const headlights = kit.instanced(
    kit.geometry(new THREE.BoxGeometry(1, 1, 1)),
    surface(kit, 'label'),
    2,
    cab,
  );
  headlights.name = 'dump-truck-headlights';
  for (const [index, z] of [-0.55, 0.55].entries())
    headlights.setMatrixAt(
      index,
      new THREE.Matrix4().compose(
        new THREE.Vector3(layout.cab.startX + layout.cab.length + 0.01, 1.1, z),
        new THREE.Quaternion(),
        new THREE.Vector3(0.06, 0.06, 0.24),
      ),
    );
  headlights.instanceMatrix.needsUpdate = true;
  const bumper = kit.mesh(
    kit.geometry(new THREE.BoxGeometry(0.22, 0.16, layout.cab.width + 0.1)),
    steel,
    cab,
  );
  bumper.name = 'dump-truck-front-bumper';
  bumper.position.set(layout.bumperX, 0.82, 0);

  const doorSegments: THREE.Vector3[] = [];
  for (const z of [-1, 1]) {
    const face = z * 1.012;
    const corners = [
      new THREE.Vector3(layout.cab.startX + 0.36, 0.98, face),
      new THREE.Vector3(layout.cab.startX + 0.36, cabTop - 0.1, face),
      new THREE.Vector3(cabEnd - 0.42, cabTop - 0.1, face),
      new THREE.Vector3(cabEnd - 0.12, WAIST, face),
      new THREE.Vector3(cabEnd - 0.12, 0.98, face),
    ];
    for (let i = 0; i < corners.length; i++) {
      const corner = corners[i];
      const next = corners[(i + 1) % corners.length];
      if (corner && next) doorSegments.push(corner, next);
    }
  }
  const doorLines = new THREE.LineSegments(
    kit.geometry(new THREE.BufferGeometry().setFromPoints(doorSegments)),
    kit.own(new THREE.LineBasicMaterial({ color: kit.color('--place-ink') })),
  );
  doorLines.name = 'dump-truck-door-lines';
  cab.add(doorLines);

  const bed = new THREE.Group();
  bed.name = 'dump-bed';
  bed.position.set(layout.hinge.x, layout.hinge.y, 0);
  chassis.add(bed);
  const bedParts = new Parts(kit, bed);
  bedParts.box(steel, [DUMP_BED_LENGTH, 0.04, 1.7], [1.55, 0.02, 0]);
  bedParts.box(steel, [DUMP_BED_LENGTH, 0.12, 0.04], [1.55, 0.06, 0.84]);
  bedParts.box(steel, [DUMP_BED_LENGTH, 0.35, 0.04], [1.55, 0.175, -0.84]);
  // Headboard, and the posts that hold the far board.
  const head = DUMP_BED_LENGTH - 0.15;
  bedParts.box(steel, [0.05, 0.6, 1.7], [head - 0.015, 0.3, 0]);
  for (const x of [0.1, 0.9, 1.7, 2.5]) bedParts.box(steel, [0.06, 0.4, 0.05], [x, 0.18, -0.87]);
  for (const x of [0.45, 1.15, 1.85, 2.55]) bedParts.box(steel, [0.035, 0.06, 1.58], [x, -0.03, 0]);
  for (const z of [-0.62, 0.62]) bedParts.box(steel, [0.035, 0.06, 0.035], [0.15, -0.03, z]);
  bedParts.done();

  const crate = new THREE.Group();
  crate.name = 'dump-crate';
  bed.add(crate);
  crate.position.y = 0.04;
  const wood = surface(kit, 'deck');
  const crateParts = new Parts(kit, crate);
  for (let i = 0; i < 4; i++)
    crateParts.box(wood, [0.15, 0.04, 0.48], [-0.225 + i * 0.15, 0.02, 0]);
  for (const z of [-0.23, 0.23]) crateParts.box(wood, [0.56, 0.56, 0.04], [0, 0.32, z]);
  for (const x of [-0.28, 0.28]) crateParts.box(wood, [0.04, 0.56, 0.46], [x, 0.32, 0]);
  for (const x of [-0.28, 0.28])
    for (const z of [-0.23, 0.23]) crateParts.box(wood, [0.04, 0.6, 0.04], [x, 0.3, z]);
  crateParts.done();

  // The coloured line is the initial slide path, outside the crate's footprint.
  const pathGeo = kit.geometry(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.15, 0.045, 0.61),
      new THREE.Vector3(-0.15 + pathLength, 0.045, 0.61),
    ]),
  );
  const path = new THREE.Line(
    pathGeo,
    kit.own(new THREE.LineBasicMaterial({ color: kit.color('--chart-2') })),
  );
  path.name = 'dump-crate-path';
  bed.add(path);

  const gate = new THREE.Group();
  gate.name = 'dump-tailgate';
  chassis.add(gate);
  const gateParts = new Parts(kit, gate);
  gateParts.box(steel, [0.04, 0.36, 1.7], [0, -0.18, 0]);
  gateParts.done();

  const foot = new THREE.Vector3(CYLINDER_FOOT_X, layout.rails.top, 0);
  const attach = new THREE.Vector3();
  const innerStart = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const middle = new THREE.Vector3();
  const outerRod = kit.mesh(kit.cylinder(16), steel, chassis);
  outerRod.name = 'dump-hydraulic-sleeve';
  const innerRod = kit.mesh(kit.cylinder(12), surface(kit, 'brass'), chassis);
  innerRod.name = 'dump-hydraulic-rod';

  const weightArrow = addMovingArrow(kit, {
    radius: 0.02,
    color: kit.color('--chart-3'),
    name: 'dump-weight-arrow',
    overlay: true,
  });
  const normalArrow = addMovingArrow(kit, {
    radius: 0.02,
    color: kit.color('--chart-3'),
    name: 'dump-normal-arrow',
    overlay: true,
  });
  const frictionArrow = addMovingArrow(kit, {
    radius: 0.02,
    color: kit.color('--chart-4'),
    name: 'dump-friction-arrow',
    overlay: true,
  });
  // 'value': where two of these names meet, one moves aside and neither is hidden.
  const weightLabel = kit.label(plain(sym(locale).weight), [0, 0, 0], 'value');
  weightLabel.name = 'dump-weight-label';
  const normalLabel = kit.label('N', [0, 0, 0], 'muted');
  normalLabel.name = 'dump-normal-label';
  const frictionLabel = kit.label(plain(sym(locale).friction), [0, 0, 0], 'muted');
  frictionLabel.name = 'dump-friction-label';
  const crateCenter = new THREE.Vector3();
  const forceScale = 1.1 / (q.m * q.g);
  const defaultFriction = accelFor(q, 0).friction;

  const protractorPts: THREE.Vector3[] = [];
  const theta = (kit.scene.userData.dumpAngle as number | undefined) ?? 0;
  const arcAngle = theta;
  for (let i = 0; i <= 24; i++) {
    const a = (arcAngle * i) / 24;
    protractorPts.push(
      new THREE.Vector3(
        layout.hinge.x + 0.7 * Math.cos(a),
        layout.hinge.y + 0.7 * Math.sin(a),
        0.96,
      ),
    );
  }
  const protractor = new THREE.Line(
    kit.geometry(new THREE.BufferGeometry().setFromPoints(protractorPts)),
    kit.own(new THREE.LineBasicMaterial({ color: kit.color('--place-steel') })),
  );
  protractor.name = 'dump-protractor-arc';
  kit.scene.add(protractor);
  const label = kit.label(
    `θ = ${Number(kit.scene.userData.dumpAngleDegrees ?? 25).toFixed(0)}°`,
    [layout.hinge.x + 1.5, layout.hinge.y, 0.96],
    'value',
  );
  label.name = 'dump-protractor-label';

  return {
    shadowAnchor: tank,
    bed,
    crate,
    gate,
    outerRod,
    innerRod,
    update(s, state) {
      const angle = Number(kit.scene.userData.dumpAngle ?? (25 * Math.PI) / 180);
      bed.rotation.z = angle;
      crate.position.set(s + 0.15, 0.04, 0);
      const tailX = layout.hinge.x - 0.15 * Math.cos(angle);
      const tailY = layout.hinge.y - 0.15 * Math.sin(angle);
      gate.position.set(tailX, tailY, 0);
      bed.localToWorld(attach.set(2.35, -0.02, 0));
      innerStart.copy(foot).lerp(attach, 0.58);
      setBetween(outerRod, foot, innerStart, 0.055, direction, middle);
      setBetween(innerRod, innerStart, attach, 0.028, direction, middle);

      crate.localToWorld(crateCenter.set(0, 0.3, 0));
      const x = crateCenter.x;
      const y = crateCenter.y;
      const z = crateCenter.z;
      const down = -q.m * q.g * forceScale;
      const normalLength = q.m * q.g * Math.cos(angle) * forceScale;
      const friction = state?.[IS.friction] ?? defaultFriction;
      const nx = -Math.sin(angle) * normalLength;
      const ny = Math.cos(angle) * normalLength;
      const fx = Math.cos(angle) * friction * forceScale;
      const fy = Math.sin(angle) * friction * forceScale;
      // Friction acts where the crate touches the bed: drawn from the upper edge of that face.
      const ex = x + 0.3 * Math.cos(angle) + 0.3 * Math.sin(angle);
      const ey = y + 0.3 * Math.sin(angle) - 0.3 * Math.cos(angle);
      weightArrow.set(x, y, z, 0, down, 0);
      normalArrow.set(x, y, z, nx, ny, 0);
      frictionArrow.set(ex, ey, z, fx, fy, 0);
      moveLabel(weightLabel, weightArrow.group.visible, x, y, z, 0, down, 0);
      moveLabel(normalLabel, normalArrow.group.visible, x, y, z, nx, ny, 0);
      // Past its arrow and above it: the arrow is short, a name at its tip would hide it.
      frictionLabel.visible = frictionArrow.group.visible;
      frictionLabel.position.set(
        ex + fx + 0.3 * Math.cos(angle) - 0.2 * Math.sin(angle),
        ey + fy + 0.3 * Math.sin(angle) + 0.2 * Math.cos(angle),
        z,
      );
    },
    state: () => ({
      wheelBottomY: 0,
      wheelRadius: layout.wheelRadius,
      wheelCenterY: wheelY,
      railStartX: layout.rails.startX,
      railEndX: layout.rails.endX,
      railTopY: layout.rails.top,
      rearAxleX: layout.rearAxleX,
      frontAxleX: layout.frontAxleX,
      cabStartX: layout.cab.startX,
      cabEndX: layout.cab.startX + layout.cab.length,
      cabBottomY: layout.cab.bottom,
      cabTopY: cabTop,
      cabWidth: layout.cab.width,
      hinge: [layout.hinge.x, layout.hinge.y, 0],
      cylinderBetweenAxles: foot.x > layout.rearAxleX && foot.x < layout.frontAxleX,
      bedAngle: bed.rotation.z,
      /** The crate's lower edge from the tail edge, along the bed (m). */
      crateEdge: crate.position.x - 0.3 + 0.15,
      crateBase: [crate.position.x - 0.3, crate.position.y, crate.position.z],
      crateCenter: crate.getWorldPosition(new THREE.Vector3()).toArray(),
      tailX: gate.position.x,
      tailY: gate.position.y,
      cylinderFoot: foot.toArray(),
      cylinderAttach: attach.toArray(),
      cylinderOuterLength: outerRod.scale.y,
      cylinderInnerLength: innerRod.scale.y,
    }),
  };
}

function buildDump(kit: SceneKit, o: PlaceOptions): Bio3DScene {
  const q = dumpInput(o.params);
  kit.scene.userData.dumpAngle = q.theta;
  kit.scene.userData.dumpAngleDegrees = (q.theta * 180) / Math.PI;
  if (o.place)
    enterPlace(kit, o.place, {
      ground: 14,
      shadow: { center: [2.4, 0.5, 0], radius: 3.2 },
    });
  else floorFallback(kit, 13);
  const truck = addTruck(kit, o.params.d ?? 2.4, q, o.locale ?? 'vi');
  const shadows = addPlaceShadows(kit, [
    {
      object: truck.shadowAnchor,
      groundY: 0,
      bottomOffset: truck.shadowAnchor.position.y,
      radiusX: 2.6,
      radiusZ: 1.2,
      fadeHeight: 0,
    },
  ]);
  truck.update(o.params.d ?? 2.4, o.read());
  const label = kit.scene.getObjectByName('dump-protractor-label') as THREE.Object3D & {
    element?: HTMLElement;
  };
  // In the angle it names, just past the arc.
  label.position.set(
    DUMP_TRUCK_LAYOUT.hinge.x + 1.5 * Math.cos(q.theta / 2),
    DUMP_TRUCK_LAYOUT.hinge.y + Math.max(0.42, 1.5 * Math.sin(q.theta / 2)),
    0.96,
  );
  if (label.element) {
    label.element.textContent = `θ = ${o.formatAngle?.(q.theta) ?? `${(q.theta * 180) / Math.PI}°`}`;
  }

  return {
    kit,
    bounds: bounds(
      DUMP_TRUCK_LAYOUT.rails.startX - 0.6,
      DUMP_TRUCK_LAYOUT.rails.endX + 0.2,
      Math.max(
        DUMP_TRUCK_LAYOUT.cab.bottom + DUMP_TRUCK_LAYOUT.cab.height + 0.2,
        DUMP_TRUCK_LAYOUT.hinge.y +
          ((o.params.d ?? 2.4) + 0.45) * Math.sin(q.theta) +
          0.6 * Math.cos(q.theta) +
          0.15,
        DUMP_TRUCK_LAYOUT.hinge.y +
          (DUMP_BED_LENGTH - 0.15) * Math.sin(q.theta) +
          0.35 * Math.cos(q.theta) +
          0.15,
      ),
      1.05,
    ),
    setTime(_t) {
      const state = o.read();
      truck.update(state?.[IS.s] ?? o.params.d ?? 2.4, state);
      shadows.update();
    },
    state: truck.state,
  };
}

function buildBag(kit: SceneKit, o: PlaceOptions): Bio3DScene {
  const p = o.params;
  const end = bagPictureEnd(p);
  const courtEnd = BAG_COURT_LENGTH;
  const standX = Math.min(end - 0.15, Math.max(3.7, end - 0.35));
  if (o.place)
    enterPlace(kit, o.place, {
      ground: Math.max(13, courtEnd + 2),
      shadow: { center: [Math.min(end / 2, courtEnd / 2), 0.1, 0], radius: Math.max(4.2, end / 2) },
    });
  else floorFallback(kit, Math.max(12, courtEnd + 1));

  const ruler = surface(kit, 'ruler');
  const marks = new Parts(kit, kit.scene);
  marks.box(ruler, [0.05, 0.002, 0.5], [0, 0.001, 0]);
  marks.box(ruler, [0.05, 0.002, 0.5], [p.L ?? 3, 0.001, 0]);
  for (const z of [-0.25, 0.25]) {
    marks.box(ruler, [0.2, 0.002, 0.025], [p.L ?? 3, 0.002, z]);
  }
  for (const x of [(p.L ?? 3) - 0.1, (p.L ?? 3) + 0.1])
    marks.box(ruler, [0.025, 0.002, 0.5], [x, 0.002, 0]);
  for (let i = 0; i <= courtEnd * 4; i++) {
    const x = i / 4;
    marks.box(ruler, [0.012, 0.002, i % 4 === 0 ? 0.24 : 0.12], [x, 0.002, 0]);
  }
  marks.done();
  kit.label(o.formatDistance(0), [0.14, 0.25, 0], 'value').name = 'bag-release-distance';
  kit.label(o.formatDistance(p.L ?? 3), [(p.L ?? 3) - 0.05, 0.25, 0], 'value').name =
    'bag-target-distance';

  const stopMark = kit.mesh(
    kit.geometry(new THREE.BoxGeometry(0.035, 0.28, 0.035)),
    kit.solid(kit.color('--chart-2')),
  );
  // Only once the bag has stopped: before that it would give the answer away.
  stopMark.visible = false;
  stopMark.name = 'bag-stop-marker';
  stopMark.position.set(bagStopDistance(p), 0.14, -0.3);

  const bag = new THREE.Group();
  bag.name = 'bag-slide-bag';
  kit.scene.add(bag);
  const shadows = o.place
    ? addPlaceShadows(kit, [
        {
          object: bag,
          groundY: 0,
          bottomOffset: 0,
          radiusX: BAG_SIZE.length / 2,
          radiusZ: BAG_SIZE.width / 2,
          fadeHeight: 0,
        },
      ])
    : null;
  const cloth = kit.solid(kit.color('--place-ball'), { roughness: 0.95, metalness: 0 });
  const pillow = kit.geometry(kit.roundedBox(4).clone());
  const pos = pillow.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / 2;
    const y = pos.getY(i) / 2;
    const z = pos.getZ(i) / 2;
    if (y > 0.35) {
      const sag = 0.11 * (1 - Math.min(1, (x * x) / 0.3 + (z * z) / 0.7));
      pos.setY(i, pos.getY(i) - Math.max(0, sag) * 2);
    }
  }
  pos.needsUpdate = true;
  pillow.computeBoundingBox();
  const pillowBounds = pillow.boundingBox;
  if (pillowBounds) {
    const low = pillowBounds.min.y;
    const span = pillowBounds.max.y - low;
    for (let i = 0; i < pos.count; i++) pos.setY(i, (2 * (pos.getY(i) - low)) / span - 1);
    pos.needsUpdate = true;
  }
  pillow.computeVertexNormals();
  pillow.computeBoundingBox();
  const soft = kit.mesh(pillow, cloth, bag);
  soft.name = 'bean-bag-soft-body';
  soft.scale.set(BAG_SIZE.length / 2, BAG_SIZE.height / 2, BAG_SIZE.width / 2);
  soft.position.y = BAG_SIZE.height / 2;

  const seamGeo = kit.geometry(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.065, 0.048, 0),
      new THREE.Vector3(-0.033, 0.041, 0),
      new THREE.Vector3(0, 0.039, 0),
      new THREE.Vector3(0.033, 0.041, 0),
      new THREE.Vector3(0.065, 0.048, 0),
    ]),
  );
  const seam = new THREE.Line(
    seamGeo,
    kit.own(new THREE.LineBasicMaterial({ color: kit.color('--place-ink') })),
  );
  seam.name = 'bean-bag-seam';
  bag.add(seam);
  const ears = new Parts(kit, bag);
  ears.box(cloth, [0.035, 0.02, 0.035], [-0.09, 0.035, -0.07], [0, 0, -0.2]);
  ears.box(cloth, [0.035, 0.02, 0.035], [0.09, 0.035, 0.07], [0, 0, 0.2]);
  ears.done();

  const q = bagInput(p);
  const locale = o.locale ?? 'vi';
  const velocityArrow = addMovingArrow(kit, {
    radius: 0.01,
    color: kit.color('--chart-1'),
    name: 'bag-velocity-arrow',
    overlay: true,
  });
  const frictionArrow = addMovingArrow(kit, {
    radius: 0.01,
    color: kit.color('--chart-4'),
    name: 'bag-friction-arrow',
    overlay: true,
  });
  const velocityLabel = kit.label('v', [0, 0, 0], 'muted');
  velocityLabel.name = 'bag-velocity-label';
  const frictionLabel = kit.label(plain(sym(locale).friction), [0, 0, 0], 'muted');
  frictionLabel.name = 'bag-friction-label';
  const forceScale = 0.5 / (q.m * q.g);
  const y = BAG_SIZE.height / 2;

  addTimerStand(kit, o.place, [standX, 0.15, -0.75]);
  const timer = addCourseTimer(kit, [standX, 0.3, -0.75]);
  const stopAt = bagStopTime(p);
  const objectCount = () => {
    let count = 0;
    kit.scene.traverse(() => count++);
    return count;
  };
  const beforeObjects = objectCount();
  return {
    kit,
    bounds: (() => {
      const viewEnd = Math.max((p.L ?? 3) + 0.1, bagStopDistance(p) + 0.1, standX + 0.175);
      // Room before the line for the friction arrow and its name.
      const view = bounds(Math.min(-0.32, -0.12 - 0.5 * q.muK), viewEnd, 0.36, 0.28);
      view.fitMargin = 1;
      view.fitEye = 1.2;
      return view;
    })(),
    setTime(t) {
      const state = o.read();
      // The state between two engine steps is a blend: past the stop, the bag is at rest there.
      const stopped = bagStopped(p, t);
      const x = stopped ? bagStopDistance(p) : (state?.[IS.s] ?? 0);
      const speed = stopped ? 0 : (state?.[IS.v] ?? q.v0);
      const friction = stopped ? 0 : (state?.[IS.friction] ?? accelFor(q, q.v0).friction);
      bag.position.set(x, 0, 0);
      shadows?.update();
      const velocityLength = Math.max(0, speed * 0.18);
      const frictionLength = friction * forceScale;
      velocityArrow.set(x, y, 0, velocityLength, 0, 0);
      frictionArrow.set(x, y, 0, frictionLength, 0, 0);
      moveLabel(velocityLabel, velocityArrow.group.visible, x, y, 0, velocityLength, 0, 0);
      moveLabel(frictionLabel, frictionArrow.group.visible, x, y, 0, frictionLength, 0, 0);
      stopMark.visible = stopped && q.v0 > 0;
      const reading = stopped ? o.formatTime(stopAt) : '';
      if (timer.text() !== reading) timer.show(reading);
    },
    state: () => ({
      bagX: bag.position.x,
      bagBottomY: 0,
      bagSize: BAG_SIZE,
      courtEnd,
      target: p.L ?? 3,
      stopDistance: bagStopDistance(p),
      timerStandX: standX,
      timer: timer.text(),
      objects: objectCount(),
      objectsAtBuild: beforeObjects,
    }),
  };
}

export function buildInclinePlaceScene(
  kit: SceneKit,
  mode: PlaceMode,
  options: PlaceOptions,
): Bio3DScene {
  return mode === 'dumpBed' ? buildDump(kit, options) : buildBag(kit, options);
}
