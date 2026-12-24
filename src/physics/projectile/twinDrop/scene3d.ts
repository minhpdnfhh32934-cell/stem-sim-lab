import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { addLine } from '@/physics/view3d/arrow';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { addPlaceShadows } from '@/physics/view3d/placeShadows';
import { Parts, addTimer } from '@/physics/view3d/props';
import { addTower, towerWidth } from '@/physics/view3d/tower';
import { steelSphereDiameter } from '@/physics/projectile/steelSphere';
import { fmtQty } from '@/physics/common/tex';
import {
  TWIN_DROP_3D_PAD_WIDTH,
  TWIN_DROP_ENLARGEMENT,
  twinDropDrawRadius,
  twinDropSeparation,
} from './variants';

export interface TwinDrop3DScene extends Bio3DScene {
  state(): {
    y1: number;
    y2: number;
    released: boolean;
    magnification1: number;
    magnification2: number;
    reading1: number | null;
    reading2: number | null;
    barY1: number;
    barY2: number;
  };
}

/** Each steel shot hangs from a clamp on a bar fixed to the tower at its own height. */
/** How far a clamp slides aside when it lets go (m). */
const CLAMP_TRAVEL = 0.16;

export function buildTwinDropScene(
  kit: SceneKit,
  o: {
    place: Place | null;
    h1: number;
    h2: number;
    m1: number;
    m2: number;
    locale: 'vi' | 'en';
    eventTime1: number;
    eventTime2: number;
    read: () => Float64Array | null;
    /** The moment `read` shows, for every frame drawn; without it, the time given to `setTime`. */
    readTime?: () => number;
  },
): TwinDrop3DScene {
  const r1 = twinDropDrawRadius(o.m1, TWIN_DROP_ENLARGEMENT);
  const r2 = twinDropDrawRadius(o.m2, TWIN_DROP_ENLARGEMENT);
  const x1 = 0.15;
  const x2 = x1 + twinDropSeparation(r1, r2, TWIN_DROP_3D_PAD_WIDTH);
  const barY1 = o.h1 + 2 * r1 + 0.24;
  const barY2 = o.h2 + 2 * r2 + 0.24;
  const top = Math.max(barY1, barY2) + 0.35;
  const reach = 0.8;
  const stop = Math.max(r1, r2) * 1.2;
  const width = towerWidth(top);
  const towerCenterX = -reach - width / 2;
  const towerRight = towerCenterX + width / 2;
  const padHeight = 0.04;
  const timerX = towerCenterX - width / 2 - 0.72;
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
  // The release bars are painted dark: bare steel against the sky cannot be seen.
  const bar = kit.solid(kit.color('--place-ink'), { roughness: 0.55, metalness: 0.3 });
  // Each pad has the colour of its shot's curve in the graphs.
  const pad = (token: string) => kit.solid(kit.color(token), { roughness: 0.55 });
  const apparatus = new Parts(kit, kit.scene);
  apparatus.box(
    pad('--chart-2'),
    [TWIN_DROP_3D_PAD_WIDTH, padHeight, 0.9],
    [x1, -padHeight / 2, 0],
  );
  apparatus.box(
    pad('--chart-5'),
    [TWIN_DROP_3D_PAD_WIDTH, padHeight, 0.9],
    [x2, -padHeight / 2, 0],
  );
  // Each bar runs behind both paths and reaches forward to its clamp, so no shot falls through it.
  const barZ = -(Math.max(r1, r2) + 0.1);
  // A cross-beam over the tower's two right legs carries it: legs stand at every height.
  const beamBack = Math.max(width / 2, -barZ) + 0.045;
  for (const [x, barY, opening] of [
    [x1, barY1, -1],
    [x2, barY2, 1],
  ] as const) {
    apparatus.box(bar, [x - towerRight + 0.1, 0.09, 0.09], [(towerRight + x) / 2, barY, barZ]);
    apparatus.box(bar, [0.09, 0.09, 0.045 - barZ], [x, barY, (barZ + 0.045) / 2]);
    // The rail the clamp slides along when it opens.
    apparatus.box(
      bar,
      [0.09 + CLAMP_TRAVEL, 0.09, 0.09],
      [x + (opening * CLAMP_TRAVEL) / 2, barY, 0],
    );
    apparatus.box(
      bar,
      [0.09, 0.09, width / 2 + beamBack],
      [towerRight, barY, (width / 2 - beamBack) / 2],
    );
  }
  apparatus.done();

  const makeClamp = (x: number, barY: number, name: string, opening: -1 | 1) => {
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
    return { clamp, opening };
  };
  const clamp1 = makeClamp(x1, barY1, 'release-clamp-1', -1);
  const clamp2 = makeClamp(x2, barY2, 'release-clamp-2', 1);
  const connectorMaterial = kit.solid(kit.color('--place-ink'), {
    roughness: 0.58,
    metalness: 0.38,
  });
  const connector = (x: number, height: number, radius: number, name: string) => {
    const bottom = height + 2 * radius + 0.14;
    const length = 0.1;
    const line = kit.mesh(kit.cylinder(10), connectorMaterial);
    line.name = name;
    line.scale.set(0.008, length, 0.008);
    line.position.set(x, bottom + length / 2, 0);
    line.castShadow = true;
    return line;
  };
  const link1 = connector(x1, o.h1, r1, 'release-link-1');
  const link2 = connector(x2, o.h2, r2, 'release-link-2');

  const makeWeight = (name: string, radius: number) => {
    const group = new THREE.Group();
    group.name = name;
    const sphere = kit.mesh(
      kit.sphere(1),
      kit.solid(kit.color('--place-steel'), { roughness: 0.2, metalness: 0.9 }),
      group,
    );
    sphere.name = `${name}-sphere`;
    sphere.scale.setScalar(radius);
    sphere.castShadow = sphere.receiveShadow = true;
    const neck = kit.mesh(kit.cylinder(16), steel, group);
    neck.scale.set(0.05, 0.14, 0.05);
    neck.position.y = radius + 0.05;
    const eye = kit.mesh(kit.geometry(new THREE.TorusGeometry(0.09, 0.022, 8, 18)), steel, group);
    eye.position.y = radius + 0.15;
    kit.scene.add(group);
    return group;
  };
  const ball1 = makeWeight('steel-shot-1', r1);
  const ball2 = makeWeight('steel-shot-2', r2);
  // Which one is the heavier: its mass goes with each shot, on its outer side.
  const massTag = (mass: number, side: -1 | 1) => {
    const tag = kit.label(fmtQty(o.locale, mass, 'kg', 3), [0, 0, 0], 'value');
    tag.name = `twin-drop-mass-${side < 0 ? 1 : 2}`;
    tag.center.set(side < 0 ? 1.1 : -0.1, 0.5);
    return tag;
  };
  const mass1 = massTag(o.m1, -1);
  const mass2 = massTag(o.m2, 1);
  const shadows = o.place
    ? addPlaceShadows(kit, [
        { object: ball1, groundY: 0, bottomOffset: r1, radiusX: r1, radiusZ: r1, fadeHeight: o.h1 },
        { object: ball2, groundY: 0, bottomOffset: r2, radiusX: r2, radiusZ: r2, fadeHeight: o.h2 },
      ])
    : null;

  const timerStand = new Parts(kit, kit.scene);
  timerStand.box(steel, [0.58, 0.42, 0.42], [timerX, 0.21, 0]);
  timerStand.box(steel, [0.58, 0.42, 0.42], [timerX - 0.7, 0.21, 0]);
  timerStand.done();
  const timer1 = addTimer(kit, kit.scene, [timerX, 0.42, 0]);
  const timer2 = addTimer(kit, kit.scene, [timerX - 0.7, 0.42, 0]);
  const fixedReading1 = fmtQty(o.locale, o.eventTime1, 's', 2);
  const fixedReading2 = fmtQty(o.locale, o.eventTime2, 's', 2);
  let reading1: number | null = null;
  let reading2: number | null = null;
  let shown1 = '';
  let shown2 = '';

  const heightMark = (dimX: number, height: number, label: string, side: -1 | 1) => {
    addLine(
      kit,
      [
        [dimX, 0, 0.06],
        [dimX, height, 0.06],
      ],
      kit.color('--place-ruler'),
    );
    addLine(
      kit,
      [
        [dimX - 0.07, 0, 0.06],
        [dimX + 0.07, 0, 0.06],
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
    // On the outer side of its line: the line stays whole, and the shots' masses have the inner one.
    kit
      .label(label, [dimX + side * 0.12, height / 2, 0.06], 'value')
      .center.set(side > 0 ? 0 : 1, 0.5);
  };
  const dimSpread = Math.max(8, Math.max(o.h1, o.h2) * 0.6);
  const dimX1 = -dimSpread;
  const dimX2 = dimSpread;
  heightMark(dimX1, o.h1, `h₁ = ${fmtQty(o.locale, o.h1, 'm')}`, -1);
  heightMark(dimX2, o.h2, `h₂ = ${fmtQty(o.locale, o.h2, 'm')}`, 1);

  const points: Vec3[] = [
    [towerCenterX - width, -0.2, -width],
    [x2 + 5, top + 0.6, width],
    [timerX - 2, 0, -0.6],
    [x1 - 1, 0, 0.6],
    [dimX1 - 1.2, o.h1 / 2, 0.06],
    [dimX2 + 1.2, o.h2 / 2, 0.06],
  ];
  const place = (time: number) => {
    const state = o.read();
    const y1 = Math.max(0, state?.[0] ?? o.h1);
    const y2 = Math.max(0, state?.[2] ?? o.h2);
    ball1.position.set(x1, y1 + r1, 0);
    ball2.position.set(x2, y2 + r2, 0);
    mass1.position.set(x1 - r1, y1 + r1, 0);
    mass2.position.set(x2 + r2, y2 + r2, 0);
    shadows?.update();
    const released = time > 0;
    clamp1.clamp.position.x = x1 + (released ? clamp1.opening * CLAMP_TRAVEL : 0);
    clamp2.clamp.position.x = x2 + (released ? clamp2.opening * CLAMP_TRAVEL : 0);
    link1.visible = !released;
    link2.visible = !released;
    const reached1 =
      time > 0 &&
      o.eventTime1 > 0 &&
      ((state?.[4] ?? 0) > 0.5 || time >= o.eventTime1 - o.eventTime1 * 1e-9);
    const reached2 =
      time > 0 &&
      o.eventTime2 > 0 &&
      ((state?.[5] ?? 0) > 0.5 || time >= o.eventTime2 - o.eventTime2 * 1e-9);
    const next1 = reached1 ? o.eventTime1 : null;
    const next2 = reached2 ? o.eventTime2 : null;
    reading1 = next1;
    reading2 = next2;
    const text1 = next1 === null ? '' : fixedReading1;
    const text2 = next2 === null ? '' : fixedReading2;
    if (text1 !== shown1) {
      shown1 = text1;
      timer1.show(text1);
    }
    if (text2 !== shown2) {
      shown2 = text2;
      timer2.show(text2);
    }
  };
  place(o.readTime?.() ?? 0);

  const magnification1 = (2 * r1) / steelSphereDiameter(o.m1);
  const magnification2 = (2 * r2) / steelSphereDiameter(o.m2);
  return {
    kit,
    bounds: {
      center: [towerCenterX / 2, top / 2, 0],
      radius: top / 2 + width + 2.8,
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
      y1: ball1.position.y - r1,
      y2: ball2.position.y - r2,
      released: !link1.visible && !link2.visible,
      magnification1,
      magnification2,
      reading1,
      reading2,
      barY1,
      barY2,
    }),
  };
}
