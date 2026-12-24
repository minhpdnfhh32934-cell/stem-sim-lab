import * as THREE from 'three';
import type { Locale } from '@/app/i18n/types';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { surface } from '@/physics/view3d/dynamicsProps';
import { addMovingArrow } from '@/physics/view3d/arrow';
import { addLightGate } from '@/physics/view3d/lightGate';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { Parts, addBench, addTimer } from '@/physics/view3d/props';
import type { Params } from '@/physics/types';
import {
  BEAM,
  BODY,
  DISC,
  FLAG_HEIGHT,
  TIMERS,
  TIMER_NAMES,
  TIMER_X,
  discsOn,
  knobAt,
  momentumTexts,
  timerText,
} from './draw';
import {
  FLAG,
  GLIDER,
  TRACK,
  airEngineParams,
  airInput,
  airRun,
  airStateAt,
  gateState,
  gliders,
} from './model';

/** Heights (m): bench top, ridge of the rail, top plate of a glider, shelf of the timers. */
const BENCH = 0.75;
const RIDGE = 0.85;
const TOP = RIDGE + 0.012;
const SHELF = 0.95;
/** The velocity arrows, just over the flags and in front of the gates (m); one of 1 m/s (m). */
const ARROW = { y: TOP + FLAG_HEIGHT + 0.02, z: 0.05, perSpeed: 0.25 } as const;
const MIDDLE = (TRACK.start + TRACK.end) / 2;

export interface AirTrackBuild {
  place: Place | null;
  params: Params;
  locale: Locale;
  read: () => Float64Array | null;
}

/** A shape in the (z, y) plane drawn out along x from 0 to `length`. */
function alongTrack(outline: [number, number][], length: number, hole?: [number, number][]) {
  const points = (list: [number, number][]) => list.map(([z, y]) => new THREE.Vector2(-z, y));
  const shape = new THREE.Shape(points(outline));
  if (hole) shape.holes.push(new THREE.Path(points(hole)));
  return new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false }).rotateY(
    Math.PI / 2,
  );
}

export function buildAirTrackScene(kit: SceneKit, o: AirTrackBuild): Bio3DScene {
  const q = airInput(o.params);
  const run = airRun(q);
  if (o.place)
    enterPlace(kit, o.place, { ground: 12, shadow: { center: [MIDDLE, 0.9, 0], radius: 1.4 } });
  addBench(kit, o.place?.things.wood ?? null, { width: 2, depth: 0.6, height: BENCH, x: MIDDLE });

  const steel = surface(kit, 'steel');
  const ink = surface(kit, 'ink');
  const paint = surface(kit, 'paint');
  const still = new Parts(kit, kit.scene);

  // The hollow rail, the row of holes the air comes out of, its feet and the hose of the blower.
  const rail = kit.mesh(
    kit.geometry(
      alongTrack(
        [
          [-0.035, -0.05],
          [0.035, -0.05],
          [0, 0],
        ],
        TRACK.end - TRACK.start,
        [
          [-0.027, -0.046],
          [0.027, -0.046],
          [0, -0.0075],
        ],
      ),
    ),
    steel,
  );
  rail.name = 'air-rail';
  rail.position.set(TRACK.start, RIDGE, 0);
  rail.castShadow = rail.receiveShadow = true;
  const tilt = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    -Math.atan2(0.035, 0.05),
  );
  const HOLES = 54;
  const holes = kit.instanced(kit.geometry(new THREE.CircleGeometry(0.0018, 8)), ink, HOLES);
  const one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < HOLES; i++)
    holes.setMatrixAt(
      i,
      new THREE.Matrix4().compose(
        new THREE.Vector3(TRACK.start + 0.03 * (i + 1), RIDGE - 0.02, 0.0144),
        tilt,
        one,
      ),
    );
  for (const x of [TRACK.start + 0.12, MIDDLE, TRACK.end - 0.12])
    still.box(ink, [0.03, 0.05, 0.12], [x, BENCH + 0.025, 0]);
  still.box(paint, [0.18, 0.14, 0.16], [1.2, BENCH + 0.07, -0.18]);
  const hose = kit.mesh(
    kit.geometry(
      new THREE.TubeGeometry(
        new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(TRACK.end - 0.005, RIDGE - 0.033, 0),
          new THREE.Vector3(1.24, RIDGE - 0.02, 0.02),
          new THREE.Vector3(1.2, BENCH + 0.07, -0.1),
        ),
        16,
        0.013,
        10,
      ),
    ),
    ink,
  );
  hose.castShadow = true;

  // The launcher with its knob, and the stop that holds glider 2.
  still.box(ink, [0.125, 0.034, 0.05], [TRACK.start + 0.0675, RIDGE + 0.02, 0]);
  still.rod(paint, 0.011, 0.018, [knobAt(q.v1), RIDGE + 0.046, 0]);
  still.box(paint, [0.02, 0.06, 0.05], [TRACK.stop + GLIDER / 2 + 0.01, RIDGE + 0.03, 0]);

  const beamY = TOP + BEAM;
  const lampMaterial = kit.own(
    new THREE.MeshBasicMaterial({ color: kit.color('--stage-accent'), toneMapped: false }),
  );
  const gates = ([TRACK.gate1, TRACK.gate2] as const).map((x, k) => {
    const beam = addLightGate(kit, still, kit.scene, ink, [x, beamY, 0], true);
    const bar = beamY + 0.034;
    still.box(ink, [0.014, bar - BENCH, 0.014], [x, (bar + BENCH) / 2, -0.107]);
    still.box(ink, [0.07, 0.01, 0.07], [x, BENCH + 0.005, -0.107]);
    // Lit on the gate's bar while a flag cuts the beam.
    const lamp = kit.mesh(kit.sphere(), lampMaterial);
    lamp.name = `gate-lamp-${String(k + 1)}`;
    lamp.scale.setScalar(0.008);
    lamp.position.set(x, bar + 0.012, 0.03);
    const name = `${o.locale === 'vi' ? 'Cổng' : 'Gate'} ${String(k + 1)}`;
    kit.label(name, [x, BENCH, 0.17], 'muted').name = `gate-name-${String(k + 1)}`;
    return { beam, lamp };
  });

  still.box(steel, [1.5, 0.015, 0.19], [MIDDLE, SHELF, -0.2]);
  for (const x of [MIDDLE - 0.72, MIDDLE + 0.72])
    still.box(steel, [0.025, SHELF - BENCH, 0.15], [x, (SHELF + BENCH) / 2, -0.2]);
  still.done();
  const timers = TIMERS.map((id) => {
    const timer = addTimer(kit, kit.scene, [TIMER_X[id], SHELF + 0.0075, -0.2]);
    const name = kit.label(TIMER_NAMES[id][o.locale], [TIMER_X[id], SHELF + 0.13, -0.15], 'value');
    name.center.set(0.5, 1);
    name.name = `timer-name-${id}`;
    return { id, timer, done: timerText(o.locale, q, run, id, true) };
  });
  const total = momentumTexts(o.locale, q, run);
  const sum = (text: string, x: number, name: string) => {
    const tag = kit.label(text, [x, SHELF + 0.27, -0.15], 'value');
    tag.name = name;
    return tag;
  };
  const before = sum(total.before, TIMER_X.before, 'momentum-before');
  const after = sum(total.after, (TIMER_X.after1 + TIMER_X.after2) / 2, 'momentum-after');

  const saddle = kit.geometry(
    alongTrack(
      [
        [-0.027, -0.031],
        [-0.022, -0.031],
        [0, 0.001],
        [0.022, -0.031],
        [0.027, -0.031],
        [0.02, 0.012],
        [-0.02, 0.012],
      ],
      BODY,
    ),
  );
  const speedArrow = (k: 1 | 2) => {
    const arrow = addMovingArrow(kit, {
      radius: 0.004,
      color: kit.color('--chart-1'),
      name: `glider-v${String(k)}`,
      overlay: true,
    });
    const name = kit.label(k === 1 ? 'v₁' : 'v₂', [0, ARROW.y, ARROW.z], 'value');
    name.name = `glider-v${String(k)}-label`;
    // Glider 1's name stays on the left of its arrow and glider 2's on the right: they never meet.
    name.center.x = k === 1 ? 1 : 0;
    return (x: number, v: number) => {
      const along = v * ARROW.perSpeed;
      arrow.set(x, ARROW.y, ARROW.z, along, 0, 0);
      name.visible = v !== 0;
      name.position.x = k === 1 ? Math.min(x, x + along) - 0.02 : Math.max(x, x + along) + 0.02;
    };
  };
  const speed1 = speedArrow(1);
  const speed2 = speedArrow(2);
  const makeGlider = (k: 1 | 2, m: number, front: 1 | -1, token: string) => {
    const glider = new THREE.Group();
    glider.name = `glider-${String(k)}`;
    glider.position.y = RIDGE;
    kit.scene.add(glider);
    const colour = kit.solid(kit.color(token), { roughness: 0.42, metalness: 0.25 });
    const middle = (-front * (GLIDER - BODY)) / 2;
    const body = kit.mesh(saddle, colour, glider);
    body.position.x = middle - BODY / 2;
    body.castShadow = body.receiveShadow = true;
    const parts = new Parts(kit, glider);
    parts.box(steel, [FLAG, FLAG_HEIGHT, 0.002], [0, 0.012 + FLAG_HEIGHT / 2, 0]);
    for (let i = 0; i < discsOn(m); i++)
      parts.rod(surface(kit, 'brass'), DISC.radius, DISC.height * 0.94, [
        -front * DISC.back,
        0.012 + (i + 0.5) * DISC.height,
        0,
      ]);
    const tip = (front * BODY) / 2;
    if (q.e > 0.5) {
      const ring = kit.mesh(
        kit.shared('air-bumper', () => new THREE.TorusGeometry(0.0065, 0.001, 8, 20)),
        steel,
        glider,
      );
      ring.name = 'air-spring';
      ring.position.set(tip, -0.004, 0);
    } else parts.box(ink, [GLIDER - BODY, 0.024, 0.03], [tip, -0.004, 0]);
    parts.done();
    const name = kit.label(String(k), [0, RIDGE - 0.06, 0.05], 'value');
    name.name = `glider-name-${String(k)}`;
    return { glider, name };
  };
  const first = makeGlider(1, q.m1, 1, '--chart-2');
  const second = makeGlider(2, q.m2, -1, '--chart-5');

  const rest = airStateAt(airEngineParams(o.params), 0);
  const place = () => {
    const s = o.read() ?? rest;
    const { x1, x2, v1, v2 } = gliders(s);
    const now = gateState(s, run);
    first.glider.position.x = first.name.position.x = x1;
    second.glider.position.x = second.name.position.x = x2;
    speed1(x1, v1);
    speed2(x2, v2);
    gates.forEach(({ beam, lamp }, k) => {
      lamp.visible = k === 0 ? now.cut1 : now.cut2;
      beam.visible = !lamp.visible;
    });
    for (const { id, timer, done } of timers) timer.show(now[id] ? done : '–');
    before.visible = now.before;
    after.visible = now.after1 && now.after2;
  };
  place();

  const points: Vec3[] = [];
  for (const x of [TRACK.start - 0.03, TRACK.end + 0.03])
    for (const y of [0.7, 1.35]) for (const z of [-0.3, 0.3]) points.push([x, y, z]);
  return {
    kit,
    bounds: { center: [MIDDLE, 1, 0], radius: 1, points },
    setTime: place,
    tick: place,
    state: () => ({
      x1: first.glider.position.x,
      x2: second.glider.position.x,
      cut: gates.map(({ lamp }) => lamp.visible),
      timers: timers.map(({ timer }) => timer.text()),
      before: before.visible,
      after: after.visible,
    }),
  };
}
