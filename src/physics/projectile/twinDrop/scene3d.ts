import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { addLine } from '@/physics/view3d/arrow';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { Parts, addTimer } from '@/physics/view3d/props';
import { addTower, towerWidth } from '@/physics/view3d/tower';
import { steelSphereDiameter } from '@/physics/projectile/steelSphere';
import { fmtQty } from '@/physics/common/tex';
import { twinDropDrawRadius } from './variants';

export interface TwinDrop3DScene extends Bio3DScene {
  state(): {
    yA: number;
    yB: number;
    released: boolean;
    magnificationA: number;
    magnificationB: number;
  };
}

/** Two steel spheres held by clamps on one bar; geometry is fixed and only transforms change. */
export function buildTwinDropScene(
  kit: SceneKit,
  o: {
    place: Place | null;
    hA: number;
    hB: number;
    mA: number;
    mB: number;
    locale: 'vi' | 'en';
    read: () => Float64Array | null;
  },
): TwinDrop3DScene {
  const high = Math.max(o.hA, o.hB);
  const radius = twinDropDrawRadius(high);
  const top = high + 2 * radius + 0.4;
  const reach = Math.max(0.8, radius * 1.4);
  const stop = radius * 1.2;
  const width = towerWidth(top);
  const towerCenterX = -reach - width / 2;
  const xA = 0.15;
  const xB = 1.65;
  const barY = top - 0.12;
  const padHeight = 0.04;
  const timerX = towerCenterX - width / 2 - 1.2;
  const shadow = { center: [towerCenterX / 2, top / 2, 0] as Vec3, radius: top + width + 3 };

  if (o.place) enterPlace(kit, o.place, { ground: 60, shadow });
  else {
    const floor = kit.mesh(
      kit.shared('twin-drop-floor', () => new THREE.BoxGeometry(1, 1, 1)),
      kit.solid(kit.color('--place-ground'), { roughness: 0.92 }),
    );
    floor.name = 'twin-drop-floor';
    floor.scale.set(Math.max(20, width * 2), 0.08, 8);
    floor.position.set(towerCenterX / 2, -0.04, 0);
    floor.receiveShadow = true;
  }
  addTower(kit, top, Math.max(2, top / 8), { reach, stop });

  const box = kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1));
  const steel = kit.solid(kit.color('--place-steel'), { roughness: 0.3, metalness: 0.72 });
  const paint = kit.solid(kit.color('--place-paint'), { roughness: 0.55, metalness: 0.08 });
  const apparatus = new Parts(kit, kit.scene);
  apparatus.box(steel, [xB + 0.45 + stop, 0.09, 0.09], [(xB + 0.45 - stop) / 2, barY, 0]);
  apparatus.box(steel, [0.1, Math.max(0.12, top - barY), 0.1], [-stop, (top + barY) / 2, 0]);
  // Thin painted pads sit on the ground directly under the two drop paths.
  apparatus.box(paint, [1.1, padHeight, 0.9], [xA, padHeight / 2, 0]);
  apparatus.box(paint, [1.1, padHeight, 0.9], [xB, padHeight / 2, 0]);
  apparatus.done();

  const makeClamp = (x: number, name: string) => {
    const clamp = new THREE.Group();
    clamp.name = name;
    for (const side of [-1, 1]) {
      const jaw = kit.mesh(box, steel, clamp);
      jaw.scale.set(0.055, 0.13, 0.075);
      jaw.position.set(side * 0.07, -0.1, 0);
      jaw.castShadow = true;
    }
    const bridge = kit.mesh(box, steel, clamp);
    bridge.scale.set(0.18, 0.045, 0.08);
    bridge.position.y = -0.02;
    bridge.castShadow = true;
    clamp.position.set(x, barY, 0);
    kit.scene.add(clamp);
    return clamp;
  };
  const clampA = makeClamp(xA, 'release-clamp-A');
  const clampB = makeClamp(xB, 'release-clamp-B');
  const cordMaterial = kit.solid(kit.color('--place-ink'), { roughness: 0.58, metalness: 0.38 });
  const cord = (x: number, releaseHeight: number, name: string) => {
    const bottom = releaseHeight + 2 * radius + 0.14;
    const length = Math.max(0.02, barY - bottom);
    const line = kit.mesh(kit.cylinder(10), cordMaterial);
    line.name = name;
    line.scale.set(0.008, length, 0.008);
    line.position.set(x, bottom + length / 2, 0);
    line.castShadow = true;
    return line;
  };
  const cordA = cord(xA, o.hA, 'release-cord-A');
  const cordB = cord(xB, o.hB, 'release-cord-B');

  const makeWeight = (name: string, ballColor: string) => {
    const group = new THREE.Group();
    group.name = name;
    const sphereMaterial = kit.solid(ballColor, { roughness: 0.2, metalness: 0.9 });
    const sphere = kit.mesh(kit.sphere(1), sphereMaterial, group);
    sphere.name = `${name}-sphere`;
    sphere.scale.setScalar(radius);
    sphere.castShadow = sphere.receiveShadow = true;
    const neck = kit.mesh(kit.cylinder(16), steel, group);
    neck.scale.set(0.05, 0.14, 0.05);
    neck.position.y = radius + 0.05;
    neck.castShadow = true;
    const eye = kit.mesh(kit.geometry(new THREE.TorusGeometry(0.09, 0.022, 8, 18)), steel, group);
    eye.position.y = radius + 0.15;
    eye.castShadow = true;
    kit.scene.add(group);
    return group;
  };
  const ballA = makeWeight('steel-weight-A', kit.color('--place-steel'));
  const ballB = makeWeight('steel-weight-B', kit.color('--place-digits'));

  const boxTop = 0.42;
  const timerStand = new Parts(kit, kit.scene);
  timerStand.box(steel, [0.72, boxTop, 0.52], [timerX, boxTop / 2, 0]);
  timerStand.done();
  const timer = addTimer(kit, kit.scene, [timerX, boxTop, 0]);
  let timerTick = -1;
  const showClock = (time: number) => {
    const tenth = Math.floor(Math.max(0, time) * 10 + 1e-9);
    if (tenth === timerTick) return;
    timerTick = tenth;
    timer.show(fmtQty(o.locale, tenth / 10, 's', 1));
  };

  const heightMark = (x: number, height: number, label: string, side: -1 | 1) => {
    const dimX = x + side * 0.72;
    addLine(
      kit,
      [
        [dimX, padHeight, 0.06],
        [dimX, height, 0.06],
      ],
      kit.color('--place-ruler'),
    );
    addLine(
      kit,
      [
        [dimX - 0.07, padHeight, 0.06],
        [dimX + 0.07, padHeight, 0.06],
      ],
      kit.color('--place-ruler'),
    );
    addLine(
      kit,
      [
        [dimX - 0.07, height, 0.06],
        [dimX + 0.07, height, 0.06],
      ],
      kit.color('--place-ruler'),
    );
    kit.label(label, [dimX + side * 0.12, (height + padHeight) / 2, 0.06], 'value');
  };
  heightMark(xA, o.hA, `h_A = ${fmtQty(o.locale, o.hA, 'm', 1)}`, -1);
  heightMark(xB, o.hB, `h_B = ${fmtQty(o.locale, o.hB, 'm', 1)}`, 1);

  const points: Vec3[] = [
    [towerCenterX - width, -0.2, -width],
    [xB + 3.4, top + 0.8, width],
    [timerX - 0.5, 0, -0.6],
    [xA - 1, 0, 0.6],
  ];
  const state = o.read;
  const setTime = (time: number) => {
    const s = state();
    const released = time > 0;
    const yA = Math.max(padHeight, s?.[0] ?? o.hA);
    const yB = Math.max(padHeight, s?.[2] ?? o.hB);
    ballA.position.set(xA, yA + radius, 0);
    ballB.position.set(xB, yB + radius, 0);
    clampA.position.x = xA + (released ? -0.16 : 0);
    clampB.position.x = xB + (released ? 0.16 : 0);
    cordA.visible = !released;
    cordB.visible = !released;
    showClock(time);
  };
  setTime(0);

  const magnificationA = (2 * radius) / steelSphereDiameter(o.mA);
  const magnificationB = (2 * radius) / steelSphereDiameter(o.mB);
  return {
    kit,
    bounds: {
      center: [towerCenterX / 2, top / 2, 0],
      radius: top / 2 + width + 4,
      points,
      labelInsets: { left: 42, right: 42 },
    },
    setTime,
    state: () => ({
      yA: ballA.position.y - radius,
      yB: ballB.position.y - radius,
      released: !cordA.visible && !cordB.visible,
      magnificationA,
      magnificationB,
    }),
  };
}
