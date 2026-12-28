import * as THREE from 'three';
import { wallFrames } from '../dress/frame';
import { GROUND, PLACE, track } from '../dress/zones/energy';
import { drawnOn, ribbon } from '../dress/zones/flat';
import { COASTER, coasterRun } from './laws';
import { dome, type Law, lawPiece, piece } from './lawPiece';

// Energy: the train of the roller coaster drawn on the east wall (dress/zones/energy.ts). Pushed off
// from the highest point it runs the whole rail in real time, at the speed its height leaves it
// (laws.ts COASTER); the rail shines on for a moment where it has passed. Over both hills it is so
// fast that its weight alone would not keep it on them (v²/r > g): small wheels under the rail hold
// it down, as a real coaster's do.

const LEAD_S = 0.9;
/** How long the rail shines on (s), and how long until the next train stands at the start (s). */
const TAIL_S = 0.55;
const NEXT_S = 1.6;
/** The run is worked out beforehand for every so often (s), and drawn between those. */
const FRAME_S = 1 / 60;
/** From the wall (m): the shining rail, over the drawing; the cars. */
const RAIL_D = 0.0175;
const CAR_D = [0.02, 0.055] as const;
const [HULL, DARK, SHINE] = ['#C8451B', '#25292e', '#FFB347'];
const HEADS = ['#2A3440', '#F2F5F7'] as const;

const CARS = COASTER.cars.length;
const RAIL = track();
const RUN = coasterRun(RAIL);
const smooth = THREE.MathUtils.smoothstep;

/** Every car's place along and up the drawing, its angle and its size (0: gone), frame by frame. */
const FRAMES = (() => {
  const count = Math.ceil(RUN.lasts / FRAME_S) + 1;
  const out = new Float32Array(count * CARS * 4);
  const turned = new Array<number>(CARS).fill(0);
  for (let f = 0; f < count; f++) {
    COASTER.cars.forEach((car, i) => {
      const s = RUN.way(f * FRAME_S) + car;
      const [x, y, angle] = RUN.at(s);
      // Round the loop the angle goes on growing, past half a turn.
      const last = turned[i] ?? 0;
      const on = last + Math.atan2(Math.sin(angle - last), Math.cos(angle - last));
      turned[i] = on;
      out.set([x, y, on, 1 - smooth(s, RUN.length - 0.35, RUN.length - 0.05)], (f * CARS + i) * 4);
    });
  }
  return out;
})();
/** Where the cars stand before the push. */
const REST = FRAMES.slice(0, CARS * 4);

/** One car, its wheels on the rail at (0, 0), `front` with a nose. */
function car(front: boolean): (readonly [THREE.BufferGeometry, string])[] {
  const [d0, d1] = CAR_D;
  const side = new THREE.Shape();
  side.moveTo(-0.115, 0.035);
  side.lineTo(front ? 0.135 : 0.115, 0.035);
  if (front) side.quadraticCurveTo(0.14, 0.085, 0.07, 0.115);
  else side.lineTo(0.115, 0.09);
  side.lineTo(-0.085, 0.09);
  side.lineTo(-0.095, 0.15);
  side.lineTo(-0.115, 0.15);
  const hull = new THREE.ExtrudeGeometry(side, {
    depth: d1 - d0,
    bevelEnabled: false,
    curveSegments: 6,
  }).translate(0, 0, d0);
  const wheel = (x: number, r = 0.024, y = 0.028) =>
    new THREE.CylinderGeometry(r, r, 0.012, 12).rotateX(Math.PI / 2).translate(x, y, d1);
  /** From the wheel on the rail down to the one under it. */
  const arm = (x: number) => new THREE.BoxGeometry(0.012, 0.062, 0.004).translate(x, 0, d1 + 0.008);
  const head = (x: number) =>
    dome(0.03, 0.026, 10, 8)
      .rotateY(-Math.PI / 2)
      .translate(x, 0.135, (d0 + d1) / 2);
  return [
    [hull, HULL],
    ...[-0.07, 0.07].flatMap((x) =>
      [wheel(x), wheel(x, 0.015, -0.029), arm(x)].map((made) => [made, DARK] as const),
    ),
    [head(-0.045), HEADS[0]],
    [head(0.03), HEADS[1]],
  ];
}

/** The world's (z, y) of the drawing's (0, 0), set as the piece is built. */
const origin = new THREE.Vector2();

const LAW: Law = {
  name: 'coaster-train',
  isIn: (room) => room.zone === 'energy',
  build(room) {
    const frame = wallFrames(room).find((f) => f.wall === 'east');
    if (!frame) return [];
    const [a0, a1] = PLACE.along;
    const up = PLACE.up - GROUND;
    origin.set(frame.span[0] + a0, frame.floor + up);
    const place = drawnOn(frame, [origin.x, frame.span[0] + a1], up, 0);
    // The rail once more, each point of it with the moment the train's middle passes it.
    const shine = piece(place(ribbon(RAIL, 0.036, '#ffffff').translate(0, 0, RAIL_D)), SHINE);
    const law = shine.getAttribute('aLaw');
    let way = 0;
    RAIL.forEach((p, i) => {
      const before = RAIL[i - 1] ?? p;
      way += Math.hypot(p[0] - before[0], p[1] - before[1]);
      const at = way < COASTER.start ? 0 : RUN.when(way);
      for (const side of [0, 1]) law.setXYZ(2 * i + side, 1, at, 0);
    });
    const cars = COASTER.cars.flatMap((_, i) => {
      const [x = 0, y = 0] = REST.subarray(i * 4, i * 4 + 2);
      return car(i === 0).map(([geometry, hex]) =>
        piece(place(geometry.translate(x, y, 0)), hex, [2, i, 0]),
      );
    });
    return [shine, ...cars];
  },
  reach: [0, 0.2, 0.05],
  uniforms: () => ({
    uCars: { value: new Float32Array(CARS * 4) }, // each one's (z, y), angle, size
    uCarRest: { value: new Float32Array(CARS * 2) },
    uTrain: { value: new THREE.Vector2(-10, 0) }, // the run's time, the shine's strength
  }),
  head: `uniform vec4 uCars[ ${CARS} ];\nuniform vec2 uCarRest[ ${CARS} ];\nuniform vec2 uTrain;`,
  // The rail waits behind the wall and comes out where it shines; the cars go along it.
  move: /* glsl */ `
if ( aLaw.x > 1.5 ) {
  int i = int( aLaw.y + 0.5 );
  vec4 car = uCars[ i ];
  mat2 turn = mat2( cos( car.z ), sin( car.z ), - sin( car.z ), cos( car.z ) );
  at.zy = car.xy + car.w * ( turn * ( at.zy - uCarRest[ i ] ) );
  objectNormal.zy = turn * objectNormal.zy;
} else if ( aLaw.x > 0.5 ) {
  float since = uTrain.x - aLaw.y;
  float lit = since < 0.0 ? 0.0 : uTrain.y * exp( - since / ${TAIL_S} );
  if ( lit < 0.03 ) at.x += 0.05;
  glow = 0.9 * lit;
}`,
  seconds: LEAD_S + RUN.lasts + NEXT_S,
  pose(u, t, gain) {
    const cars = u.uCars?.value as Float32Array | undefined;
    const rest = u.uCarRest?.value as Float32Array | undefined;
    if (!cars || !rest) return;
    const run = t < 0 ? -1 : t - LEAD_S;
    const from = Math.max(0, run) / FRAME_S;
    const share = 2 * gain - 1;
    // Brought to rest on its way, the train fades out there and in again at the start.
    const away = run > 0 && run < RUN.lasts && share > 0;
    const back = run >= RUN.lasts ? smooth(run - RUN.lasts, NEXT_S - 0.6, NEXT_S) : -share;
    const f = Math.min(Math.floor(from), FRAMES.length / (4 * CARS) - 2);
    for (let i = 0; i < 4 * CARS; i++) {
      const a = FRAMES[f * 4 * CARS + i] ?? 0;
      const b = FRAMES[(f + 1) * 4 * CARS + i] ?? 0;
      let value = away ? a + (b - a) * (from - f) : (REST[i] ?? 0);
      if (i % 4 === 0) value += origin.x;
      else if (i % 4 === 1) value += origin.y;
      else if (i % 4 === 3) value *= away ? share : run > 0 ? back : 1;
      cars[i] = value;
    }
    for (let i = 0; i < CARS; i++) {
      rest[2 * i] = origin.x + (REST[4 * i] ?? 0);
      rest[2 * i + 1] = origin.y + (REST[4 * i + 1] ?? 0);
    }
    (u.uTrain?.value as THREE.Vector2).set(run > 0 ? run : -10, run > 0 ? Math.max(0, share) : 0);
  },
  stillAt: -1, // about to go
};

export const coasterTrain = () => lawPiece(LAW);
