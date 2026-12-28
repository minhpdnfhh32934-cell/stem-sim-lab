import * as THREE from 'three';
import type { RoomDefinition } from '../../../world/definitions';
import { PLUS } from '../dress/zones/flat';
import { ZONE_COLORS } from '../zones';
import { dome, FIXED, type Law, type LawData, lawPiece, piece } from './lawPiece';

// A wall of needles that turn along the field of a pole + and an equal pole − (laws.ts `poleField`):
// compass needles round a gliding bar magnet (Magnetism), arrows of the electric field round two
// charges (the field booth). All of one length: they show which way the field points, never how
// strong it is. Places on the wall are (z, y) from the picture's middle.

type At = readonly [z: number, y: number];

/** A picture of needles on a west (inward 1) or east (−1) wall. */
interface NeedleWall {
  readonly isIn: Law['isIn'];
  readonly inward: 1 | -1;
  /** Its middle, from the room's north wall and floor, and its size (m). */
  readonly middle: At;
  readonly size: At;
  readonly cols: number;
  readonly rows: number;
  /** One needle, pointing along +z. */
  needle(at: Pen, data: LawData): THREE.BufferGeometry[];
  /** What the poles are drawn as (`MOVING`: it goes with the moving one), and what stands behind. */
  bodies(at: Pen): THREE.BufferGeometry[];
  /** Where the poles are while `move` is (0, 0), and whether the − one goes along. */
  readonly plus: At;
  readonly minus: At;
  readonly together: boolean;
  /** How far the moving pole is from there, `turns` round its path of `roundS` s. */
  path(turns: number, out: THREE.Vector2): THREE.Vector2;
  readonly roundS: number;
  /** How much the picture shines with its own colours (a dark room's). */
  readonly glow: number;
}

/** Speed eased in and out over this long (s): nothing starts or stops with a jerk. */
const EASE_S = 1.5;
const MOVING: LawData = [1, 0, 0];

/** Shapes on a wall: `z`, `y` from the picture's middle, `d` out from the wall. */
class Pen {
  constructor(
    private readonly x: number,
    private readonly inward: 1 | -1,
    readonly z: number,
    readonly y: number,
  ) {}

  /** The same, from the point (z, y) of this one. */
  from(z: number, y: number): Pen {
    return new Pen(this.x, this.inward, this.z + z, this.y + y);
  }

  slab([z, y]: At, [w, h]: At, d0: number, d1: number): THREE.BufferGeometry {
    return new THREE.BoxGeometry(d1 - d0, h, w).translate(
      this.x + (this.inward * (d0 + d1)) / 2,
      this.y + y,
      this.z + z,
    );
  }

  /** The half ball that faces the room, `d` proud of the wall. */
  dome([z, y]: At, r: number, d: number): THREE.BufferGeometry {
    return dome(r, d, 12, 12)
      .rotateY(this.inward > 0 ? 0 : Math.PI)
      .translate(this.x + this.inward * 0.012, this.y + y, this.z + z);
  }

  /** Triangles of corners [z, y, d], each turned to face the room. */
  faces(...corners: (readonly [number, number, number])[]): THREE.BufferGeometry {
    const points: number[] = [];
    for (let i = 0; i + 2 < corners.length; i += 3) {
      const [a = [0, 0, 0], b = a, c = a] = corners.slice(i, i + 3);
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      // Seen from the room, z runs to the right along an east wall, to the left along a west one.
      for (const [z, y, d] of area * this.inward < 0 ? [a, b, c] : [a, c, b]) {
        points.push(this.x + this.inward * d, this.y + y, this.z + z);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    return geometry;
  }

  /** Half a needle: from its middle, `w` across, to its point at z = `tip`; a ridge along it. */
  half(tip: number, w: number, d: number): THREE.BufferGeometry {
    const [ridge, point] = [[0, 0, d + 0.005] as const, [tip, 0, d] as const];
    return this.faces(ridge, point, [0, w / 2, d], ridge, point, [0, -w / 2, d]);
  }
}

/** The field in the shader, term for term as laws.ts `poleField`. */
const HEAD = /* glsl */ `
uniform vec2 uPolePlus;
uniform vec2 uPoleMinus;
uniform vec2 uPoleMove;
uniform float uNeedleGlow;
uniform float uTogether;
/**
 * How much of a needle is drawn: 1 clear of the magnet and the charges, smaller near them, and gone
 * (0) where it would stick half out from behind them or be too small to be read.
 */
float clearOf( vec2 p ) {
  vec2 a = p - uPolePlus;
  vec2 bar = uTogether * ( uPoleMinus - uPolePlus );
  float along = clamp( dot( a, bar ) / max( dot( bar, bar ), 0.001 ), 0.0, 1.0 );
  float size = smoothstep( 0.08, 0.15, min( length( a - along * bar ), distance( p, uPoleMinus ) ) );
  return size < 0.75 ? 0.0 : size;
}
vec2 poleField( vec2 p ) {
  vec2 a = p - uPolePlus;
  vec2 b = p - uPoleMinus;
  float da = max( length( a ), 0.001 );
  float db = max( length( b ), 0.001 );
  return normalize( a / ( da * da * da ) - b / ( db * db * db ) );
}`;

/** Kind 0: a needle built pointing along +z, turned about its own place; kind 1 goes with a pole. */
const MOVE = /* glsl */ `
glow = uNeedleGlow;
if ( aLaw.x > 0.5 ) {
  at.zy += uPoleMove;
  glow = max( glow, 0.35 ); // what moves is seen first
}
else if ( aLaw.x > - 0.5 ) {
  vec2 f = poleField( aLaw.yz );
  mat2 turn = mat2( f.x, f.y, - f.y, f.x );
  at.zy = aLaw.yz + clearOf( aLaw.yz ) * ( turn * ( at.zy - aLaw.yz ) );
  objectNormal.zy = turn * objectNormal.zy;
}`;

const smooth = THREE.MathUtils.smoothstep;

function law(wall: NeedleWall): Law {
  // Where the moving pole has got to, in turns of its path: it goes on from there at each show.
  let turns = 0;
  let pen = new Pen(0, 1, 0, 0);
  return {
    name: 'needles',
    isIn: wall.isIn,
    build(room: RoomDefinition) {
      const { min, max } = room.bounds;
      const x = wall.inward > 0 ? min[0] : max[0];
      pen = new Pen(x, wall.inward, min[2] + wall.middle[0], min[1] + wall.middle[1]);
      const pieces = wall.bodies(pen);
      const { cols, rows, size } = wall;
      for (let i = 0; i < cols * rows; i++) {
        const z = (((i % cols) + 0.5) / cols - 0.5) * size[0];
        const y = ((Math.floor(i / cols) + 0.5) / rows - 0.5) * size[1];
        pieces.push(...wall.needle(pen.from(z, y), [0, pen.z + z, pen.y + y]));
      }
      return pieces;
    },
    // The poles keep inside the picture; a needle at its edge may stand upright.
    reach: [0, 0.09, 0.09],
    uniforms: () => ({
      uPolePlus: { value: new THREE.Vector2() },
      uPoleMinus: { value: new THREE.Vector2() },
      uPoleMove: { value: new THREE.Vector2() },
      uNeedleGlow: { value: wall.glow },
      uTogether: { value: wall.together ? 1 : 0 },
    }),
    head: HEAD,
    move: MOVE,
    seconds: wall.roundS,
    pose(u, t, gain, dt) {
      const speed = t < 0 ? 0 : smooth(t, 0, EASE_S) * smooth(wall.roundS - t, 0, EASE_S);
      turns += (dt * gain * speed) / wall.roundS;
      const move = wall.path(turns, u.uPoleMove?.value as THREE.Vector2);
      const minus = u.uPoleMinus?.value as THREE.Vector2;
      const plus = u.uPolePlus?.value as THREE.Vector2;
      plus.set(pen.z + wall.plus[0], pen.y + wall.plus[1]).add(move);
      minus.set(pen.z + wall.minus[0], pen.y + wall.minus[1]);
      if (wall.together) minus.add(move);
    },
    stillAt: 0,
  };
}

/** The bar's half length, and its poles a little inside its ends, as a real one's (m). */
const BAR = 0.21;
const POLE = 0.18;
/** As the game's magnets are painted; a compass needle's other half is white. */
const [NORTH, SOUTH, WHITE] = ['#D94848', '#2F6FB3', '#EDF2F6'];

/** Magnetism, on the west wall: 132 compass needles, a bar magnet gliding on an ellipse. */
export const COMPASS: NeedleWall = {
  isIn: (room) => room.zone === 'magnetism',
  inward: 1,
  middle: [9.25, 2.84],
  size: [4.2, 1.16],
  cols: 22,
  rows: 6,
  needle: (at, data) => [
    piece(at.half(0.085, 0.05, 0.028), NORTH, data),
    piece(at.half(-0.085, 0.05, 0.028), WHITE, data),
  ],
  bodies: (at) => [
    piece(at.slab([0, 0], [4.4, 1.36], 0.004, 0.018), '#C9D2DA'),
    piece(at.slab([0, 0], [4.32, 1.28], 0.012, 0.022), '#45566A'),
    piece(at.slab([BAR / 2, 0], [BAR, 0.1], 0.04, 0.07), NORTH, MOVING),
    piece(at.slab([-BAR / 2, 0], [BAR, 0.1], 0.04, 0.07), SOUTH, MOVING),
  ],
  plus: [POLE, 0],
  minus: [-POLE, 0],
  together: true,
  path: (turns, out) =>
    out.set(1.4 * Math.cos(2 * Math.PI * turns), 0.27 * Math.sin(2 * Math.PI * turns)),
  roundS: 40,
  glow: 0,
};

/** From the wall (m): a charge's sign lies on its flat ball, in its middle from the side too. */
const SIGN = [0.036, 0.0432] as const;

/** The field booth, on the east wall: the + charge goes 1 m towards the − one and back. */
export const CHARGES: NeedleWall = {
  isIn: (room) => room.zone === 'electricity' && room.dark,
  inward: -1,
  middle: [2.25, 1.83],
  size: [3.7, 1.16],
  cols: 18,
  rows: 7,
  needle: (at, data) => {
    const color = ZONE_COLORS.electricity.line;
    return [
      piece(at.slab([-0.03, 0], [0.07, 0.009], 0.018, 0.024), color, data),
      piece(at.half(0.065, 0.044, 0.018), color, data),
    ];
  },
  bodies: (at) => [
    piece(at.dome([-1, 0.1], 0.08, 0.03), PLUS, MOVING),
    piece(at.slab([-1, 0.1], [0.064, 0.016], ...SIGN), '#ffffff', MOVING),
    piece(at.slab([-1, 0.1], [0.016, 0.064], ...SIGN), '#ffffff', MOVING),
    piece(at.dome([0.95, -0.1], 0.08, 0.03), '#3B82F6', FIXED),
    piece(at.slab([0.95, -0.1], [0.064, 0.016], ...SIGN), '#ffffff', FIXED),
  ],
  plus: [-1, 0.1],
  minus: [0.95, -0.1],
  together: false,
  path: (turns, out) => out.set((1 - Math.cos(2 * Math.PI * turns)) / 2, 0),
  roundS: 30,
  glow: 0.45,
};

export const compassWall = () => lawPiece(law(COMPASS));
export const chargeArrows = () => lawPiece(law(CHARGES));
