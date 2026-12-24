/**
 * The 3D scene of 'fluidFall' (#454; three.js on the 3D scene kit; 1 unit = 1 m): the sphere
 * dropped from a tower into the air of the field, or sinking (rising) in a glass column of liquid,
 * beside the same sphere in an evacuated glass tube. Both are where the lesson's engine puts them;
 * the engine's height is that of the sphere's lowest point above the bottom.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { glassMeshes, glassware, liquidSurface } from '@/biology/view3d/recipes';
import { vectorScale } from '../render/draw';
import { addMovingArrow, tagBeyond } from '../view3d/arrow';
import { enterPlace, type Place } from '../view3d/place';
import { addPlaceShadows } from '../view3d/placeShadows';
import { Parts } from '../view3d/props';
import { addTower, towerWidth } from '../view3d/tower';
import { FL } from './engine';
import { LIQUID_RHO, direction, volume, type FallInput } from './model';

export interface FluidLayout {
  /** Drawn radius of the spheres: a real one would be a dot beside the tower. */
  radius: number;
  /** Radius of the glass columns. */
  glass: number;
  /** Where the sphere in the fluid and the one in the vacuum fall (x). */
  ball: number;
  vacuum: number;
  isLiquid: boolean;
  /** The vacuum tube is there only for a sphere that sinks (as in 2D). */
  compared: boolean;
  /** Glass columns actually drawn, in scene order. */
  tubes: readonly ('liquid' | 'vacuum')[];
}

export function fluidLayout(q: FallInput): FluidLayout {
  const radius = Math.max(q.r, 0.04 * q.H);
  const glass = 1.6 * radius;
  const ball = 2 * glass;
  const isLiquid = q.fluid.rho >= LIQUID_RHO;
  const compared = direction(q) > 0;
  const tubes: ('liquid' | 'vacuum')[] = [
    ...(isLiquid ? ['liquid' as const] : []),
    ...(compared ? ['vacuum' as const] : []),
  ];
  return {
    radius,
    glass,
    ball,
    // Room for the two names side by side.
    vacuum: ball + 7 * glass,
    isLiquid,
    compared,
    tubes,
  };
}

/** A standing glass column, closed by a plate at the bottom and, when `sealed`, at the top. */
function column(
  kit: SceneKit,
  parts: Parts,
  x: number,
  r: number,
  h: number,
  sealed: boolean,
  name: string,
) {
  const tube = kit.shared('glass-column', () => new THREE.CylinderGeometry(1, 1, 1, 40, 1, true));
  const assembly = new THREE.Group();
  assembly.name = name;
  kit.scene.add(assembly);
  for (const m of glassMeshes(kit, glassware(kit, { refract: false }), tube, 4, kit.accents)) {
    assembly.add(m);
    m.scale.set(r, h, r);
    m.position.set(x, h / 2, 0);
  }
  const metal = kit.solid(kit.color('--place-steel'), { roughness: 0.35, metalness: 0.7 });
  const plate = Math.min(0.12 * r, 0.1);
  for (const y of sealed ? [plate / 2, h - plate / 2] : [plate / 2])
    parts.rod(metal, 1.12 * r, plate, [x, y, 0]);
  return plate;
}

export interface FluidScene extends Bio3DScene {
  state(): { y: number; yVacuum: number | null };
}

export function buildFluidScene(
  kit: SceneKit,
  o: {
    q: FallInput;
    place: Place | null;
    /** Height marks of the tower: every `band` metres, with their texts. */
    band: number;
    marks: { y: number; text: string }[];
    texts: { fluid: string; vacuum: string; weight: string };
    read: () => Float64Array | null;
  },
): FluidScene {
  const { q } = o;
  const { H } = q;
  const F = fluidLayout(q);
  const R = F.radius;
  const top = H + 2 * R;
  const w = towerWidth(H);
  if (o.place)
    enterPlace(kit, o.place, {
      ground: Math.max(60, 5 * H),
      shadow: {
        center: [F.ball, H / 2, 0],
        radius: 0.75 * Math.hypot(F.vacuum + w, top),
        // The vacuum tube and its pump keep theirs too.
        reach: Math.max(8, 2.5 * (F.vacuum + 3 * F.glass)),
      },
    });

  const tower = addTower(kit, H, o.band, { reach: F.ball, stop: F.isLiquid ? F.glass : R });
  tower.position.x += F.ball;
  for (const { y, text } of o.marks) kit.label(text, [-w - 0.05 * H, y, w / 2], 'scale');
  // Standing on its height: the mark just below stays in sight.

  const parts = new Parts(kit, kit.scene);
  if (F.tubes.includes('liquid')) {
    column(kit, parts, F.ball, F.glass, top + F.glass, false, 'fluid-liquid-tube');
    const water = kit.mesh(
      kit.cylinder(40, true),
      // Clearer than the kit's liquid: the sphere is inside it.
      kit.glass(kit.color('--bio3d-liquid'), { opacity: 0.4 }),
    );
    water.name = 'fluid-liquid';
    water.scale.set(0.97 * F.glass, top, 0.97 * F.glass);
    water.position.set(F.ball, top / 2, 0);
    const surface = kit.mesh(
      kit.shared('disc', () => new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2)),
      liquidSurface(kit),
    );
    surface.scale.setScalar(0.97 * F.glass);
    surface.position.set(F.ball, top, 0);
  }
  if (F.tubes.includes('vacuum')) {
    // The tube and the pump that empties it.
    const plate = column(kit, parts, F.vacuum, F.glass, top + 2 * R, true, 'fluid-vacuum-tube');
    const pump = kit.solid(kit.color('--place-paint'), { roughness: 0.45 });
    const dark = kit.solid(kit.color('--place-ink'), { roughness: 0.5 });
    const g = F.glass;
    parts.box(pump, [0.9 * g, 0.55 * g, 0.6 * g], [F.vacuum + 2.1 * g, 0.28 * g, 0]);
    parts.rod(dark, 0.2 * g, 0.5 * g, [F.vacuum + 2.1 * g, 0.65 * g, 0], [0, 0, Math.PI / 2]);
    parts.rod(
      dark,
      0.07 * g,
      0.8 * g,
      [F.vacuum + 1.4 * g, plate + 0.1 * g, 0],
      [0, 0, Math.PI / 2],
    );
    // The two names part to the sides: near each other one of them would move off.
    kit.label(o.texts.vacuum, [F.vacuum, top + 2 * R + 0.1 * H, 0], 'value').center.x = 0.25;
  }
  parts.done();
  // Clear of the ball at its start.
  const over = (F.isLiquid ? top + F.glass : top) + 0.1 * H;
  const fluidTag = kit.label(o.texts.fluid, [F.ball, over, 0], 'value');
  // The name of a liquid stands over its column; "air" goes with the ball that falls through it.
  if (F.isLiquid) fluidTag.center.x = F.compared ? 0.75 : 0.5;
  else fluidTag.center.set(1.1, 0.5);

  // The colours of the two curves in the graphs.
  const sphere = (token: string) => {
    const m = kit.mesh(kit.sphere(), kit.solid(kit.color(token), { roughness: 0.4 }));
    m.scale.setScalar(R);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const ball = sphere('--chart-2');
  ball.name = 'fluid-ball';
  const other = F.compared ? sphere('--chart-5') : null;
  if (other) other.name = 'fluid-vacuum-ball';
  // In a tube the plate it stands on hides the floor: only a ball in the open air has a shadow.
  const shadows =
    o.place && !F.isLiquid
      ? addPlaceShadows(kit, [
          { object: ball, groundY: 0, bottomOffset: R, radiusX: R, radiusZ: R, fadeHeight: H },
        ])
      : null;

  // Weight, upthrust and drag, in the 2D picture's colours and scale.
  const W = q.m * q.g;
  const FA = q.fluid.rho * volume(q) * q.g;
  const k = vectorScale(Math.max(W, FA), 1.18 * H, 0.16);
  const force = (color: string, name: string, text: string, aside: number) => {
    const a = addMovingArrow(kit, { radius: 0.004 * H, color, name, overlay: o.place !== null });
    const tag = kit.label(text, [0, 0, 0], 'strong');
    return (size: number) => {
      // Too short to see, it would only be a speck on the sphere (the caption says so).
      const length = Math.abs(size * k) > 0.02 * H ? size * k : 0;
      const x = F.ball + aside * R;
      a.set(x, ball.position.y, 0, 0, length, 0);
      tagBeyond(tag, x, ball.position.y, 0, 0, length);
      // The upthrust's name to the left, the drag's to the right: side by side they would overlap.
      if (aside) tag.center.x = aside < 0 ? 1 : 0;
      tag.visible = a.group.visible;
    };
  };
  const red = kit.color('--chart-3');
  const weight = force(red, 'fluid-weight', o.texts.weight, 0);
  // Beside the sphere, so that it stays in sight.
  const upthrust = force(red, 'fluid-upthrust', 'F_A', -1.3);
  const drag = force(kit.color('--chart-4'), 'fluid-drag', 'F_D', 1.3);

  const start = direction(q) < 0 ? 0 : H;
  const now: ReturnType<FluidScene['state']> = { y: start, yVacuum: other ? H : null };
  const place = () => {
    const st = o.read();
    now.y = st?.[FL.y] ?? start;
    ball.position.set(F.ball, now.y + R, 0);
    if (!F.isLiquid) fluidTag.position.set(F.ball - 1.5 * R, now.y + R, 0);
    if (other) {
      now.yVacuum = Math.max(st?.[FL.yVac] ?? H, 0);
      other.position.set(F.vacuum, now.yVacuum + R, 0);
    }
    shadows?.update();
    weight(-W);
    upthrust(FA);
    drag(st?.[FL.Fd] ?? 0);
  };
  place();

  const right = (F.compared ? F.vacuum + 2.6 * F.glass : F.ball + F.glass) + 0.02 * H;
  const points: Vec3[] = [];
  for (const x of [-1.15 * w - 0.12 * H, right])
    for (const y of [0, top + 0.2 * H]) for (const z of [-w / 2, w / 2]) points.push([x, y, z]);
  // At rest on the ground the weight is still read beside the drag: its arrow ends below.
  if (direction(q) > 0) points.push([F.ball, R - W * k - 0.06 * H, 0]);
  // At the top the upthrust of a rising sphere ends above the column.
  else points.push([F.ball, H + R + FA * k + 0.06 * H, 0]);
  return {
    kit,
    bounds: {
      center: [(right - w) / 2, top / 2, 0],
      radius: Math.hypot((right + w) / 2, top / 2),
      points,
    },
    setTime: place,
    tick: place,
    state: () => ({ ...now }),
  };
}
