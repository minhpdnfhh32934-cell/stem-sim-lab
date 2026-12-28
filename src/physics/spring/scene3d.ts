/**
 * The 3D scene of "Con lắc lò xo" on the workshop bench (three.js on the biology scene kit, drawn
 * metres): horizontal — a glider on an air track tied to the end bracket by a steel spring;
 * vertical — a hooked brass weight on a spring under a retort stand. A printed scale beside them
 * has its zero at the equilibrium. The body is where the lesson's engine puts it
 * (`sim.renderState`); `setTime` / `tick` stretch the wire and move the body without allocating.
 *
 * The moving parts live in the group `spring-rig`, whose origin is the model's (the equilibrium, on
 * the ground the 2D picture draws), so at 1 : 1 a local position is the model's own. Names stay in the
 * scene itself: the kit takes only its own children's text off the page.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import type { Locale } from '@/app/i18n/types';
import { addLine, addMovingArrow, tagBeyond, type Vec3 } from '../view3d/arrow';
import { surface } from '../view3d/dynamicsProps';
import { addPlate, addScale, addStand } from '../view3d/labParts';
import { enterPlace, type Place } from '../view3d/place';
import { Parts, addBench } from '../view3d/props';
import { SP, staticExtension, type SpringInput } from './engine';
import {
  WIRE_SIDES,
  spring3d,
  springIndex,
  wireRings,
  writeSpring,
  type SpringLayout,
} from './spring3d';

export interface SpringScene extends Bio3DScene {
  state(): { x: number; block: Vec3; coilEnd: Vec3 };
}

export interface SpringBuild {
  q: SpringInput;
  /** The widest swing of the run so far (`swingOf`), when it may be wider than the starting one. */
  swing?: number;
  place: Place | null;
  locale: Locale;
  texts: { v: string; F: string; P: string; O: string; eq: string; l0: string; m: string };
  read: () => Float64Array | null;
}

/** Height of the bench top (m). */
const BENCH = 0.75;

/** Bare steel, darker than the polished parts: it has to stand out from a bright room. */
function darkSteel(kit: SceneKit) {
  const grey = new THREE.Color(kit.color('--place-steel')).lerp(
    new THREE.Color(kit.color('--place-ink')),
    0.55,
  );
  return kit.solid(`#${grey.getHexString()}`, { roughness: 0.3, metalness: 0.75 });
}

/** The steel wire of the spring, its fixed end at the group's origin, stretching along +x. */
function addWire(kit: SceneKit, parent: THREE.Object3D, L: SpringLayout) {
  const count = wireRings(L.coil) * WIRE_SIDES * 3;
  const position = new THREE.BufferAttribute(new Float32Array(count), 3);
  const normal = new THREE.BufferAttribute(new Float32Array(count), 3);
  const g = kit.geometry(new THREE.BufferGeometry());
  g.setAttribute('position', position.setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', normal.setUsage(THREE.DynamicDrawUsage));
  g.setIndex(springIndex(L.coil));
  const mesh = kit.mesh(g, darkSteel(kit), parent);
  mesh.name = 'spring-coil';
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  let shown = NaN;
  return {
    mesh,
    stretch(length: number) {
      if (length === shown) return;
      shown = length;
      writeSpring(position.array as Float32Array, normal.array as Float32Array, L.coil, length);
      position.needsUpdate = normal.needsUpdate = true;
    },
  };
}

/** A small steel ring the spring's hook goes through, its plane across the hook's. */
function addEye(kit: SceneKit, parent: THREE.Object3D, L: SpringLayout, at: Vec3, up = false) {
  const { r, wire } = L.coil;
  const eye = kit.mesh(
    kit.shared('spring-eye', () => new THREE.TorusGeometry(0.42 * r, 1.3 * wire, 8, 20)),
    surface(kit, 'steel'),
    parent,
  );
  eye.position.set(...at);
  // The hook's loop lies in the x–y plane.
  if (up) eye.rotation.y = Math.PI / 2;
  else eye.rotation.x = Math.PI / 2;
  eye.castShadow = true;
  return eye;
}

/** A shape in the (z, y) plane drawn out along x, centred. */
function along(outline: readonly [number, number][], length: number, hole?: [number, number][]) {
  const points = (list: readonly [number, number][]) =>
    list.map(([z, y]) => new THREE.Vector2(-z, y));
  const shape = new THREE.Shape(points(outline));
  if (hole) shape.holes.push(new THREE.Path(points(hole)));
  return new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false })
    .translate(0, 0, -length / 2)
    .rotateY(Math.PI / 2);
}

/** A rider clipped on the printed scale. */
function rider(kit: SceneKit, parent: THREE.Object3D, size: Vec3, at: Vec3, token: string) {
  const m = kit.mesh(
    kit.shared('rider', () => new THREE.BoxGeometry(1, 1, 1)),
    kit.solid(kit.color(token), { roughness: 0.5 }),
    parent,
  );
  m.scale.set(...size);
  m.position.set(...at);
  m.castShadow = true;
  return m;
}

export function buildSpringScene(kit: SceneKit, o: SpringBuild): SpringScene {
  const L = spring3d(o.q, o.swing);
  return o.q.vertical ? hanging(kit, o, L) : onTrack(kit, o, L);
}

/** The glider on its air track. */
function onTrack(kit: SceneKit, o: SpringBuild, L: SpringLayout): SpringScene {
  const { q } = o;
  const { size, coil, ratio, A, far } = L;
  const s = 1 / ratio;
  // Section of the rail and the glider: real air-track sizes, a little smaller for a short glider.
  const g = Math.min(1.35, Math.max(0.55, size / 0.07));
  const wall = -L.anchor;
  const left = Math.min(wall - 0.035 * g, L.through ? -far * s - size / 2 - 0.04 : 0);
  const right = far * s + size / 2 + 0.1 * g;
  const length = right - left;
  const middle = (left + right) / 2;
  const ridge = BENCH + 0.1 * g;
  // The spring's axis, half a block over the model's ground, clears the rail.
  const axis = ridge + 0.014 * g + 1.25 * coil.r;
  if (o.place)
    enterPlace(kit, o.place, {
      ground: 12,
      shadow: { center: [middle, ridge, 0], radius: length / 2 + 0.25 },
    });
  addBench(kit, o.place?.things.wood ?? null, {
    width: Math.max(1.3, length + 0.5),
    depth: 0.62,
    height: BENCH,
    x: middle,
  });
  const rig = new THREE.Group();
  rig.name = 'spring-rig';
  const ground = axis - size / 2;
  rig.position.y = ground;
  kit.scene.add(rig);

  const steel = surface(kit, 'steel');
  const ink = surface(kit, 'ink');
  const still = new Parts(kit, kit.scene);
  const rail = kit.mesh(
    kit.geometry(
      along(
        [
          [-0.035 * g, -0.05 * g],
          [0.035 * g, -0.05 * g],
          [0, 0],
        ],
        length,
        [
          [-0.027 * g, -0.046 * g],
          [0.027 * g, -0.046 * g],
          [0, -0.0075 * g],
        ],
      ),
    ),
    steel,
  );
  rail.name = 'air-rail';
  rail.position.set(middle, ridge, 0);
  rail.castShadow = rail.receiveShadow = true;
  // The rows of holes the air comes out of.
  const tilt = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    -Math.atan2(0.035, 0.05),
  );
  const holes = Math.max(2, Math.min(90, Math.floor(length / (0.022 * g))));
  const dots = kit.instanced(kit.geometry(new THREE.CircleGeometry(0.0013 * g, 8)), ink, holes);
  const one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < holes; i++)
    dots.setMatrixAt(
      i,
      new THREE.Matrix4().compose(
        new THREE.Vector3(left + ((i + 0.5) * length) / holes, ridge - 0.012 * g, 0.0087 * g),
        tilt,
        one,
      ),
    );
  for (const x of [left + 0.12 * length, right - 0.12 * length]) {
    still.box(ink, [0.03 * g, 0.03 * g, 0.13 * g], [x, ridge - 0.062 * g, 0]);
    for (const z of [-0.05 * g, 0.05 * g])
      still.rod(steel, 0.006 * g, 0.03 * g, [x, BENCH + 0.02 * g, z]);
  }
  for (const x of [left, right])
    still.box(ink, [0.006 * g, 0.054 * g, 0.076 * g], [x, ridge - 0.025 * g, 0]);

  // The blower and its hose, behind the far end.
  const pump: Vec3 = [right + 0.06, BENCH + 0.05, -0.21];
  const shell = kit.mesh(
    kit.roundedBox(24),
    kit.solid(kit.color('--place-steel'), { roughness: 0.55, metalness: 0.2 }),
  );
  shell.name = 'air-blower';
  shell.scale.set(0.07, 0.045, 0.05);
  shell.position.set(...pump);
  shell.castShadow = shell.receiveShadow = true;
  const mouth: Vec3 = [pump[0] + 0.02, pump[1], pump[2] + 0.05];
  still.rod(ink, 0.017, 0.012, [mouth[0], mouth[1], mouth[2] + 0.002], [Math.PI / 2, 0, 0]);
  still.box(surface(kit, 'paint'), [0.014, 0.02, 0.004], [pump[0] - 0.045, pump[1], mouth[2]]);
  const hose = kit.mesh(
    kit.geometry(
      new THREE.TubeGeometry(
        new THREE.CubicBezierCurve3(
          new THREE.Vector3(right, ridge - 0.03 * g, 0),
          new THREE.Vector3(right + 0.1, ridge - 0.03 * g, 0),
          new THREE.Vector3(mouth[0], mouth[1], 0.02),
          new THREE.Vector3(...mouth),
        ),
        20,
        0.009 * g,
        10,
      ),
    ),
    ink,
  );
  hose.castShadow = true;

  // The end bracket the spring is tied to; a body that runs past it goes under an open arch.
  if (L.through) {
    for (const z of [-0.055 * g, 0.055 * g])
      still.rod(steel, 0.004 * g, axis + 0.05 * g - BENCH, [
        wall,
        (axis + 0.05 * g + BENCH) / 2,
        z,
      ]);
    still.rod(steel, 0.004 * g, 0.12 * g, [wall, axis + 0.05 * g, 0], [Math.PI / 2, 0, 0]);
    still.rod(steel, 0.0015 * g, 0.05 * g, [wall, axis + 0.025 * g, 0]);
  } else {
    // A cast plate on its foot, clamped to the rail by two screws.
    const thick = 0.01 * g;
    const base = ridge - 0.052 * g;
    const high = axis + 2.2 * coil.r - base;
    const plate = kit.mesh(
      kit.roundedBox(16),
      kit.solid(kit.color('--place-ink'), { roughness: 0.42, metalness: 0.35 }),
    );
    plate.name = 'end-bracket';
    plate.scale.set(thick / 2, high / 2, 0.032 * g);
    plate.position.set(wall - thick / 2, base + high / 2, 0);
    plate.castShadow = plate.receiveShadow = true;
    const across: Vec3 = [0, 0, Math.PI / 2];
    const brass = surface(kit, 'brass');
    still.rod(brass, 0.5 * coil.r, 0.006 * g, [wall - thick - 0.003 * g, axis, 0], across);
    still.box(ink, [0.03 * g, 0.012 * g, 0.088 * g], [wall - 0.012 * g, base, 0]);
    for (const z of [-0.036 * g, 0.036 * g])
      still.rod(brass, 0.0045 * g, 0.006 * g, [wall - 0.006 * g, base + 0.008 * g, z]);
  }
  still.done();
  addEye(kit, rig, L, [wall + 0.25 * coil.r, size / 2, 0]);
  const wire = addWire(kit, rig, L);
  wire.mesh.position.set(wall, size / 2, 0);

  // The printed scale in front of the rail, leaning back towards the reader.
  const face = 0.026 * g;
  const scale = new THREE.Group();
  scale.position.set(0, ridge - 0.075 * g, 0.07 * g);
  scale.rotation.x = -0.45;
  kit.scene.add(scale);
  addScale(kit, scale, {
    from: left,
    to: right,
    width: face,
    ratio,
    upright: false,
    locale: o.locale,
  });
  // Over the marks of the scale only: its numbers stay readable.
  const mark = (x: number, token: string) =>
    rider(kit, scale, [0.0022 * g, 0.6 * face, 0.007], [x, 0.28 * face, 0], token);
  mark(0, '--place-paint').name = 'mark-O';
  const under: Vec3 = [0, ridge - 0.105 * g, 0.085 * g];
  const name = (text: string, x: number) => {
    const tag = kit.label(text, [x, under[1], under[2]]);
    tag.center.y = 0;
    return tag;
  };
  name(o.texts.O, 0).name = 'name-O';
  if (A > 0)
    for (const side of [1, -1]) {
      mark(side * A * s, '--place-paint-yellow').name = side > 0 ? 'mark-A' : 'mark-minus-A';
      // Next to O the names would lie on each other.
      if (A * s > 0.03) name(side > 0 ? '+A' : '−A', side * A * s);
    }

  // The glider: a saddle over the rail, the carrier its spring hooks on, a needle over the scale.
  const body = new THREE.Group();
  body.name = 'spring-block';
  rig.add(body);
  const colour = kit.solid(kit.color('--chart-2'), { roughness: 0.4, metalness: 0.25 });
  const saddle = kit.mesh(
    kit.geometry(
      along(
        [
          [-0.03 * g, -0.034 * g],
          [-0.024 * g, -0.034 * g],
          [0, 0.0015 * g],
          [0.024 * g, -0.034 * g],
          [0.03 * g, -0.034 * g],
          [0.019 * g, 0.014 * g],
          [-0.019 * g, 0.014 * g],
        ],
        size,
      ),
    ),
    colour,
    body,
  );
  saddle.position.y = ridge - axis;
  const high = 2.5 * coil.r;
  const carrier = kit.mesh(kit.roundedBox(30), colour, body);
  carrier.scale.set(size / 2, high / 2, 0.018 * g);
  for (const m of [saddle, carrier]) m.castShadow = m.receiveShadow = true;
  addEye(kit, body, L, [-size / 2 - 0.25 * coil.r, 0, 0]);
  const plate = addPlate(kit, body, o.texts.m, 0.66 * size, Math.min(0.16 * size, 0.62 * high));
  plate.position.set(0, 0, 0.0182 * g);
  // One straight needle from the front of the saddle to the upper edge of the scale.
  const needle = new Parts(kit, body);
  const [y0, z0] = [ridge - axis - 0.028 * g, 0.027 * g];
  const [y1, z1] = [ridge - axis - 0.075 * g + 0.46 * face, 0.07 * g - 0.12 * face];
  needle.box(
    kit.solid(kit.color('--place-paint'), { roughness: 0.5 }),
    [0.0018 * g, Math.hypot(y1 - y0, z1 - z0), 0.0018 * g],
    [0, (y0 + y1) / 2, (z0 + z1) / 2],
    [Math.atan2(z0 - z1, y0 - y1), 0, 0],
  );
  needle.done();

  const thick = 0.0032 * g;
  const F = addMovingArrow(
    kit,
    { radius: thick, color: kit.color('--chart-3'), name: 'spring-F', overlay: true },
    rig,
  );
  const v = addMovingArrow(
    kit,
    { radius: thick, color: kit.color('--chart-1'), name: 'spring-v', overlay: true },
    rig,
  );
  const FTag = kit.label(o.texts.F, [0, 0, 0], 'strong');
  const vTag = kit.label(o.texts.v, [0, 0, 0], 'strong');
  const over = size / 2 + high / 2 + 0.02 * g;
  const now = { x: 0 };
  const place = () => {
    const state = o.read();
    const x = state?.[SP.x] ?? q.x0;
    now.x = x;
    const at = x * s;
    body.position.set(at, size / 2, 0);
    wire.stretch(at - size / 2 - wall);
    const vv = (state?.[SP.v] ?? 0) * L.kv;
    v.set(at, over + 0.026 * g, 0, vv, 0, 0);
    tagBeyond(vTag, at, ground + over + 0.026 * g, 0, vv, 0);
    vTag.visible = v.group.visible;
    const f = (state?.[SP.F] ?? 0) * L.kf;
    F.set(at, over, 0, f, 0, 0);
    tagBeyond(FTag, at, ground + over, 0, f, 0);
    FTag.visible = F.group.visible;
  };
  place();

  const points: Vec3[] = [];
  for (const x of [Math.min(left, wall - 0.02), right + 0.02])
    for (const y of [BENCH, axis + high / 2 + 0.06 * g])
      for (const z of [-0.05 * g, 0.1 * g]) points.push([x, y, z]);
  return {
    kit,
    bounds: {
      center: [middle, axis, 0],
      radius: length / 2 + 0.05,
      points,
      // Someone who leans towards a short track, and stands back from a long one.
      fitEye: Math.min(1.45, axis + 0.1 + 0.17 * length),
    },
    setTime: place,
    tick: place,
    state: () => ({
      x: now.x,
      block: [now.x, L.blockModel / 2, 0],
      coilEnd: [now.x - L.blockModel / 2, L.blockModel / 2, 0],
    }),
  };
}

/** The weight that hangs from a retort stand. */
function hanging(kit: SceneKit, o: SpringBuild, L: SpringLayout): SpringScene {
  const { q } = o;
  const { size, coil, ratio, A, far } = L;
  const s = 1 / ratio;
  const low = far * s + size * 1.15;
  const O = BENCH + 0.04 + low;
  const hook = O + L.anchor;
  const highest = Math.max(hook, O + far * s + size / 2);
  const side = Math.max(0.09, 1.05 * size);
  // A small stand for a small spring. Its rod is behind the scale: the left side is for the names.
  const k = Math.min(1, Math.max(0.55, (highest - BENCH) / 0.42));
  const wide = Math.max(0.026, 0.07 * (highest - BENCH));
  const rod = side + wide / 2;
  if (o.place)
    enterPlace(kit, o.place, {
      ground: 12,
      shadow: { center: [0, (BENCH + highest) / 2, 0], radius: (highest - BENCH) / 2 + 0.3 },
    });
  addBench(kit, o.place?.things.wood ?? null, { width: 1.3, depth: 0.62, height: BENCH });
  const rig = new THREE.Group();
  rig.name = 'spring-rig';
  rig.position.y = O;
  kit.scene.add(rig);

  const still = new Parts(kit, kit.scene);
  const steel = surface(kit, 'steel');
  const arm = hook + 0.016 * k;
  addStand(kit, still, {
    foot: [rod, BENCH, -0.06 * k],
    top: Math.max(highest, arm) + 0.05 * k,
    arm,
    to: [0, 0],
    size: k,
  });
  still.rod(steel, 0.0022 * k, 0.016 * k, [0, hook + 0.009 * k, 0]);

  // The printed scale stands on the base in front of the rod, its zero at the equilibrium.
  const scale = new THREE.Group();
  scale.position.set(rod, O, -0.012);
  kit.scene.add(scale);
  addScale(kit, scale, {
    from: BENCH + 0.022 * k - O,
    // It ends below the boss head, unless the weight goes higher.
    to: L.through ? highest - O + 0.03 : arm - 0.026 * k - O,
    width: wide,
    ratio,
    upright: true,
    locale: o.locale,
  });
  // Two clips hold it to the rod.
  for (const y of [BENCH + 0.06 * k, arm - 0.05 * k])
    still.box(surface(kit, 'ink'), [0.8 * wide, 0.012 * k, 0.05 * k], [rod, y, -0.04 * k]);
  still.done();
  const mark = (y: number, token: string) =>
    rider(kit, scale, [0.62 * wide, 0.0026, 0.009], [-0.34 * wide, y, 0], token);
  const aside = side + wide + 0.012;
  const name = (text: string, y: number) => {
    kit.label(text, [aside, O + y, 0]).center.x = 0;
  };
  mark(0, '--place-paint').name = 'mark-O';
  name(o.texts.eq, 0);
  const faint = kit.color('--place-label');
  const natural = staticExtension(q) * s;
  const line = (y: number, from: number, id: string) => {
    const l = addLine(
      kit,
      [
        [from, y, 0],
        [side, y, 0],
      ],
      faint,
      id,
    );
    rig.add(l);
  };
  line(0, -1.15 * size, 'spring-eq');
  line(natural, -1.15 * size, 'spring-l0');
  kit.label(o.texts.l0, [-1.2 * size, O + natural, 0]).center.x = 1;
  if (A > 0)
    for (const y of [A * s, -A * s]) {
      mark(y, '--place-paint-yellow').name = y > 0 ? 'mark-A' : 'mark-minus-A';
      // Nearer to the equilibrium the names would lie on its own.
      if (A * s > 0.02) name(y > 0 ? '+A' : '−A', y);
    }

  addEye(kit, rig, L, [0, L.anchor - 0.25 * coil.r, 0], true);
  const wire = addWire(kit, rig, L);
  wire.mesh.position.y = L.anchor;
  wire.mesh.rotation.z = -Math.PI / 2;

  // The weight: a turned brass cylinder with a groove at its middle, its neck and its hook.
  const body = new THREE.Group();
  body.name = 'spring-block';
  rig.add(body);
  const brass = surface(kit, 'brass');
  const r = 0.4 * size;
  const top = 0.34 * size;
  const turned = kit.mesh(
    kit.geometry(
      new THREE.LatheGeometry(
        (
          [
            [0, -0.5],
            [0.92, -0.5],
            [1, -0.47],
            [1, -0.015],
            [0.95, 0],
            [1, 0.015],
            [1, 0.31],
            [0.92, 0.34],
            [0.28, 0.34],
            [0.2, 0.36],
            [0.2, 0.42],
            [0, 0.42],
          ] as const
        ).map(([a, y]) => new THREE.Vector2(a * r, y * size)),
        40,
      ),
    ),
    kit.solid(kit.color('--place-brass'), { roughness: 0.3, metalness: 0.75 }),
    body,
  );
  turned.castShadow = turned.receiveShadow = true;
  addEye(kit, body, L, [0, size / 2 + 0.25 * coil.r, 0], true);
  const stem = new Parts(kit, body);
  stem.rod(brass, 0.05 * size, 0.1 * size, [0, 0.45 * size, 0]);
  // The needle that reads the scale is at the middle of the weight, where the model's x is.
  const red = kit.solid(kit.color('--place-paint'), { roughness: 0.5 });
  stem.box(red, [side - 0.7 * r, 0.0018, 0.0018], [(side + 0.7 * r) / 2, 0, 0.002]);
  stem.done();
  const plate = addPlate(kit, body, o.texts.m, 1.5 * r, 0.5 * r);
  plate.position.set(0, (top - 0.02 * size) / 2, r * 1.01);

  const thick = Math.min(0.006, 0.05 * size);
  const front = r + 0.004;
  const force = (id: string) =>
    addMovingArrow(
      kit,
      { radius: thick, color: kit.color('--chart-3'), name: id, overlay: true },
      rig,
    );
  const F = force('spring-F');
  const P = force('spring-P');
  const v = addMovingArrow(
    kit,
    { radius: thick, color: kit.color('--chart-1'), name: 'spring-v', overlay: true },
    rig,
  );
  const FTag = kit.label(o.texts.F, [0, 0, 0], 'strong');
  const PTag = kit.label(o.texts.P, [0, 0, 0], 'strong');
  const vTag = kit.label(o.texts.v, [0, 0, 0], 'strong');
  PTag.center.x = 0;
  // The two forces pull at the two sides of the weight, so that neither hides the other.
  const apart = 0.72 * r;
  const now = { x: 0 };
  const w = q.m * q.g * L.kf;
  const place = () => {
    const state = o.read();
    const x = state?.[SP.x] ?? q.x0;
    now.x = x;
    const at = x * s;
    body.position.set(0, at, 0);
    wire.stretch(L.anchor - (at + size / 2));
    P.set(apart, at, front, 0, -w, 0);
    // Beside the tip: below it, the name would lie on F's where the spring pushes down too.
    PTag.position.set(apart + 3 * thick, O + at - w, front);
    const f = (state?.[SP.F] ?? 0) * L.kf;
    F.set(-apart, at, front, 0, f, 0);
    tagBeyond(FTag, -apart, O + at, front, 0, f);
    FTag.visible = F.group.visible;
    const vv = (state?.[SP.v] ?? 0) * L.kv;
    v.set(-2.4 * r, at, 0, 0, vv, 0);
    tagBeyond(vTag, -2.4 * r, O + at, 0, 0, vv);
    vTag.visible = v.group.visible;
  };
  place();

  const points: Vec3[] = [];
  for (const x of [-1.2 * size - 0.12, aside + 0.05])
    for (const y of [BENCH - 0.01, highest + 0.05 * k]) points.push([x, y, 0]);
  points.push([0, BENCH, 0.1]);
  return {
    kit,
    bounds: {
      center: [0, (BENCH + highest) / 2, 0],
      radius: (highest - BENCH) / 2 + 0.1,
      points,
      fitEye: Math.min(1.5, (BENCH + highest) / 2 + 0.12),
    },
    setTime: place,
    tick: place,
    state: () => ({
      x: now.x,
      block: [0, now.x, 0],
      coilEnd: [0, now.x + L.blockModel / 2, 0],
    }),
  };
}
