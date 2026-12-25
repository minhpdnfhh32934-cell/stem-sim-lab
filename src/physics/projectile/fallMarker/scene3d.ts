import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { addLine } from '@/physics/view3d/arrow';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { addPlaceShadows } from '@/physics/view3d/placeShadows';
import { addTimer, Parts } from '@/physics/view3d/props';
import { addTower, towerWidth } from '@/physics/view3d/tower';
import { steelSphereDiameter } from '@/physics/projectile/steelSphere';
import { PS } from '@/physics/projectile/engine';
import { fmtQty } from '@/physics/common/tex';
import { FALL_MARKER_HEIGHT } from './variants';

export interface FallMarker3DScene extends Bio3DScene {
  state(): {
    y: number;
    markerY: number;
    magnification: number;
    markerTime: number | null;
    bandHeight: number;
    flagRodLength: number;
    flagHeight: number;
    releaseBarY: number;
    released: boolean;
  };
}

/** A compact field view with a painted marker, a real release clamp, and one event timer. */
export function buildFallMarkerScene(
  kit: SceneKit,
  o: {
    place: Place | null;
    s: number;
    mass: number;
    eventTime: number;
    diameter: number;
    locale: 'vi' | 'en';
    read: () => Float64Array | null;
    /** The moment `read` shows, for every frame drawn; without it, the time given to `setTime`. */
    readTime?: () => number;
    distanceLabels: { height: string; upper: string | null; lower: string | null };
  },
): FallMarker3DScene {
  const H = FALL_MARKER_HEIGHT;
  const markerY = H - o.s;
  const radius = o.diameter / 2;
  const reach = 0.85;
  const barY = H + 2 * radius + 0.26;
  const top = barY + 0.32;
  // The width of the tower that is drawn, not of one as high as H.
  const width = towerWidth(top);
  const towerCenterX = -reach - width / 2;
  const towerRight = towerCenterX + width / 2;
  const shadow = { center: [0, H / 2, 0] as Vec3, radius: H + 2 };

  if (o.place) enterPlace(kit, o.place, { ground: 60, shadow });
  else {
    const floor = kit.mesh(
      kit.shared('fall-marker-floor', () => new THREE.BoxGeometry(1, 1, 1)),
      kit.solid(kit.color('--place-ground'), { roughness: 0.92 }),
    );
    floor.name = 'fall-marker-floor';
    floor.scale.set(10, 0.08, 4);
    floor.position.set(0, -0.04, 0);
    floor.receiveShadow = true;
  }
  addTower(kit, top, 2, { reach, stop: 0.52 });

  const marker = new Parts(kit, kit.scene);
  const yellow = kit.solid(kit.color('--place-paint-yellow'), { roughness: 0.52, metalness: 0.08 });
  const white = kit.solid(kit.color('--place-paint-white'), { roughness: 0.52, metalness: 0.02 });
  const steel = kit.solid(kit.color('--place-steel'), { roughness: 0.35, metalness: 0.7 });
  // Painted dark: a bare steel rod against the sky cannot be seen.
  const rod = kit.solid(kit.color('--place-ink'), { roughness: 0.55, metalness: 0.3 });
  const bandHeight = 0.12;
  const half = width / 2 + 0.025;
  const centerZ = width / 2 + 0.018;
  marker.box(
    yellow,
    [(width + 0.05) / 2, bandHeight, 0.055],
    [towerCenterX - (width + 0.05) / 4, markerY, centerZ],
  );
  marker.box(
    white,
    [(width + 0.05) / 2, bandHeight, 0.055],
    [towerCenterX + (width + 0.05) / 4, markerY, centerZ],
  );
  marker.box(
    white,
    [(width + 0.05) / 2, bandHeight, 0.055],
    [towerCenterX - (width + 0.05) / 4, markerY, -centerZ],
  );
  marker.box(
    yellow,
    [(width + 0.05) / 2, bandHeight, 0.055],
    [towerCenterX + (width + 0.05) / 4, markerY, -centerZ],
  );
  marker.box(yellow, [0.055, bandHeight, width + 0.05], [towerCenterX - half, markerY, 0]);
  marker.box(white, [0.055, bandHeight, width + 0.05], [towerCenterX + half, markerY, 0]);

  const flagX = towerRight + 0.5;
  // Behind the path of the largest shot: it falls in front of the flag, never through it.
  const flagZ = -(radius + 0.06);
  marker.done();

  const flag = new THREE.Group();
  flag.name = 'fall-marker-flag';
  const flagBox = kit.shared('fall-marker-flag-box', () => new THREE.BoxGeometry(1, 1, 1));
  const arm = kit.mesh(flagBox, rod, flag);
  arm.name = 'fall-marker-flag-arm';
  arm.scale.set(0.5, 0.04, 0.04);
  arm.position.set(towerRight + 0.25, markerY, flagZ);
  const tie = kit.mesh(flagBox, rod, flag);
  tie.name = 'fall-marker-flag-tie';
  tie.scale.set(0.04, 0.04, -flagZ);
  tie.position.set(towerRight, markerY, flagZ / 2);
  const pole = kit.mesh(flagBox, rod, flag);
  pole.name = 'fall-marker-flag-pole';
  pole.scale.set(0.04, 0.5, 0.04);
  pole.position.set(flagX, markerY, flagZ);
  const upperFlag = kit.mesh(flagBox, yellow, flag);
  upperFlag.name = 'fall-marker-flag-yellow';
  upperFlag.scale.set(0.16, 0.25, 0.018);
  upperFlag.position.set(flagX + 0.08, markerY + 0.125, flagZ + 0.02);
  const lowerFlag = kit.mesh(flagBox, white, flag);
  lowerFlag.name = 'fall-marker-flag-white';
  lowerFlag.scale.set(0.16, 0.25, 0.018);
  lowerFlag.position.set(flagX + 0.08, markerY - 0.125, flagZ + 0.02);
  flag.visible = markerY >= 0.25;
  kit.scene.add(flag);

  const dimension = (x: number, y0: number, y1: number, label: string, side: -1 | 1) => {
    addLine(
      kit,
      [
        [x, y0, 0.08],
        [x, y1, 0.08],
      ],
      kit.color('--place-ruler'),
    );
    for (const y of [y0, y1])
      addLine(
        kit,
        [
          [x - 0.07, y, 0.08],
          [x + 0.07, y, 0.08],
        ],
        kit.color('--place-ruler'),
      );
    kit.label(label, [x + side * 0.12, (y0 + y1) / 2, 0.08], 'value');
  };
  // Left of the timer's box: the line is seen down to the ground.
  dimension(towerCenterX - width / 2 - 1.05, 0, H, o.distanceLabels.height, -1);
  if (o.distanceLabels.upper) dimension(2, markerY, H, o.distanceLabels.upper, 1);
  if (o.distanceLabels.lower) dimension(2.3, 0, markerY, o.distanceLabels.lower, 1);

  const barParts = new Parts(kit, kit.scene);
  barParts.box(steel, [0.15 - towerRight, 0.09, 0.1], [(towerRight + 0.15) / 2, barY, 0]);
  // Across the tower's two right legs: legs stand at every height.
  barParts.box(steel, [0.09, 0.09, width], [towerRight, barY, 0]);
  barParts.done();
  const clamp = new THREE.Group();
  clamp.name = 'fall-marker-release-clamp';
  for (const side of [-1, 1]) {
    const jaw = kit.mesh(
      kit.shared('fall-marker-clamp-jaw', () => new THREE.BoxGeometry(1, 1, 1)),
      steel,
      clamp,
    );
    jaw.scale.set(0.055, 0.13, 0.075);
    jaw.position.set(side * 0.07, -0.1, 0);
    jaw.castShadow = true;
  }
  const bridge = kit.mesh(
    kit.shared('fall-marker-clamp-bridge', () => new THREE.BoxGeometry(1, 1, 1)),
    steel,
    clamp,
  );
  bridge.scale.set(0.18, 0.045, 0.08);
  bridge.position.y = -0.02;
  clamp.position.set(0, barY, 0);
  kit.scene.add(clamp);

  const connector = kit.mesh(kit.cylinder(10), steel);
  connector.name = 'fall-marker-release-link';
  const connectorTop = H + 2 * radius + 0.14;
  const connectorLength = Math.max(0.02, barY - connectorTop);
  connector.scale.set(0.008, connectorLength, 0.008);
  connector.position.set(0, connectorTop + connectorLength / 2, 0);
  connector.castShadow = true;

  const weight = new THREE.Group();
  weight.name = 'fall-marker-steel-weight';
  const metal = kit.solid(kit.color('--place-steel'), { roughness: 0.22, metalness: 0.88 });
  const sphere = kit.mesh(kit.sphere(1), metal, weight);
  sphere.name = 'fall-marker-sphere';
  sphere.scale.setScalar(radius);
  sphere.castShadow = sphere.receiveShadow = true;
  const neck = kit.mesh(kit.cylinder(16), metal, weight);
  neck.scale.set(0.045, 0.13, 0.045);
  neck.position.y = radius + 0.045;
  const eye = kit.mesh(kit.geometry(new THREE.TorusGeometry(0.09, 0.022, 8, 18)), metal, weight);
  eye.position.y = radius + 0.14;
  kit.scene.add(weight);
  const shadows = o.place
    ? addPlaceShadows(kit, [
        {
          object: weight,
          groundY: 0,
          bottomOffset: radius,
          radiusX: radius,
          radiusZ: radius,
          fadeHeight: H,
        },
      ])
    : null;

  const timerX = towerCenterX - width / 2 - 0.42;
  const timerStand = new Parts(kit, kit.scene);
  timerStand.box(steel, [0.56, 0.42, 0.42], [timerX, 0.21, 0]);
  timerStand.done();
  const timer = addTimer(kit, kit.scene, [timerX, 0.42, 0]);
  const fixedReading = fmtQty(o.locale, o.eventTime, 's', 2);
  let markerTime: number | null = null;
  let shown = '';

  const magnification = (2 * radius) / steelSphereDiameter(o.mass);
  const points: Vec3[] = [
    [towerCenterX - width, -0.2, -width],
    [towerCenterX + width, top + 0.35, width],
    [-2.4, 0, -1],
    [1.7, H + radius * 2 + 0.4, 1],
  ];
  const place = (time: number) => {
    const state = o.read();
    weight.position.set(0, Math.max(0, state?.[PS.y] ?? H) + radius, 0);
    shadows?.update();
    const released = time > 0;
    clamp.position.x = released ? 0.14 : 0;
    connector.visible = !released;
    const reached =
      time > 0 &&
      o.eventTime > 0 &&
      ((state?.[PS.landed] ?? 0) > 0.5 || time >= o.eventTime - o.eventTime * 1e-9);
    markerTime = reached ? o.eventTime : null;
    const next = markerTime === null ? '' : fixedReading;
    if (next !== shown) {
      shown = next;
      timer.show(next);
    }
  };
  place(o.readTime?.() ?? 0);

  return {
    kit,
    bounds: {
      center: [towerCenterX / 2, top / 2, 0],
      radius: top / 2 + width + 2.2,
      points,
      labelInsets: { left: 42, right: 42 },
    },
    setTime: (time) => {
      place(o.readTime?.() ?? time);
    },
    tick: () => {
      if (o.readTime) place(o.readTime());
    },
    state: () => ({
      y: weight.position.y - radius,
      markerY,
      magnification,
      markerTime,
      bandHeight,
      flagRodLength: 0.5,
      flagHeight: 0.5,
      releaseBarY: barY,
      released: clamp.position.x !== 0,
    }),
  };
}
