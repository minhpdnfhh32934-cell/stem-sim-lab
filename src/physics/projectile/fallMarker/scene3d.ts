import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, type Vec3 } from '@/physics/view3d/arrow';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { Parts } from '@/physics/view3d/props';
import { addTower, towerWidth } from '@/physics/view3d/tower';
import { steelSphereDiameter } from '@/physics/projectile/steelSphere';
import { PS } from '@/physics/projectile/engine';
import { FALL_MARKER_DRAW_RADIUS, FALL_MARKER_HEIGHT } from './variants';

export interface FallMarker3DScene extends Bio3DScene {
  state(): { y: number; markerY: number; magnification: number };
}

/** One side-on field scene, built once; only the steel sphere moves when the engine frame changes. */
export function buildFallMarkerScene(
  kit: SceneKit,
  o: {
    place: Place | null;
    s: number;
    mass: number;
    read: () => Float64Array | null;
    distanceLabels: { height: string; upper: string | null; lower: string | null };
  },
): FallMarker3DScene {
  const H = FALL_MARKER_HEIGHT;
  const markerY = H - o.s;
  const radius = FALL_MARKER_DRAW_RADIUS;
  const reach = 1.1;
  const w = towerWidth(H);
  const towerCenterX = -reach - w / 2;
  const top = H + 2 * radius + 0.4;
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

  // A real painted tape strip wraps the tower and carries a short flag at the measured height.
  const marker = new Parts(kit, kit.scene);
  const paint = kit.solid(kit.color('--place-paint'), { roughness: 0.52, metalness: 0.08 });
  const bandH = 0.045;
  const centerZ = w / 2 + 0.018;
  marker.box(paint, [w + 0.05, bandH, 0.055], [towerCenterX, markerY, centerZ]);
  marker.box(paint, [w + 0.05, bandH, 0.055], [towerCenterX, markerY, -centerZ]);
  marker.box(paint, [0.055, bandH, w + 0.05], [towerCenterX - w / 2 - 0.018, markerY, 0]);
  marker.box(paint, [0.055, bandH, w + 0.05], [towerCenterX + w / 2 + 0.018, markerY, 0]);
  marker.box(paint, [0.025, 0.24, 0.025], [towerCenterX + w / 2 + 0.02, markerY + 0.13, centerZ]);
  marker.box(paint, [0.24, 0.13, 0.018], [towerCenterX + w / 2 + 0.14, markerY + 0.22, centerZ]);
  marker.done();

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
  dimension(towerCenterX - w / 2 - 0.9, 0, H, o.distanceLabels.height, -1);
  if (o.distanceLabels.upper)
    dimension(towerCenterX + w / 2 + 0.75, markerY, H, o.distanceLabels.upper, 1);
  if (o.distanceLabels.lower)
    dimension(towerCenterX + w / 2 + 2.25, 0, markerY, o.distanceLabels.lower, 1);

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
  neck.castShadow = true;
  const eye = kit.mesh(kit.geometry(new THREE.TorusGeometry(0.09, 0.022, 8, 18)), metal, weight);
  eye.position.y = radius + 0.14;
  eye.castShadow = true;
  kit.scene.add(weight);

  const actualDiameter = steelSphereDiameter(o.mass);
  const magnification = (2 * radius) / actualDiameter;
  const points: Vec3[] = [
    [towerCenterX - w, -0.2, -w],
    [towerCenterX + w, top + 0.35, w],
    [-1.2, 0, -1],
    [1.7, H + radius * 2 + 0.4, 1],
  ];
  const setTime = () => {
    const state = o.read();
    weight.position.set(0, Math.max(0, state?.[PS.y] ?? H) + radius, 0);
  };
  setTime();
  return {
    kit,
    bounds: { center: [towerCenterX / 2, top / 2, 0], radius: top / 2 + w + 2, points },
    setTime,
    state: () => ({ y: weight.position.y - radius, markerY, magnification }),
  };
}
