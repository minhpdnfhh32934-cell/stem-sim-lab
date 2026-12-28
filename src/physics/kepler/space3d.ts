/**
 * The space around the Kepler lesson (three.js): a backdrop of its own (dark in both themes), the
 * stars, the glowing Sun and the planet it lights. Everything is drawn by code from a fixed seed
 * and is an illustration: no star, land or cloud here is a real one.
 */
import * as THREE from 'three';
import type { SceneKit } from '@/biology/view3d/kit';

import { LAYER } from '@/ui/three/layers';
import { seeded } from '../nuclear/decayModel';

const NOISE = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float sum = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += a * noise(p);
    p = 2.03 * p + 11.7;
    a *= 0.5;
  }
  return sum;
}
`;
const OUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const rgb = (kit: SceneKit, token: string) => ({ value: new THREE.Color(kit.color(token)) });

/** Pole of the band of faint stars: it crosses the opening view behind the orbit, aslant. */
const POLE = new THREE.Vector3(-0.477, 0.917, -0.246).normalize();
const STARS = 3200;

/** The dark sky with its band of haze and the stars, all infinitely far away. */
export function addSpace(kit: SceneKit): void {
  kit.scene.userData.customBackdrop = true;
  const world = { value: new THREE.Matrix4() };
  const inverse = { value: new THREE.Matrix4() };
  const sky = kit.mesh(
    kit.geometry(new THREE.PlaneGeometry(2, 2)),
    kit.own(
      new THREE.ShaderMaterial({
        name: 'simlab.kepler.space',
        uniforms: {
          world,
          inverse,
          pole: { value: POLE },
          dark: rgb(kit, '--place-space'),
          haze: rgb(kit, '--place-space-haze'),
          warm: rgb(kit, '--place-coil'),
        },
        vertexShader: /* glsl */ `
          uniform mat4 world;
          uniform mat4 inverse;
          varying vec3 vDir;
          void main() {
            vec4 p = inverse * vec4(position.xy, 1.0, 1.0);
            vDir = mat3(world) * (p.xyz / p.w);
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 pole;
          uniform vec3 dark;
          uniform vec3 haze;
          uniform vec3 warm;
          varying vec3 vDir;
          ${NOISE}
          void main() {
            vec3 d = normalize(vDir);
            float cloud = fbm(5.0 * d + 3.0);
            float off = dot(d, pole) + 0.16 * (cloud - 0.5);
            float band = exp(-off * off / 0.03);
            float dust = smoothstep(0.35, 0.7, fbm(7.0 * d)) * exp(-off * off / 0.004);
            vec3 c = dark + haze * band * (0.12 + 1.1 * cloud * cloud) * (1.0 - 0.55 * dust);
            c += 0.035 * warm * band * smoothstep(0.45, 0.8, fbm(5.0 * d + 20.0));
            // One step of noise: no bands in the dark gradient.
            c += (hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 700.0;
            gl_FragColor = vec4(max(c, 0.0), 1.0);
            #include <colorspace_fragment>
          }`,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    ),
  );
  sky.name = 'kepler-space';
  sky.onBeforeRender = (_renderer, _scene, camera) => {
    world.value.copy(camera.matrixWorld);
    inverse.value.copy(camera.projectionMatrixInverse);
  };

  const random = seeded(1609);
  const at = new Float32Array(3 * STARS);
  const tint = new Float32Array(3 * STARS);
  const size = new Float32Array(STARS);
  const white = new THREE.Color(kit.color('--place-paint-white'));
  const hues = ['--place-coil', '--chart-1'].map((t) => new THREE.Color(kit.color(t)));
  const d = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < STARS; i++) {
    const h = 2 * random() - 1;
    const a = 2 * Math.PI * random();
    const w = Math.sqrt(1 - h * h);
    d.set(w * Math.cos(a), h, w * Math.sin(a));
    // Half of them crowd towards the band.
    if (i % 2) d.addScaledVector(POLE, -(1 - 0.35 * random()) * d.dot(POLE)).normalize();
    d.toArray(at, 3 * i);
    // Few bright ones, many faint ones.
    const bright = random() ** 7;
    size[i] = 1.9 + 4.6 * bright;
    c.copy(white)
      .lerp(hues[random() < 0.45 ? 0 : 1] ?? white, 0.3 * random())
      .multiplyScalar(0.35 + 0.45 * random() + 0.9 * bright);
    c.toArray(tint, 3 * i);
  }
  const g = kit.geometry(new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const ratio = { value: 1 };
  const stars = new THREE.Points(
    g,
    kit.own(
      new THREE.ShaderMaterial({
        name: 'simlab.kepler.stars',
        uniforms: { ratio },
        vertexShader: /* glsl */ `
          uniform float ratio;
          attribute vec3 tint;
          attribute float size;
          varying vec3 vTint;
          void main() {
            vTint = tint;
            vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
            gl_Position = vec4(p.xy, 0.0, p.w);
            gl_PointSize = size * ratio;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vTint;
          void main() {
            float r = 2.0 * length(gl_PointCoord - 0.5);
            gl_FragColor = vec4(vTint * exp(-3.0 * r * r) * (1.0 - smoothstep(0.8, 1.0, r)), 1.0);
            #include <colorspace_fragment>
          }`,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    ),
  );
  stars.name = 'kepler-stars';
  stars.onBeforeRender = (renderer) => {
    ratio.value = renderer.getPixelRatio();
  };
  kit.scene.add(stars);
  [sky, stars].forEach((o, i) => {
    o.frustumCulled = false;
    o.renderOrder = -10_000 + i;
    o.layers.set(LAYER.BACKDROP);
    o.userData.layer = LAYER.BACKDROP;
  });
}

/**
 * The Sun at the origin: a bright grainy disc and its corona, which always faces the viewer. Drawn
 * in display colours on every tier (LAYER.FX): the tone mapping of High would turn it into paper.
 */
export function addSun(kit: SceneKit, radius: number): THREE.Mesh {
  const uniforms = {
    hot: rgb(kit, '--place-paint-yellow'),
    edge: rgb(kit, '--chart-4'),
    white: rgb(kit, '--place-paint-white'),
  };
  const surface = kit.own(
    new THREE.ShaderMaterial({
      name: 'simlab.kepler.sun',
      uniforms: { ...uniforms, radius: { value: radius } },
      vertexShader: /* glsl */ `
        uniform float radius;
        varying vec3 vP;
        varying vec3 vN;
        varying vec3 vView;
        void main() {
          vP = position;
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vN = normalMatrix * normal;
          vView = -p.xyz;
          gl_Position = projectionMatrix * p;
          // As near as its front all over: the swept sheets pass behind the disc, never across it.
          vec4 front = projectionMatrix * vec4(p.xy, p.z + radius, 1.0);
          gl_Position.z = front.z / front.w * gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 hot;
        uniform vec3 edge;
        uniform vec3 white;
        varying vec3 vP;
        varying vec3 vN;
        varying vec3 vView;
        ${NOISE}
        void main() {
          float mu = max(dot(normalize(vN), normalize(vView)), 0.0);
          // White-hot in the middle, yellow gaps between its cells, a limb that meets the corona.
          float cells = fbm(6.0 * vP) - 0.47;
          float patches = fbm(2.2 * vP + 7.0) - 0.47;
          vec3 c = mix(mix(edge, hot, 0.8), white, 0.9 * smoothstep(0.1, 0.85, mu));
          c = mix(c, hot, clamp(0.12 - 3.0 * cells - 1.5 * patches, 0.0, 0.75));
          c = mix(c, edge, clamp(-1.2 * cells - 0.9 * patches - 0.08, 0.0, 0.3));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
      toneMapped: false,
    }),
  );
  const sun = kit.mesh(kit.sphere(1.5), surface);
  sun.name = 'kepler-sun';
  sun.userData.layer = LAYER.FX;
  sun.scale.setScalar(radius);
  const corona = kit.mesh(
    kit.geometry(new THREE.PlaneGeometry(2, 2)),
    kit.own(
      new THREE.ShaderMaterial({
        name: 'simlab.kepler.corona',
        uniforms: { ...uniforms, reach: { value: 6 * radius } },
        vertexShader: /* glsl */ `
          uniform float reach;
          varying vec2 vAt;
          void main() {
            vAt = position.xy;
            vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            p.xy += reach * position.xy;
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 hot;
          uniform vec3 edge;
          varying vec2 vAt;
          ${NOISE}
          void main() {
            float r = 6.0 * length(vAt);
            float ray = fbm(vec3(3.2 * normalize(vAt + 1e-5), 0.25 * r));
            float glow = exp(-1.05 * max(r - 0.9, 0.0)) * (0.55 + 0.75 * ray) + 0.1 * exp(-0.5 * r);
            // The brightest part right at the limb.
            glow += 0.8 * exp(-5.0 * max(r - 1.0, 0.0));
            glow *= 1.0 - smoothstep(4.2, 6.0, r);
            gl_FragColor = vec4(mix(edge, hot, exp(-0.8 * max(r - 1.0, 0.0))) * glow, 1.0);
            #include <colorspace_fragment>
          }`,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    ),
  );
  corona.name = 'kepler-corona';
  corona.frustumCulled = false;
  corona.renderOrder = 4;
  corona.userData.layer = LAYER.FX;
  return sun;
}

/** The planet: seas, land and clouds, bright on the Sun's side (`toSun`), dark on the other. */
export function addPlanet(kit: SceneKit, radius: number) {
  const toSun = { value: new THREE.Vector3(-1, 0, 0) };
  const planet = kit.mesh(
    kit.sphere(1.5),
    kit.own(
      new THREE.ShaderMaterial({
        name: 'simlab.kepler.planet',
        uniforms: {
          toSun,
          sea: rgb(kit, '--chart-1'),
          land: rgb(kit, '--chart-3'),
          white: rgb(kit, '--place-paint-white'),
        },
        vertexShader: /* glsl */ `
          varying vec3 vP;
          varying vec3 vN;
          varying vec3 vView;
          void main() {
            vP = position;
            vec4 p = modelMatrix * vec4(position, 1.0);
            vN = mat3(modelMatrix) * normal;
            vView = cameraPosition - p.xyz;
            gl_Position = projectionMatrix * viewMatrix * p;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 toSun;
          uniform vec3 sea;
          uniform vec3 land;
          uniform vec3 white;
          varying vec3 vP;
          varying vec3 vN;
          varying vec3 vView;
          ${NOISE}
          void main() {
            vec3 n = normalize(vN);
            float ground = fbm(1.5 * vP + 5.0);
            vec3 c = mix(0.75 * sea, land * (0.6 + ground), smoothstep(0.47, 0.53, ground));
            c = mix(c, white, smoothstep(0.78, 0.9, abs(vP.y) + 0.12 * ground));
            c = mix(c, white, 0.8 * smoothstep(0.52, 0.72, fbm(2.2 * vP * vec3(1.0, 1.8, 1.0) + 31.0)));
            float s = dot(n, toSun);
            float day = smoothstep(-0.08, 0.3, s);
            float rim = pow(1.0 - max(dot(n, normalize(vView)), 0.0), 2.5);
            c *= 0.03 + day * (0.6 + 1.3 * max(s, 0.0));
            c += rim * (0.05 + 0.9 * day) * mix(sea, white, 0.35);
            gl_FragColor = vec4(c, 1.0);
            ${OUT}
          }`,
      }),
    ),
  );
  planet.name = 'kepler-planet';
  planet.scale.setScalar(radius);
  return { planet, toSun: toSun.value };
}
