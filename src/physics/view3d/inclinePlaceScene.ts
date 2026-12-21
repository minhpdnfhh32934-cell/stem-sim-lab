/** Static, metre-scaled tipper and bean-bag court scenes for Bài 18. */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import type { Locale } from '@/app/i18n/types';
import { plain, sym } from '../common/symbols';
import { addMovingArrow } from './arrow';
import { Parts } from './props';
import { addCourseTimer, addTimerStand, surface } from './dynamicsProps';
import { enterPlace } from './place';
import type { DynamicsBuildOptions, DynamicsMode } from './dynamicsScene';
import { DUMP_BED_LENGTH, dumpInput } from '../incline/dumpBed/variants';
import {
  BAG_COURT_LENGTH,
  BAG_SIZE,
  bagInput,
  bagPictureEnd,
  bagStopDistance,
  bagStopTime,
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

function bounds(x0: number, x1: number, y1: number, z1: number) {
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
  const offset = length > 0 ? 0.06 / length : 0;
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
  const parts = new Parts(kit, kit.scene);
  for (const z of [-0.68, 0.68]) {
    parts.box(steel, [3.3, 0.08, 0.08], [1.68, 0.62, z]);
    for (const x of [0.7, 2.7, 3.2]) parts.box(steel, [0.1, 0.08, 1.38], [x, 0.62, 0]);
  }
  // A full-size cab side profile: the slanted front face is the windscreen bevel.
  const cabShape = new THREE.Shape();
  cabShape.moveTo(3.45, 0.62);
  cabShape.lineTo(4.95, 0.62);
  cabShape.lineTo(4.95, 1.95);
  cabShape.lineTo(4.65, 2.12);
  cabShape.lineTo(3.45, 2.12);
  cabShape.closePath();
  const cabGeo = kit.geometry(
    new THREE.ExtrudeGeometry(cabShape, { depth: 1.7, bevelEnabled: false }),
  );
  const cab = kit.mesh(cabGeo, paint);
  cab.name = 'dump-truck-cab';
  cab.position.z = -0.85;

  const cabDetails = new Parts(kit, kit.scene);
  // Inset panes, handles and head lamps use only place colours.
  cabDetails.box(ink, [0.92, 0.36, 0.012], [4.08, 1.77, 0.858]);
  cabDetails.box(ink, [0.92, 0.36, 0.012], [4.08, 1.77, -0.858]);
  cabDetails.box(surface(kit, 'label'), [0.08, 0.045, 0.025], [4.87, 0.96, 0.86]);
  cabDetails.box(surface(kit, 'label'), [0.08, 0.045, 0.025], [4.87, 0.96, -0.86]);
  cabDetails.done();

  const doorGeometry = kit.geometry(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(4.13, 0.68, 0.872),
      new THREE.Vector3(4.13, 1.57, 0.872),
      new THREE.Vector3(3.53, 1.54, 0.872),
      new THREE.Vector3(4.83, 1.54, 0.872),
      new THREE.Vector3(3.52, 0.68, 0.872),
      new THREE.Vector3(3.52, 1.57, 0.872),
    ]),
  );
  const doorLines = new THREE.LineSegments(
    doorGeometry,
    kit.own(new THREE.LineBasicMaterial({ color: kit.color('--place-steel') })),
  );
  doorLines.name = 'dump-truck-door-lines';
  kit.scene.add(doorLines);

  const wheels = [
    [0.7, 0.38, -0.78],
    [0.7, 0.38, 0.78],
    [2.7, 0.38, -0.78],
    [2.7, 0.38, 0.78],
  ] as const;
  const wheelTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const tyres = kit.instanced(kit.cylinder(20), tyre, wheels.length, kit.scene);
  tyres.name = 'dump-truck-tyres';
  wheelMatrices(tyres, wheels, [0.38, 0.18, 0.38], wheelTurn);
  const hubs = kit.instanced(kit.cylinder(16), steel, wheels.length, kit.scene);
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
  const bolts = kit.instanced(kit.cylinder(8), steel, boltPositions.length, kit.scene);
  bolts.name = 'dump-truck-wheel-bolts';
  wheelMatrices(bolts, boltPositions, [0.022, 0.018, 0.022], wheelTurn);

  const bed = new THREE.Group();
  bed.name = 'dump-bed';
  bed.position.set(0.15, 0.85, 0);
  kit.scene.add(bed);
  const bedParts = new Parts(kit, bed);
  bedParts.box(steel, [DUMP_BED_LENGTH, 0.04, 1.7], [1.55, -0.02, 0]);
  bedParts.box(steel, [DUMP_BED_LENGTH, 0.12, 0.04], [1.55, 0.06, 0.83]);
  bedParts.box(steel, [DUMP_BED_LENGTH, 0.35, 0.04], [1.55, 0.175, -0.83]);
  for (const x of [0.45, 1.15, 1.85, 2.55]) bedParts.box(steel, [0.035, 0.08, 1.58], [x, -0.08, 0]);
  for (const z of [-0.62, 0.62]) bedParts.box(steel, [0.035, 0.08, 0.035], [0.15, -0.08, z]);
  bedParts.done();

  const crate = new THREE.Group();
  crate.name = 'dump-crate';
  bed.add(crate);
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
      new THREE.Vector3(-0.15, 0.009, 0.61),
      new THREE.Vector3(-0.15 + pathLength, 0.009, 0.61),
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
  kit.scene.add(gate);
  const gateParts = new Parts(kit, gate);
  gateParts.box(steel, [0.04, 0.36, 1.7], [0, -0.18, 0]);
  gateParts.done();

  const foot = new THREE.Vector3(1.0, 0.62, 0);
  const attach = new THREE.Vector3();
  const innerStart = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const middle = new THREE.Vector3();
  const outerRod = kit.mesh(kit.cylinder(16), steel);
  outerRod.name = 'dump-hydraulic-sleeve';
  const innerRod = kit.mesh(kit.cylinder(12), surface(kit, 'brass'));
  innerRod.name = 'dump-hydraulic-rod';

  const weightArrow = addMovingArrow(kit, {
    radius: 0.012,
    color: kit.color('--chart-3'),
    name: 'dump-weight-arrow',
    overlay: true,
  });
  const normalArrow = addMovingArrow(kit, {
    radius: 0.012,
    color: kit.color('--chart-3'),
    name: 'dump-normal-arrow',
    overlay: true,
  });
  const frictionArrow = addMovingArrow(kit, {
    radius: 0.012,
    color: kit.color('--chart-4'),
    name: 'dump-friction-arrow',
    overlay: true,
  });
  const weightLabel = kit.label(plain(sym(locale).weight), [0, 0, 0], 'muted');
  weightLabel.name = 'dump-weight-label';
  const normalLabel = kit.label('N', [0, 0, 0], 'muted');
  normalLabel.name = 'dump-normal-label';
  const frictionLabel = kit.label(plain(sym(locale).friction), [0, 0, 0], 'muted');
  frictionLabel.name = 'dump-friction-label';
  const crateCenter = new THREE.Vector3();
  const forceScale = 0.82 / (q.m * q.g);
  const defaultFriction = accelFor(q, 0).friction;

  const protractorPts: THREE.Vector3[] = [];
  const theta = (kit.scene.userData.dumpAngle as number | undefined) ?? 0;
  const arcAngle = theta;
  for (let i = 0; i <= 24; i++) {
    const a = (arcAngle * i) / 24;
    protractorPts.push(new THREE.Vector3(0.15 + 0.7 * Math.cos(a), 0.85 + 0.7 * Math.sin(a), 0.96));
  }
  const protractor = new THREE.Line(
    kit.geometry(new THREE.BufferGeometry().setFromPoints(protractorPts)),
    kit.own(new THREE.LineBasicMaterial({ color: kit.color('--place-steel') })),
  );
  protractor.name = 'dump-protractor-arc';
  kit.scene.add(protractor);
  const label = kit.label(
    `θ = ${Number(kit.scene.userData.dumpAngleDegrees ?? 25).toFixed(0)}°`,
    [0.15 + 0.75, 0.87, 0.96],
    'muted',
  );
  label.name = 'dump-protractor-label';

  return {
    bed,
    crate,
    gate,
    outerRod,
    innerRod,
    update(s, state) {
      const angle = Number(kit.scene.userData.dumpAngle ?? (25 * Math.PI) / 180);
      bed.rotation.z = angle;
      crate.position.set(s + 0.15, 0, 0);
      const tailX = 0.15 - 0.15 * Math.cos(angle);
      const tailY = 0.85 - 0.15 * Math.sin(angle);
      gate.position.set(tailX, tailY, 0);
      attach.set(0.15 + 2.5 * Math.cos(angle), 0.85 + 2.5 * Math.sin(angle), 0);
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
      weightArrow.set(x, y, z, 0, down, 0);
      normalArrow.set(x, y, z, nx, ny, 0);
      frictionArrow.set(x, y, z, fx, fy, 0);
      moveLabel(weightLabel, weightArrow.group.visible, x, y, z, 0, down, 0);
      moveLabel(normalLabel, normalArrow.group.visible, x, y, z, nx, ny, 0);
      moveLabel(frictionLabel, frictionArrow.group.visible, x, y, z, fx, fy, 0);
    },
    state: () => ({
      wheelBottomY: 0,
      wheelRadius: 0.38,
      bedAngle: bed.rotation.z,
      crateBaseOnFloor: true,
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
  kit.shadow(0.015, 2.6, 1.2, 0.18);

  const truck = addTruck(kit, o.params.d ?? 2.4, q, o.locale ?? 'vi');
  const arc = q.theta;
  truck.update(o.params.d ?? 2.4, o.read());
  const label = kit.scene.getObjectByName('dump-protractor-label') as THREE.Object3D & {
    element?: HTMLElement;
  };
  label.position.set(0.15 + 0.75 * Math.cos(arc / 2), 0.85 + 0.75 * Math.sin(arc / 2), 0.96);
  if (label.element) {
    label.element.textContent = `θ = ${o.formatAngle?.(q.theta) ?? `${(q.theta * 180) / Math.PI}°`}`;
  }

  return {
    kit,
    bounds: bounds(
      -0.45,
      5.25,
      Math.max(
        2.35,
        0.85 + ((o.params.d ?? 2.4) + 0.45) * Math.sin(q.theta) + 0.6 * Math.cos(q.theta) + 0.15,
        0.85 + 3.25 * Math.sin(q.theta) + 0.35 * Math.cos(q.theta) + 0.15,
      ),
      1.05,
    ),
    setTime(_t) {
      const state = o.read();
      truck.update(state?.[IS.s] ?? o.params.d ?? 2.4, state);
    },
    state: truck.state,
  };
}

function buildBag(kit: SceneKit, o: PlaceOptions): Bio3DScene {
  const p = o.params;
  const end = bagPictureEnd(p);
  if (o.place)
    enterPlace(kit, o.place, {
      ground: 13,
      shadow: { center: [4, 0.1, 0], radius: 4.2 },
    });
  else floorFallback(kit, 12);

  const ruler = surface(kit, 'ruler');
  const marks = new Parts(kit, kit.scene);
  marks.box(ruler, [0.05, 0.002, 1.2], [0, 0.001, 0]);
  marks.box(ruler, [0.05, 0.002, 1.2], [p.L ?? 3, 0.001, 0]);
  for (let i = 0; i <= BAG_COURT_LENGTH * 4; i++) {
    const x = i / 4;
    marks.box(ruler, [0.012, 0.002, i % 4 === 0 ? 0.24 : 0.12], [x, 0.002, 0]);
  }
  marks.done();
  kit.label(o.formatDistance(0), [-0.42, 0.02, -0.85], 'value').name = 'bag-release-distance';
  kit.label(o.formatDistance(0), [p.L ?? 3, 0.02, -0.85], 'value').name = 'bag-target-distance';
  kit.label(o.formatDistance(BAG_COURT_LENGTH), [BAG_COURT_LENGTH, 0.02, -0.85], 'value').name =
    'bag-court-distance';

  const bag = new THREE.Group();
  bag.name = 'bag-slide-bag';
  kit.scene.add(bag);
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
  const forceScale = 0.72 / (q.m * q.g);

  const standX = Math.min(end - 0.15, Math.max(3.7, end - 0.35));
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
    bounds: bounds(-0.5, end + 0.2, 1.4, 1.2),
    setTime(t) {
      const state = o.read();
      const x = state?.[IS.s] ?? 0;
      const speed = state?.[IS.v] ?? q.v0;
      const friction = state?.[IS.friction] ?? (q.v0 > 0 ? accelFor(q, q.v0).friction : 0);
      bag.position.set(x, 0, 0);
      const velocityLength = Math.min(0.9, Math.max(0, speed * 0.18));
      const frictionLength = friction * forceScale;
      velocityArrow.set(x, BAG_SIZE.height / 2, 0, velocityLength, 0, 0);
      frictionArrow.set(x, BAG_SIZE.height / 2, 0, frictionLength, 0, 0);
      moveLabel(
        velocityLabel,
        velocityArrow.group.visible,
        x,
        BAG_SIZE.height / 2,
        0,
        velocityLength,
        0,
        0,
      );
      moveLabel(
        frictionLabel,
        frictionArrow.group.visible,
        x,
        BAG_SIZE.height / 2,
        0,
        frictionLength,
        0,
        0,
      );
      addTimerReading(timer, t, stopAt, o.formatTime);
    },
    state: () => ({
      bagX: bag.position.x,
      bagBottomY: 0,
      bagSize: BAG_SIZE,
      courtEnd: BAG_COURT_LENGTH,
      target: p.L ?? 3,
      stopDistance: bagStopDistance(p),
      stopOutsidePicture: bagStopDistance(p) > BAG_COURT_LENGTH,
      timerStandX: standX,
      timer: timer.text(),
      objects: objectCount(),
      objectsAtBuild: beforeObjects,
    }),
  };
}

function addTimerReading(
  timer: { show: (value: string) => void; text: () => string },
  t: number,
  stopAt: number,
  format: (value: number) => string,
): void {
  const reading = t >= stopAt || stopAt - t <= Math.abs(stopAt) * 1e-9 ? format(stopAt) : '';
  if (timer.text() !== reading) timer.show(reading);
}

export function buildInclinePlaceScene(
  kit: SceneKit,
  mode: PlaceMode,
  options: PlaceOptions,
): Bio3DScene {
  return mode === 'dumpBed' ? buildDump(kit, options) : buildBag(kit, options);
}
