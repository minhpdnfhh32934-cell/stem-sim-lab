import * as THREE from 'three';
import { glassware, liquidSurface } from '@/biology/view3d/recipes';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { addLine, addMovingArrow, tagBeyond } from '@/physics/view3d/arrow';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { addPlaceShadows } from '@/physics/view3d/placeShadows';
import { Parts, addTimer } from '@/physics/view3d/props';
import { fmtQty } from '@/physics/common/tex';
import { plain, sym } from '@/physics/common/symbols';
import { FL } from '@/physics/fluid/engine';
import { travelTime, volume } from '@/physics/fluid/model';
import { ballForceScale, smallWeightNote } from './draw';
import { ballRiseInput } from './model';
import { BALL_RISE_RADIUS, BALL_RISE_START_CENTRE } from './variants';

export interface BallRiseScene extends Bio3DScene {
  state(): { y: number; released: boolean; surfaceReading: string; ballRadius: number };
}

export function buildBallRiseScene(
  kit: SceneKit,
  o: {
    p: { m?: number; H?: number; g?: number };
    place: Place | null;
    locale: 'vi' | 'en';
    read: () => Float64Array | null;
    /** The moment `read` shows, for every frame drawn; without it, the time given to `setTime`. */
    readTime?: () => number;
  },
): BallRiseScene {
  const q = ballRiseInput(o.p);
  const surface = q.H + 0.15;
  const rim = surface + 0.08;
  const W = q.m * q.g;
  const FA = q.fluid.rho * volume(q) * q.g;
  if (o.place)
    enterPlace(kit, o.place, {
      ground: Math.max(4, q.H + 2.2),
      shadow: {
        center: [-0.05, rim / 2, 0],
        radius: Math.hypot(0.9, rim / 2),
        reach: Math.max(5, q.H + 2),
      },
    });

  const parts = new Parts(kit, kit.scene);
  const steel = kit.solid(kit.color('--place-steel'), { roughness: 0.36, metalness: 0.72 });
  const wood = kit.solid(kit.color('--place-carton'), { roughness: 0.7, metalness: 0 });
  const pane = glassware(kit, { refract: false }).front;
  if (!pane) throw new Error('The non-refracting tank glass has no front shell material');
  const halfX = 0.3;
  const halfZ = 0.2;
  const wallH = rim - 0.05;
  const wallY = 0.05 + wallH / 2;
  const paneT = 0.006;
  // Four clear non-refracting panes; no pane crosses the ball's vertical path.
  parts.box(pane, [2 * halfX, wallH, paneT], [0, wallY, -halfZ]);
  parts.box(pane, [2 * halfX, wallH, paneT], [0, wallY, halfZ]);
  parts.box(pane, [paneT, wallH, 2 * halfZ], [-halfX, wallY, 0]);
  parts.box(pane, [paneT, wallH, 2 * halfZ], [halfX, wallY, 0]);
  const deck = kit.solid(kit.color('--place-steel'), { roughness: 0.4, metalness: 0.6 });
  parts.box(deck, [0.68, 0.04, 0.48], [0, 0.02, 0]);
  // Four corner posts and a rim above the water.
  for (const x of [-halfX - 0.025, halfX + 0.025])
    for (const z of [-halfZ - 0.025, halfZ + 0.025])
      parts.box(steel, [0.035, rim, 0.035], [x, rim / 2, z]);
  parts.box(steel, [0.68, 0.025, 0.035], [0, rim - 0.0125, -halfZ - 0.025]);
  parts.box(steel, [0.68, 0.025, 0.035], [0, rim - 0.0125, halfZ + 0.025]);
  parts.box(steel, [0.035, 0.025, 0.48], [-halfX - 0.025, rim - 0.0125, 0]);
  parts.box(steel, [0.035, 0.025, 0.48], [halfX + 0.025, rim - 0.0125, 0]);
  parts.done();

  // The water fills the tank up to H above the top of the held ball.
  const waterH = surface - 0.045;
  const water = kit.mesh(
    kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1)),
    kit.glass(kit.color('--place-water'), { opacity: 0.34 }),
  );
  water.name = 'ball-rise-water';
  water.scale.set(2 * halfX - 0.02, waterH, 2 * halfZ - 0.02);
  water.position.set(0, 0.045 + waterH / 2, 0);

  const surfaceMesh = kit.mesh(
    kit.geometry(new THREE.PlaneGeometry(2 * halfX - 0.02, 2 * halfZ - 0.02)),
    liquidSurface(kit),
  );
  surfaceMesh.name = 'ball-rise-water-surface';
  surfaceMesh.rotation.x = -Math.PI / 2;
  surfaceMesh.position.set(0, surface, 0);
  surfaceMesh.renderOrder = 2;

  // A small holder whose two arms open as the run starts.
  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = `ball-rise-holder-arm-${side < 0 ? 'left' : 'right'}`;
    pivot.position.set(side * 0.12, 0.05, 0);
    const arm = kit.mesh(kit.cylinder(12), steel, pivot);
    arm.scale.set(0.009, 0.11, 0.009);
    arm.position.y = 0.055;
    arm.castShadow = true;
    kit.scene.add(pivot);
    arms.push(pivot);
  }

  const ballGroup = new THREE.Group();
  ballGroup.name = 'ball-rise-ball';
  const ballMaterial = kit.solid(kit.color('--place-paint'), { roughness: 0.28 });
  const ball = kit.mesh(kit.sphere(), ballMaterial, ballGroup);
  ball.scale.setScalar(BALL_RISE_RADIUS);
  ball.castShadow = ball.receiveShadow = true;
  const seam = kit.mesh(
    kit.geometry(new THREE.TorusGeometry(BALL_RISE_RADIUS * 0.99, 0.0014, 5, 36)),
    kit.solid(kit.color('--place-ink'), { roughness: 0.55 }),
    ballGroup,
  );
  seam.rotation.x = Math.PI / 2;
  kit.scene.add(ballGroup);
  const shadows = o.place
    ? addPlaceShadows(kit, [
        {
          object: ballGroup,
          groundY: 0.04,
          bottomOffset: BALL_RISE_RADIUS,
          radiusX: BALL_RISE_RADIUS,
          radiusZ: BALL_RISE_RADIUS,
          fadeHeight: BALL_RISE_START_CENTRE + q.H - BALL_RISE_RADIUS - 0.04,
        },
      ])
    : null;

  // A ruler on the front right post, and the way H from the top of the held ball to the surface.
  const ruler = kit.mesh(
    kit.shared('ball-rise-ruler-box', () => new THREE.BoxGeometry(1, 1, 1)),
    kit.solid(kit.color('--place-ruler'), { roughness: 0.52 }),
  );
  ruler.name = 'ball-rise-ruler';
  const from = BALL_RISE_START_CENTRE + BALL_RISE_RADIUS;
  const [rulerX, rulerZ] = [halfX + 0.025, halfZ + 0.047];
  ruler.scale.set(0.035, q.H, 0.008);
  ruler.position.set(rulerX, from + q.H / 2, rulerZ);
  for (const y of [from, surface])
    addLine(
      kit,
      [
        [rulerX - 0.03, y, rulerZ + 0.006],
        [rulerX + 0.05, y, rulerZ + 0.006],
      ],
      kit.color('--place-ink'),
    );
  const height = kit.label(
    `H = ${fmtQty(o.locale, q.H, 'm')}`,
    [rulerX + 0.06 + 0.15 * Math.max(0, q.H - 1), from + q.H / 2, rulerZ],
    'value',
  );
  height.name = 'ball-rise-height';
  // Written beside the ruler, further out for a tall tank (drawn smaller): clear of F_D's name.
  height.center.x = 0;

  // Plywood timer box and a digital display that records only the surface event.
  const timerX = -0.72;
  const boxParts = new Parts(kit, kit.scene);
  boxParts.box(wood, [0.4, 0.28, 0.34], [timerX, 0.14, 0]);
  boxParts.done();
  const timer = addTimer(kit, kit.scene, [timerX, 0.28, 0]);
  const tSurface = travelTime(q);
  let reading = '';

  const scale = ballForceScale(q);
  const makeForce = (name: string, label: string, color: string, aside: number) => {
    const a = addMovingArrow(kit, { radius: 0.006, color, name, overlay: o.place !== null });
    const tag = kit.label(label, [0, 0, 0], 'strong');
    return (magnitude: number) => {
      const length = magnitude * scale;
      const x = aside * BALL_RISE_RADIUS;
      const dy =
        magnitude > 0 && (name === 'ball-rise-upthrust' || name === 'ball-rise-weight')
          ? name === 'ball-rise-upthrust'
            ? length
            : -length
          : name === 'ball-rise-drag'
            ? -length
            : 0;
      a.set(x, ballGroup.position.y, 0, 0, dy, 0);
      tagBeyond(tag, x, ballGroup.position.y, 0, 0, dy);
      if (aside < 0) tag.center.x = 1;
      if (aside > 0) tag.center.x = 0;
      tag.visible = a.group.visible;
    };
  };
  const note = smallWeightNote(q, o.locale);
  if (note) {
    const tag = kit.label(note, [height.position.x, from, rulerZ], 'strong');
    tag.name = 'ball-rise-weight-note';
    tag.center.x = 0;
  }
  const weight = note
    ? () => {}
    : makeForce('ball-rise-weight', plain(sym(o.locale).weight), kit.color('--chart-3'), -1.25);
  const upthrust = makeForce('ball-rise-upthrust', 'F_A', kit.color('--chart-3'), -1.25);
  const drag = makeForce('ball-rise-drag', 'F_D', kit.color('--chart-4'), 1.25);

  const now = {
    y: BALL_RISE_START_CENTRE,
    released: false,
    surfaceReading: '',
    ballRadius: BALL_RISE_RADIUS,
  };
  const update = (time: number) => {
    const s = o.read();
    const t = Math.max(0, time);
    now.released = t > 0;
    now.y = BALL_RISE_START_CENTRE + (s?.[FL.y] ?? 0);
    ballGroup.position.set(0, now.y, 0);
    shadows?.update();
    arms.forEach((arm, i) => {
      arm.rotation.z = (now.released === (i === 0) ? 1 : -1) * (Math.PI / 4);
    });
    weight(W);
    upthrust(FA);
    drag(Math.max(0, -(s?.[FL.Fd] ?? 0)));
    const nextReading = t >= tSurface - 1e-9 ? fmtQty(o.locale, tSurface, 's', 3) : '';
    if (nextReading !== reading) {
      reading = nextReading;
      timer.show(reading);
    }
    now.surfaceReading = reading;
  };
  update(o.readTime?.() ?? 0);

  // In view: the tank, the weight's arrow at the start and the upthrust's at the end.
  const low = Math.min(0, BALL_RISE_START_CENTRE - W * scale);
  const high = Math.max(rim + 0.12, surface - BALL_RISE_RADIUS + FA * scale);
  const points: Vec3[] = [];
  for (const x of [-0.95, 0.48])
    for (const y of [low, high]) for (const z of [-0.28, 0.28]) points.push([x, y, z]);
  return {
    kit,
    bounds: {
      center: [-0.22, (low + high) / 2, 0],
      radius: Math.hypot(0.72, (high - low) / 2, 0.28),
      points,
    },
    setTime: (time) => {
      update(o.readTime?.() ?? time);
    },
    tick: () => {
      if (o.readTime) update(o.readTime());
    },
    state: () => ({ ...now }),
  };
}
