/**
 * The 3D scene of "Định luật II Kepler" (three.js on the biology scene kit; 1 world unit = the
 * semi-major axis a): the orbit in a horizontal plane, the Sun at the focus, the N slices swept
 * in equal times (this turn's finished ones marked, the present one filling up to the planet, as
 * in 2D), and the planet with its velocity where the lesson's engine puts it (`sim.renderState`),
 * joined to the Sun, with the way it came shining behind it. `setTime` moves them, nothing is
 * built again. All of it hangs in the space of `space3d.ts`, dark in both themes.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { prefersReducedMotion } from '@/ui/three/availability';
import { LAYER } from '@/ui/three/layers';
import { addLine, addMovingArrow, type Vec3 } from '../view3d/arrow';
import { addMovingLine } from '../view3d/movingLine';
import {
  SLICE_STEPS,
  nameSide,
  slices,
  sliceAt,
  sliceShare,
  toWorld,
  velocityScale,
} from './kepler3d';
import { KE } from './engine';
import { A, perihelion, semiMinor, stateAt, type Orbit } from './model';
import { addPlanet, addSpace, addSun } from './space3d';

export interface KeplerScene extends Bio3DScene {
  /** `swept`: the area filled so far in the present slice (a²); `arrow`: v⃗ as drawn. */
  state(): { slice: number; at: Vec3; swept: number; arrow: Vec3 };
}

/** Turns of the planet about its axis in one period: an illustration. */
const SPINS = 9;
const TRAIL_STEPS = 360;

/**
 * The orbit as a curve whose parameter is the eccentric anomaly E / 2π: points in equal times would
 * be too far apart at perihelion, where a flat orbit bends most.
 */
class OrbitCurve extends THREE.Curve<THREE.Vector3> {
  constructor(private readonly o: Orbit) {
    super();
  }
  override getPoint(u: number, to = new THREE.Vector3()) {
    const E = 2 * Math.PI * u;
    return to.set(...toWorld(A * (Math.cos(E) - this.o.e), semiMinor(this.o) * Math.sin(E)));
  }
  override getPointAt(u: number, to?: THREE.Vector3) {
    return this.getPoint(u, to);
  }
  override getTangentAt(u: number, to?: THREE.Vector3) {
    return this.getTangent(u, to);
  }
}

/** The orbit's thin line, bright and thicker where the planet has just been since the start. */
function addOrbit(kit: SceneKit, o: Orbit) {
  // Turns made so far.
  const now = { value: 0 };
  const AGE = /* glsl */ `
    uniform float now;
    varying float vTurn;
    // Turns since the planet was here; never in the first turn ahead of it.
    float age() { return now < 1.0 && vTurn > now ? 1.0 : fract(now - vTurn); }`;
  const orbit = kit.mesh(
    kit.geometry(new THREE.TubeGeometry(new OrbitCurve(o), TRAIL_STEPS, 0.0035 * A, 6)),
    kit.own(
      new THREE.ShaderMaterial({
        name: 'simlab.kepler.orbit',
        uniforms: {
          now,
          e: { value: o.e },
          color: { value: new THREE.Color(kit.color('--place-paint-white')) },
        },
        vertexShader: /* glsl */ `
          uniform float e;
          ${AGE}
          void main() {
            // Kepler's equation: the share of the period at which the planet is here.
            vTurn = uv.x - e * sin(6.2831853 * uv.x) / 6.2831853;
            float wide = 1.0 + 1.3 * exp(-10.0 * age());
            vec3 p = position + (wide - 1.0) * 0.0035 * normal;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${AGE}
          uniform vec3 color;
          void main() {
            gl_FragColor = vec4(color, 0.3 + 0.7 * exp(-7.0 * age()));
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    ),
  );
  orbit.name = 'kepler-orbit';
  orbit.renderOrder = 3;
  orbit.userData.layer = LAYER.FX;
  return (t: number) => {
    now.value = t / o.T;
  };
}

export function buildKeplerScene(
  kit: SceneKit,
  o: {
    o: Orbit;
    texts: { sun: string; planet: string };
    read: () => Float64Array | null;
    /** The time of the state `read` gives; the page's own clock is up to 0.1 s behind it. */
    readTime?: () => number;
  },
): KeplerScene {
  const orb = o.o;
  addSpace(kit);
  // The slices: one thin sheet each (Sun + the arc), on the orbit's plane, lit from the Sun.
  const sheet = (token: string, opacity: number) =>
    kit.own(
      new THREE.MeshBasicMaterial({
        color: kit.color(token),
        opacity,
        transparent: true,
        vertexColors: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    );
  const swept = sheet('--place-paint-yellow', 0.62);
  const done = sheet('--chart-1', 0.5);
  const coming = sheet('--chart-1', 0.12);
  const shade = new Float32Array(3 * (SLICE_STEPS + 2)).fill(0.62).fill(1, 0, 3);
  const index: number[] = [];
  for (let i = 1; i <= SLICE_STEPS; i++) index.push(0, i, i + 1);
  const addFan = (pos: Float32Array, material: THREE.Material, name: string) => {
    const geo = kit.geometry(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    geo.setIndex(index);
    const fan = kit.mesh(geo, material);
    fan.name = name;
    return fan;
  };
  // The borders of the slices, out and back in one line.
  const rays: Vec3[] = [];
  const fans = slices(orb).map((pts, k) => {
    const pos = new Float32Array((pts.length + 1) * 3);
    pts.forEach((p, i) => {
      pos.set(toWorld(p.x, p.y), 3 * (i + 1));
    });
    const fan = addFan(pos, coming, `kepler-slice-${String(k)}`);
    const end = pts.at(-1) ?? { x: 0, y: 0 };
    rays.push([0, 0, 0], toWorld(end.x, end.y));
    return { fan, pos };
  });
  addLine(kit, rays, kit.color('--chart-1'));
  // The part of the present slice swept so far: its arc's points, the last one at the planet.
  const sweepPos = new Float32Array((SLICE_STEPS + 2) * 3);
  const sweep = addFan(sweepPos, swept, 'kepler-swept');
  sweep.position.y = 0.002;
  sweep.frustumCulled = false;
  const sweepAt = sweep.geometry.getAttribute('position');
  sweep.renderOrder = 1;
  const trail = addOrbit(kit, orb);

  // The Sun at the focus, the planet and the line joining them; at a large eccentricity both are
  // drawn smaller, so that they never touch at perihelion.
  const near = perihelion(orb);
  const sunR = Math.min(0.11 * A, 0.52 * near);
  const planetR = Math.min(0.09 * A, 0.38 * near);
  const sun = addSun(kit, sunR);
  // Below the Sun and to the left: the planet comes nearest on the right.
  kit.label(o.texts.sun, [-0.2 * sunR, 0, 1.4 * sunR]).center.set(0.95, -0.2);
  const { planet, toSun } = addPlanet(kit, planetR);
  // The spin first, then the tilt: the pole keeps pointing the same way.
  planet.rotation.order = 'ZYX';
  planet.rotation.z = -0.41;
  const planetTag = kit.label(o.texts.planet, [0, 0, 0]);
  const join = addMovingLine(kit, 2, kit.color('--place-paint-yellow'));
  const velocity = addMovingArrow(kit, {
    radius: 0.012 * A,
    // Lighter than in the other lessons: the blue of v on a dark sky.
    color: `#${new THREE.Color(kit.color('--chart-1')).lerp(new THREE.Color(kit.color('--place-paint-white')), 0.12).getHexString()}`,
    name: 'kepler-velocity',
    overlay: true,
  });
  // Over the corona, which would bleach it near perihelion.
  velocity.group.traverse((part) => {
    part.renderOrder = 5;
  });
  const vTag = kit.label('v', [0, 0, 0], 'strong');
  const perSpeed = velocityScale(orb);
  const start = stateAt(orb, 0);

  const now = { slice: -1, at: toWorld(perihelion(orb), 0), arrow: toWorld(0, 0), steps: 0 };
  /** Puts a name at a point of the orbit's plane, on the side the direction (dx, dy) shows. */
  const beside = (tag: typeof vTag, x: number, y: number, dx: number, dy: number) => {
    const l = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
    tag.position.set(x, 0, -y);
    tag.center.set(0.5 - (0.65 * dx) / l, 0.5 + (0.65 * dy) / l);
  };
  let lastT = 0;
  const place = (t: number) => {
    lastT = t;
    const s = o.read();
    const x = s?.[KE.x] ?? start.x;
    const y = s?.[KE.y] ?? start.y;
    now.at[0] = x;
    now.at[2] = -y;
    planet.position.set(x, 0, -y);
    toSun.set(-x, 0, y).normalize();
    const turn = prefersReducedMotion() ? 0 : (2 * Math.PI * t) / orb.T;
    planet.rotation.y = SPINS * turn;
    sun.rotation.y = turn;
    trail(t);
    join.set(1, ...now.at);
    join.commit();
    const k = sliceAt(orb, t);
    if (k !== now.slice) {
      fans.forEach(({ fan }, i) => {
        fan.material = i < k ? done : coming;
      });
      now.slice = k;
    }
    // Whole steps of the arc, then the planet itself.
    now.steps = Math.min(SLICE_STEPS - 1, Math.floor(sliceShare(orb, t, k) * SLICE_STEPS));
    sweepPos.set(fans[k]?.pos ?? sweepPos);
    sweepPos.set(now.at, 3 * (now.steps + 2));
    sweepAt.needsUpdate = true;
    sweep.geometry.setDrawRange(0, 3 * (now.steps + 1));
    // Up on the screen is away from the viewer.
    const vx = (s?.[KE.vx] ?? start.vx) * perSpeed;
    const vy = (s?.[KE.vy] ?? start.vy) * perSpeed;
    now.arrow[0] = vx;
    now.arrow[2] = -vy;
    // From the planet's edge on, or its globe would hide the short arrow near aphelion.
    const out = planetR / (Math.hypot(vx, vy) || 1);
    const fx = x + vx * out;
    const fy = y + vy * out;
    velocity.set(fx, 0, -fy, ...now.arrow);
    beside(vTag, fx + vx, fy + vy, vx, vy);
    const side = nameSide(orb, x, y, vx, vy);
    beside(planetTag, x + 1.25 * planetR * side.x, y + 1.25 * planetR * side.y, side.x, side.y);
  };
  place(o.readTime?.() ?? 0);

  // The ellipse spans x ∈ [−a(1+e), a(1−e)] (the Sun at the origin) and z ∈ [−b, b].
  const b = semiMinor(orb);
  const x0 = -A * (1 + orb.e);
  const x1 = A * (1 - orb.e);
  const points = Array.from({ length: 24 }, (_, i): Vec3 => {
    const E = (2 * Math.PI * i) / 24;
    return toWorld((x0 + x1) / 2 + 1.06 * A * Math.cos(E), 1.06 * b * Math.sin(E));
  });
  return {
    kit,
    bounds: {
      center: [(x0 + x1) / 2, 0, 0],
      radius: Math.hypot((x1 - x0) / 2, b) + 0.1,
      points,
      labelInsets: { top: 16, right: 74, bottom: 26, left: 60 },
    },
    setTime: (time) => {
      place(o.readTime?.() ?? time);
    },
    tick: () => {
      place(o.readTime?.() ?? lastT);
    },
    state: () => {
      // Twice the area of each drawn triangle Sun – point – point, read back from the picture.
      let twice = 0;
      const at = (i: number, k: number) => sweepPos[3 * i + k] ?? 0;
      for (let i = 1; i <= now.steps + 1; i++)
        twice += at(i, 2) * at(i + 1, 0) - at(i, 0) * at(i + 1, 2);
      return { slice: now.slice, at: [...now.at], swept: twice / 2, arrow: [...now.arrow] };
    },
  };
}
