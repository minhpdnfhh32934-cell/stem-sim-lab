import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../../core/math';
import type { RoomDefinition } from '../../world/definitions';
import { WALL_THICKNESS } from '../../world/roomGeometry';
import {
  nearestRow,
  outlineStart,
  rowTimes,
  SHOW,
  showBeats,
  showStage,
  stageAt,
  type ShowBeat,
  type ShowStage,
} from './lightShowTimeline';
import { TILE_M } from './roomShell';

/** What the show lights: the room beyond the door, its furnishings and its ceiling fixtures. */
export interface ShowSpec {
  room: RoomDefinition;
  /** The doorway's middle. */
  door: Readonly<Vec3>;
  /** Each furnishing's world box (benches, cabinets, shelves…), shown in the room now. */
  furnishings: readonly THREE.Box3[];
  /** Each ceiling fixture's world box. */
  fixtures: readonly THREE.Box3[];
}

/** At most this many outlines (the nearest): one draw for all of them whatever the count. */
const MAX_OUTLINES = 64;
/** Outlines stand this far off their object's box, clear of its faces. */
const OUTLINE_GAP = 0.015;
/** The room's faces drawn this far inside them (with a polygon offset): never in their depth. */
const LIFT = 0.004;
/** The point pool's parts: sparks off the heads, corner ticks, dust in the air. */
const SPARKS = 1400;
const TICKS = 800;
export const DUST = 400;
/** A head sheds a spark every this many seconds of its run (fewer when the pool would overflow). */
const SPARK_DT = 0.02;
/** At most this many doorways cut out of the walls' scan (rooms have a few). */
const OPENINGS = 8;
/** The LED's colour (linear): a cool cyan-blue. */
const LED = new THREE.Color(0.08, 0.55, 1.0);
const WALLS = { north: 2, south: 3, west: 4, east: 5 } as const;
/** A tube's glow hangs this far (m) under its fixture, and its halo reaches this far past the panel. */
const TUBE_DROP = 0.02;
const TUBE_MARGIN = 0.25;
/**
 * The brightest any show glow gets (linear, before tone mapping): it blooms, never blows out. Over
 * the post chain's bloom threshold (postLook.ts POST.bloom, High's).
 */
export const PEAK = 2.2;

// Every part is clipped to the room's box (uMin/uMax): nothing shows through a doorway into a
// neighbour. A dither of a few per cent keeps the soft gradients from banding.
const CLIP = /* glsl */ `
  uniform vec3 uMin;
  uniform vec3 uMax;
  const float PEAK = ${PEAK.toFixed(2)};
  bool outside(vec3 p, float m) {
    return any(lessThan(p, uMin - m)) || any(greaterThan(p, uMax + m));
  }
  float dither() {
    return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  }
`;

// Screen-space ribbons: each segment a quad turned to the camera, its width in device pixels
// (uPx: the pixel ratio; uView: the drawing buffer), capped round past each end so corners join
// (their overlaps blend by max: no bright knot). An end behind the eye is pulled onto the near side.
const RIBBON_VERTEX = /* glsl */ `
  uniform vec2 uView;
  uniform float uPx;
  attribute vec3 aB;
  attribute vec2 aCorner;
  attribute vec2 aArrive;
  varying vec3 vWorld;
  varying float vArrive;
  varying vec3 vQ;
  varying float vLen;
  void main() {
    float end = aCorner.x;
    vWorld = end < 0.5 ? position : aB;
    vArrive = end < 0.5 ? aArrive.x : aArrive.y;
    vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec4 b = projectionMatrix * modelViewMatrix * vec4(aB, 1.0);
    const float n = 0.02;
    if (a.w < n && b.w < n) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vQ = vec3(0.0, 0.0, 1.0); vLen = 0.0; return; }
    if (a.w < n) a = mix(a, b, (n - a.w) / (b.w - a.w));
    if (b.w < n) b = mix(b, a, (n - b.w) / (a.w - b.w));
    vec2 hv = 0.5 * uView;
    vec2 d = (b.xy / b.w - a.xy / a.w) * hv;
    float len = length(d);
    vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0);
    vec2 across = vec2(-dir.y, dir.x);
    float h = 12.0 * uPx;
    vec4 p = end < 0.5 ? a : b;
    p.xy += (across * aCorner.y * h + dir * (end < 0.5 ? -h : h)) / hv * p.w;
    gl_Position = p;
    // Screen-linear (not perspective) along and across, by the w trick: divided back in the fragment.
    vQ = vec3(end < 0.5 ? -h : len + h, aCorner.y * h, 1.0) * p.w;
    vLen = len;
  }
`;
const RIBBON_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGlow;
  uniform float uPx;
  uniform float uScan;
  uniform float uScanGlow;
  uniform vec3 uScanFrom;
  uniform vec3 uAxis;
  uniform vec3 uColor;
  varying vec3 vWorld;
  varying float vArrive;
  varying vec3 vQ;
  varying float vLen;
  ${CLIP}
  void main() {
    if (outside(vWorld, 0.03)) discard;
    float along = vQ.x / vQ.z;
    float acrossPx = vQ.y / vQ.z;
    float dx = max(max(-along, along - vLen), 0.0);
    float r = length(vec2(dx, acrossPx));
    float rc = 1.2 * uPx;
    float core = 1.0 - smoothstep(rc - 0.6, rc + 0.6, r);
    float sigma = 4.0 * uPx;
    float halo = exp(-r * r / (sigma * sigma));
    float age = uTime - vArrive;
    float traced = smoothstep(-0.002, 0.0, age);
    float head = traced * exp(-age * 10.0);
    float trail = traced * exp(-age * 2.2);
    float tip = (1.0 - traced) * exp(age * 40.0);
    // The scan's pass shows each line faintly before its head runs it.
    float ds = dot(vWorld - uScanFrom, uAxis) - uScan;
    float ghost = ds < 0.0 ? 0.06 + 0.9 * exp(-ds * ds / 0.02) * uScanGlow : 0.5 * exp(-ds * ds / 0.002) * uScanGlow;
    float coreI = traced * (1.2 + 0.9 * trail + 2.4 * head) + ghost * (1.0 - traced);
    float haloI = traced * (0.2 + 0.3 * trail + 0.9 * head) + 1.0 * tip + 0.3 * ghost * (1.0 - traced);
    vec3 hot = mix(uColor, vec3(0.8, 0.96, 1.0), clamp(1.5 * head + 0.15, 0.0, 1.0));
    vec3 c = (hot * core * coreI + uColor * vec3(0.6, 0.85, 1.0) * halo * haloI) * uGlow;
    // Capped (hue kept): many heads setting off together bloom as lines, never as a white blob.
    c *= min(1.0, PEAK / max(max(c.r, c.g), max(c.b, 1e-4)));
    c *= 1.0 + 0.03 * dither();
    gl_FragColor = vec4(c, 0.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SHELL_VERTEX = /* glsl */ `
  attribute float aFace;
  varying vec3 vWorld;
  varying float vFace;
  void main() {
    vFace = aFace;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
// The room's inner faces: the scan's line and its fading wake on all of them (doorways cut out),
// and on the floor its tiles' joints (roomShell.ts: a ${TILE_M} m grid, ~7 mm joints) lit where the
// wave has passed, brightest at its front. The joints are box-filtered by the pixel's footprint and
// fade where the grid gets finer than the pixels (no moiré, no shimmer).
const SHELL_FRAGMENT = /* glsl */ `
  uniform float uRadius;
  uniform float uGlow;
  uniform float uScan;
  uniform float uScanGlow;
  uniform vec3 uScanFrom;
  uniform vec3 uAxis;
  uniform vec2 uDoor;
  uniform vec2 uGrid;
  uniform vec3 uColor;
  uniform vec4 uOpen[${OPENINGS}];
  uniform int uOpenings;
  varying vec3 vWorld;
  varying float vFace;
  ${CLIP}
  void main() {
    if (outside(vWorld, 0.01)) discard;
    for (int i = 0; i < ${OPENINGS}; i++) {
      if (i >= uOpenings) break;
      vec4 o = uOpen[i];
      float along = o.x < 3.5 ? vWorld.x : vWorld.z;
      if (abs(vFace - o.x) < 0.5 && abs(along - o.y) < o.z && vWorld.y - uMin.y < o.w) discard;
    }
    vec3 c = vec3(0.0);
    if (vFace < 0.5) {
      // The wave's front (m; positive behind it): the joints fade in over a soft glowing band that
      // reaches a little ahead of it, never a hard edge.
      float front = uRadius - distance(vWorld.xz, uDoor);
      if (front > -0.8) {
        const float T = ${TILE_M.toFixed(3)};
        const float J = 0.0035;
        vec2 g = abs(fract((vWorld.xz - uGrid) / T + 0.5) - 0.5) * T;
        vec2 w = max(fwidth(vWorld.xz), vec2(1e-5));
        vec2 l = clamp((J - g) / w + 0.5, 0.0, 1.0) * min(vec2(1.0), 2.0 * J / w);
        l *= 1.0 - smoothstep(T * 0.12, T * 0.35, max(w.x, w.y));
        float lit = smoothstep(-0.3, 0.6, front);
        float band = exp(-(front - 0.1) * (front - 0.1) / 0.09);
        float wave = front > 0.1 ? exp(-(front - 0.1) * 1.8) : band;
        c += uColor * (max(l.x, l.y) * (0.9 * lit + 2.6 * wave) + 0.12 * band) * uGlow;
      }
    }
    float d = dot(vWorld - uScanFrom, uAxis) - uScan;
    float s = max(0.02, 1.5 * fwidth(d));
    float line = exp(-d * d / (s * s)) * (0.02 / s);
    float wake = d < 0.0 ? exp(d / 0.5) * 0.18 : 0.0;
    c += mix(uColor, vec3(0.7, 0.95, 1.0), line) * (3.0 * line + wake) * uScanGlow;
    c *= min(1.0, PEAK / max(max(c.r, c.g), max(c.b, 1e-4)));
    c *= 1.0 + 0.03 * dither();
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const TUBE_VERTEX = /* glsl */ `
  attribute float aOn;
  attribute float aSeed;
  attribute vec4 aPanel;
  varying float vOn;
  varying float vSeed;
  varying vec4 vPanel;
  varying vec3 vWorld;
  void main() {
    vOn = aOn;
    vSeed = aSeed;
    vPanel = aPanel;
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// A fluorescent tube striking: a few irregular blinks over SHOW.flicker, a strike (bloom), then
// steady. Drawn on a quad hung TUBE_DROP under its fixture (never in a face's depth: no z-fighting):
// the panel's rectangle, its edge antialiased by the pixel's footprint, in a soft round halo.
const TUBE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGlow;
  varying float vOn;
  varying float vSeed;
  varying vec4 vPanel;
  varying vec3 vWorld;
  ${CLIP}
  void main() {
    if (outside(vWorld, 0.05)) discard;
    // vOn and vSeed are one value per tube, but interpolation leaves rounding noise in each pixel,
    // which the hash below turns into a per-pixel flicker (a stipple): rounded first, the whole tube
    // blinks as one.
    float on = floor(vOn * 1000.0 + 0.5) / 1000.0;
    float seed = floor(vSeed * 1000.0 + 0.5) / 1000.0;
    float age = uTime - on;
    if (age < 0.0) discard;
    const float F = ${SHOW.flicker.toFixed(2)};
    float k;
    if (age < F) {
      float h = fract(sin(floor(age * 22.0) * 12.9898 + seed * 78.233) * 43758.5453);
      k = step(0.45, h) * (0.35 + 0.65 * age / F);
    } else {
      k = 1.0 + 0.8 * exp(-(age - F) * 6.0);
    }
    // vPanel: this point from the panel's middle (xy, m) and the panel's half sizes (zw).
    vec2 d = max(abs(vPanel.xy) - vPanel.zw, 0.0);
    float r = length(d);
    float edge = max(length(fwidth(vPanel.xy)), 0.004);
    float core = 1.0 - smoothstep(0.0, edge, r);
    float halo = exp(-r * r / 0.015) * (1.0 - smoothstep(${(0.6 * TUBE_MARGIN).toFixed(3)}, ${TUBE_MARGIN.toFixed(3)}, r));
    vec3 c = vec3(1.0, 0.97, 0.92) * (1.6 * core + 0.35 * halo) * k * uGlow;
    c = min(c, vec3(PEAK));
    c *= 1.0 + 0.03 * dither();
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// One pool of points, each a pure function of the show's time (frozen with it): sparks shed by the
// heads (a short ballistic arc, never under the floor), a star at each corner as a head turns it,
// and dust drifting in the air as the light comes up (3D curl/swirl/settle, soft door draft,
// subtle rotational twinkle and ceiling-row light catch, perspective-scaled tiny & bokeh sprites).
const POINTS_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uGlow;
  uniform float uDust;
  uniform float uPx;
  uniform vec3 uMin;
  uniform vec3 uMax;
  uniform vec3 uAxis;
  attribute vec3 aVel;
  attribute vec3 aLife;
  attribute vec4 aDust;
  attribute vec4 aDustLook;
  varying float vI;
  varying float vKind;
  varying float vSoft;
  void main() {
    float age = uTime - aLife.x;
    float kind = aLife.z;
    vec3 p = position;
    float I;
    float size;
    float soft = 0.0;
    if (kind < 0.5) {
      p += aVel * age;
      p.y = max(p.y - 2.4 * age * age, uMin.y + 0.004);
      float u = age / aLife.y;
      I = age >= 0.0 && u <= 1.0 ? (1.0 - u) * (1.0 - u) * 1.2 * uGlow : 0.0;
      size = 9.0;
    } else if (kind < 1.5) {
      I = age >= 0.0 && age <= aLife.y ? exp(-age * 9.0) * 1.6 * uGlow : 0.0;
      size = 26.0;
    } else {
      float dAge = max(age, 0.0);
      float ph = aDust.x;
      float spd = aDust.y;
      float amp = aDust.z;
      float draft = aDust.w;
      // Gentle 3D curl-like sine flow + slow horizontal drift + helical swirl + slight settle.
      vec3 q = p * 0.75 + vec3(ph, ph * 1.37, ph * 0.61);
      float wt = uTime * (0.45 + spd * 6.0);
      vec3 curl = vec3(
        sin(q.y * 1.3 + wt * 0.91) - cos(q.z * 1.1 - wt * 0.73),
        0.55 * (sin(q.z * 1.2 + wt * 0.67) - cos(q.x * 1.0 + wt * 0.59)),
        sin(q.x * 1.1 - wt * 0.83) - cos(q.y * 1.2 + wt * 0.71)
      );
      float swirlA = ph + uTime * (0.35 + spd * 4.5) * aVel.y;
      float swirlR = amp * 0.3;
      p += curl * (amp * 0.34);
      p.xz += vec2(aVel.x, aVel.z) * (spd * 0.5 * dAge) + vec2(cos(swirlA), sin(swirlA)) * swirlR;
      p.y -= (0.008 + 0.14 * spd) * dAge;
      // Soft draft near the door: strongest in the first second after the light comes up, then calms.
      if (draft > 0.001) {
        float gust = 1.0 - exp(-dAge / 0.9);
        vec3 crossAxis = vec3(-uAxis.z, 0.0, uAxis.x);
        float billow = sin(ph * 1.7 + dAge * 2.2) * 0.08 * draft * gust;
        float lift = cos(ph * 2.3 + dAge * 1.8) * 0.05 * draft * gust;
        p += uAxis * (draft * 0.42 * gust) + crossAxis * billow + vec3(0.0, lift, 0.0);
      }
      // Subtle twinkle as the mote turns, brighter higher up near struck ceiling rows and light zones.
      float twPh = aDustLook.z;
      float twFreq = 1.5 + 16.0 * spd;
      float turn = 0.5 + 0.5 * sin(uTime * twFreq + twPh);
      float twinkle = 0.62 + 0.28 * turn + 0.18 * turn * turn * (0.5 + 0.5 * sin(uTime * twFreq * 1.61 + twPh * 2.3));
      float h = clamp((p.y - uMin.y) / max(uMax.y - uMin.y, 0.1), 0.0, 1.0);
      float rowLit = smoothstep(0.0, ${SHOW.rowRise.toFixed(2)}, uTime - aDustLook.w - ${SHOW.flicker.toFixed(2)});
      float ceilingCatch = 1.0 + 0.55 * h * h * rowLit;
      float lightZone = 0.85 + 0.3 * (0.5 + 0.5 * sin(p.x * 1.4) * cos(p.z * 1.4));
      soft = aDustLook.y;
      float base = mix(0.07 + 0.11 * fract(ph * 3.17), 0.05 + 0.06 * fract(ph * 3.17), soft);
      I = uDust * base * twinkle * ceilingCatch * lightZone;
      size = aDustLook.x;
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    if (kind >= 1.5) I *= smoothstep(0.35, 0.9, -mv.z);
    if (any(lessThan(p, uMin)) || any(greaterThan(p, uMax))) I = 0.0;
    // Below this a point is drawn not at all: none lingers as a faint speck.
    if (I < 0.004) I = 0.0;
    vI = I;
    vKind = kind;
    vSoft = soft;
    float ptSize = kind < 1.5 ? size : clamp(size / max(-mv.z, 0.5), 2.0, 28.0);
    gl_Position = I > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
    // Every point a soft sprite several pixels wide (never a hard, aliased pixel).
    gl_PointSize = I > 0.0 ? ptSize * uPx : 0.0;
  }
`;
const POINTS_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying float vI;
  varying float vKind;
  varying float vSoft;
  const float PEAK = ${PEAK.toFixed(2)};
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c) * 4.0;
    // Each sprite falls smoothly to exactly 0 at its rim (no square edge).
    float rim = 1.0 - smoothstep(0.55, 1.0, r2);
    float a;
    vec3 col;
    if (vKind < 0.5) {
      a = exp(-r2 * 4.0);
      col = mix(uColor, vec3(0.9, 0.98, 1.0), 0.7);
    } else if (vKind < 1.5) {
      // A soft four-pointed glint: arms a few pixels wide, tapering out.
      vec2 q = abs(c);
      float star = exp(-q.x * 14.0) * max(0.0, 1.0 - 2.0 * q.y) + exp(-q.y * 14.0) * max(0.0, 1.0 - 2.0 * q.x);
      a = 0.5 * star + exp(-r2 * 18.0);
      col = vec3(0.75, 0.95, 1.0);
    } else {
      float core = exp(-r2 * 4.5);
      float bokeh = 0.55 * (1.0 - smoothstep(0.0, 0.95, r2)) + 0.35 * exp(-r2 * 1.4);
      a = mix(core, bokeh, vSoft);
      col = vec3(1.0, 0.97, 0.91);
    }
    gl_FragColor = vec4(min(col * a * rim * vI, vec3(PEAK)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A show material: blended over what is drawn, never writing depth, tested against it. */
function glow(
  vertexShader: string,
  fragmentShader: string,
  uniforms: Record<string, THREE.IUniform>,
  extra: THREE.ShaderMaterialParameters = {},
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    ...extra,
  });
}

/**
 * The lights-on show's drawing (lightShowTimeline.ts times it), four draws: the room's faces
 * (the scan and the floor's joints), the LED outlines as screen-space ribbons, the ceiling tubes
 * striking, and one pool of points (sparks, corner stars, dust). Its materials are made once and
 * compiled ahead with the lab's scene (`standIns`); a show builds only geometry, freed at its
 * end; per frame only uniforms change. Once started, the show plays in full whether the player
 * stands still, walks, clicks or presses keys — no input skips or fast-forwards it (owner, N11
 * 2026-12-14).
 */
export class LightShow {
  private readonly group = new THREE.Group();
  private readonly u = {
    uTime: { value: 0 },
    uGlow: { value: 1 },
    uRadius: { value: 0 },
    uScan: { value: 0 },
    uScanGlow: { value: 0 },
    uDust: { value: 0 },
    uScanFrom: { value: new THREE.Vector3() },
    uAxis: { value: new THREE.Vector3(1, 0, 0) },
    uDoor: { value: new THREE.Vector2() },
    uGrid: { value: new THREE.Vector2() },
    uColor: { value: LED },
    uMin: { value: new THREE.Vector3() },
    uMax: { value: new THREE.Vector3() },
    uView: { value: new THREE.Vector2(1920, 1080) },
    uPx: { value: 1 },
    uOpen: { value: Array.from({ length: OPENINGS }, () => new THREE.Vector4()) },
    uOpenings: { value: 0 },
  };
  private readonly materials = {
    shell: glow(SHELL_VERTEX, SHELL_FRAGMENT, this.u, {
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    }),
    ribbon: glow(RIBBON_VERTEX, RIBBON_FRAGMENT, this.u, {
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      side: THREE.DoubleSide,
    }),
    tube: glow(TUBE_VERTEX, TUBE_FRAGMENT, this.u),
    points: glow(POINTS_VERTEX, POINTS_FRAGMENT, this.u),
  };
  private readonly stage: ShowStage = showStage();
  private span = 1;
  private farthest = 0;
  /** Seconds into the show, or held at a moment (the developer's stills). */
  private t = 0;
  private frozen: number | null = null;
  private beats: ShowBeat[] = [];
  private nextBeat = 0;
  /** The room being shown, or null. */
  roomId: string | null = null;
  /** Each fixture's distance from the door wall and its row's time (its lights follow it). */
  rows: { depths: number[]; times: number[] } = { depths: [], times: [] };
  /** A point's distance from the door wall (m). */
  depthOf: (x: number, z: number) => number = () => 0;

  constructor(
    parent: THREE.Object3D,
    /** A sound of the show due (`hum`, `tick`, `clunk`), where it happens. */
    private readonly onBeat: (beat: ShowBeat) => void = () => undefined,
  ) {
    this.group.name = 'light-show';
    parent.add(this.group);
  }

  /** The drawing buffer's size and pixel ratio: the ribbons' and points' widths in pixels. */
  viewport(width: number, height: number, ratio: number): void {
    this.u.uView.value.set(Math.max(1, width), Math.max(1, height));
    this.u.uPx.value = ratio;
  }

  /**
   * One object per show program, to compile ahead (their geometry is empty: never drawn). The empty
   * geometry still has a `position` attribute, as every show geometry has: three keys a program on
   * whether its geometry has one (`hasPositionAttribute`), so stand-ins without it compiled programs
   * no show ever used, and the show's four linked in the frame its door opened (~0.1 s on the RTX
   * 5070 laptop, High; N11 wing entry, 2026-12-14). No other attribute changes a program's key.
   */
  standIns(): THREE.Object3D[] {
    const empty = new THREE.BufferGeometry();
    empty.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    const { shell, ribbon, tube, points } = this.materials;
    return [
      new THREE.Mesh(empty, shell),
      new THREE.Mesh(empty, ribbon),
      new THREE.Mesh(empty, tube),
      new THREE.Points(empty, points),
    ];
  }

  start(spec: ShowSpec): void {
    this.clear();
    const { room, door } = spec;
    const { min, max } = room.bounds;
    this.roomId = room.id;
    this.t = 0;
    this.frozen = null;
    const u = this.u;
    u.uMin.value.fromArray(min);
    u.uMax.value.fromArray(max);
    // The room's doorway at this door: the depth (scan, ceiling rows) runs from its wall.
    const opening = nearestOpening(room, door);
    const from = new THREE.Vector3(...door);
    const axis = new THREE.Vector3();
    if (opening) {
      const sign = opening.wall === 'north' || opening.wall === 'west' ? 1 : -1;
      const x = opening.wall === 'west' || opening.wall === 'east';
      axis.set(x ? sign : 0, 0, x ? 0 : sign);
      if (x) from.x = sign > 0 ? min[0] : max[0];
      else from.z = sign > 0 ? min[2] : max[2];
    } else {
      axis.set((min[0] + max[0]) / 2 - door[0], 0, (min[2] + max[2]) / 2 - door[2]);
      if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
      axis.normalize();
    }
    u.uScanFrom.value.copy(from);
    u.uAxis.value.copy(axis);
    this.depthOf = (x, z) => (x - from.x) * axis.x + (z - from.z) * axis.z;
    this.span = 0;
    for (const x of [min[0], max[0]])
      for (const z of [min[2], max[2]]) this.span = Math.max(this.span, this.depthOf(x, z));
    let n = 0;
    for (const o of room.openings) {
      if (n >= OPENINGS) break;
      u.uOpen.value[n++]?.set(WALLS[o.wall], o.center, o.width / 2 + 0.02, o.height + 0.02);
    }
    u.uOpenings.value = n;
    // Outlines, nearest first.
    const doorAt = new THREE.Vector3(...door);
    const boxes = spec.furnishings
      .map((box) => ({ box, d: box.distanceToPoint(doorAt) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_OUTLINES);
    const farthest = boxes[boxes.length - 1]?.d ?? 0;
    const lines = new LineBuilder();
    if (opening) doorFrame(lines, room, opening);
    for (const { box, d } of boxes) {
      boxOutline(lines, box, doorAt, min[1], outlineStart(d, farthest));
    }
    if (lines.list.length > 0) this.add(new THREE.Mesh(lines.ribbons(), this.materials.ribbon), 2);
    // The room's faces: the scan, and the floor's joints as the tiles are laid (roomShell.ts on a
    // BoxGeometry's top: from the floor slab's west and south edges, each joint just past them).
    const half = WALL_THICKNESS / 2;
    u.uDoor.value.set(door[0], door[2]);
    u.uGrid.value.set(min[0] - half + 0.0035, max[2] + half + 0.0035);
    this.add(new THREE.Mesh(shell(room), this.materials.shell), 1);
    this.farthest = 0;
    for (const x of [min[0], max[0]]) {
      for (const z of [min[2], max[2]]) {
        this.farthest = Math.max(this.farthest, Math.hypot(x - door[0], z - door[2]));
      }
    }
    // The ceiling's tubes, row by row from the door wall.
    const centre = new THREE.Vector3();
    const size = new THREE.Vector3();
    const depths = spec.fixtures.map((box) => {
      box.getCenter(centre);
      return this.depthOf(centre.x, centre.z);
    });
    const on = rowTimes(depths);
    this.rows = { depths, times: on };
    // Each a quad facing down, TUBE_DROP under its fixture, the panel plus its halo's margin.
    const tubes = spec.fixtures.map((box, i) => {
      box.getCenter(centre);
      box.getSize(size);
      const hx = size.x / 2;
      const hz = size.z / 2;
      const g = new THREE.PlaneGeometry(2 * (hx + TUBE_MARGIN), 2 * (hz + TUBE_MARGIN));
      g.rotateX(Math.PI / 2); // its face down, to the room
      g.translate(centre.x, box.min.y - TUBE_DROP, centre.z);
      const position = g.getAttribute('position');
      const panel: number[] = [];
      for (let v = 0; v < position.count; v++) {
        panel.push(position.getX(v) - centre.x, position.getZ(v) - centre.z, hx, hz);
      }
      g.setAttribute('aPanel', new THREE.Float32BufferAttribute(panel, 4));
      g.setAttribute(
        'aOn',
        new THREE.Float32BufferAttribute(Array<number>(position.count).fill(on[i] ?? 0), 1),
      );
      g.setAttribute(
        'aSeed',
        new THREE.Float32BufferAttribute(Array<number>(position.count).fill(i * 1.37), 1),
      );
      g.deleteAttribute('normal');
      g.deleteAttribute('uv');
      return g;
    });
    const merged = tubes.length > 0 ? mergeGeometries(tubes) : null;
    for (const g of tubes) g.dispose();
    if (merged) this.add(new THREE.Mesh(merged, this.materials.tube), 3);
    const doorX =
      opening && (opening.wall === 'north' || opening.wall === 'south') ? opening.center : from.x;
    const doorZ =
      opening && (opening.wall === 'west' || opening.wall === 'east') ? opening.center : from.z;
    const dustCtx: DustContext = {
      doorX,
      doorZ,
      doorHalfW: opening ? opening.width / 2 : 0.8,
      doorH: opening ? opening.height : 2.2,
      axisX: axis.x,
      axisZ: axis.z,
      depthOf: this.depthOf,
      rows: this.rows,
    };
    this.add(new THREE.Points(points(lines, room, dustCtx), this.materials.points), 4);
    // Its sounds.
    const middle: ShowBeat['at'] = [
      (min[0] + max[0]) / 2,
      (min[1] + max[1]) / 2,
      (min[2] + max[2]) / 2,
    ];
    const rows = spec.fixtures.map((box, i) => {
      box.getCenter(centre);
      return { t: on[i] ?? 0, at: [centre.x, centre.y, centre.z] as const };
    });
    this.beats = showBeats(middle, lines.loops, rows);
    this.nextBeat = 0;
    this.apply();
  }

  /**
   * Held at `t` s (a developer's still: no sound), or let run on from there (null). Held at
   * SHOW.end or later, it ends: the still is of the room as never darkened.
   */
  freeze(t: number | null): void {
    if (this.roomId === null) return;
    this.frozen = t === null ? null : Math.min(Math.max(t, 0), SHOW.end);
    if (t !== null) this.t = this.frozen ?? 0;
    this.nextBeat = this.beats.findIndex((b) => b.t > this.t);
    if (this.nextBeat < 0) this.nextBeat = this.beats.length;
  }

  /** Seconds into the running show (null: none). */
  get time(): number | null {
    return this.roomId === null ? null : this.t;
  }

  /** The show one frame on; null when none is running. */
  update(dt: number): ShowStage | null {
    if (this.roomId === null) return null;
    if (this.frozen !== null) this.t = this.frozen;
    // A long frame (a program compiled as the show began) moves it no more than a short one.
    else this.t += Math.min(dt, 0.1);
    if (this.frozen === null) {
      for (let beat = this.beats[this.nextBeat]; beat && beat.t <= this.t;) {
        this.onBeat(beat);
        beat = this.beats[++this.nextBeat];
      }
    }
    this.apply();
    return this.stage;
  }

  private apply(): void {
    const s = stageAt(this.t, this.stage);
    const u = this.u;
    u.uTime.value = this.t;
    u.uGlow.value = s.glow;
    u.uRadius.value = s.wave * (this.farthest + 1);
    u.uScan.value = s.scan * this.span;
    u.uScanGlow.value = s.scanGlow;
    u.uDust.value = s.dust;
  }

  private add(object: THREE.Mesh | THREE.Points, order: number): void {
    object.frustumCulled = false;
    object.renderOrder = order;
    object.castShadow = false;
    object.receiveShadow = false;
    this.group.add(object);
  }

  /** Its geometry freed; the room is the renderer's to light. */
  clear(): void {
    if (this.roomId === null) return; // none running
    this.roomId = null;
    this.beats = [];
    this.frozen = null;
    for (const child of [...this.group.children]) {
      (child as THREE.Mesh).geometry.dispose();
      child.removeFromParent();
    }
  }

  dispose(): void {
    this.clear();
    for (const material of Object.values(this.materials)) material.dispose();
    this.group.removeFromParent();
  }
}

/** Line segments, each end the time the run reaches it; corners turned and loops closed. */
class LineBuilder {
  /** Each segment from `a` (reached at `ta` s) to `b` (at `tb`). */
  readonly list: { a: THREE.Vector3; b: THREE.Vector3; ta: number; tb: number }[] = [];
  /** Each corner a head turns or ends at, and when. */
  readonly corners: { p: THREE.Vector3; t: number }[] = [];
  /** Each outline's loop closed, and where. */
  readonly loops: { t: number; at: readonly [number, number, number] }[] = [];

  /** A path run from `from` to `to` s, each segment's share by its length. */
  path(points: readonly THREE.Vector3[], from: number, to: number): void {
    let total = 0;
    points.reduce((p, q) => ((total += p.distanceTo(q)), q));
    let t = from;
    points.reduce((a, b) => {
      const next = t + (total > 0 ? ((to - from) * a.distanceTo(b)) / total : 0);
      this.list.push({ a, b, ta: t, tb: next });
      this.corners.push({ p: b, t: next });
      t = next;
      return b;
    });
  }

  /** The segments as ribbons: four corners each (end, side), two triangles. */
  ribbons(): THREE.BufferGeometry {
    const n = this.list.length;
    const position = new Float32Array(n * 12);
    const other = new Float32Array(n * 12);
    const corner = new Float32Array(n * 8);
    const arrive = new Float32Array(n * 8);
    const index: number[] = [];
    this.list.forEach(({ a, b, ta, tb }, i) => {
      for (let k = 0; k < 4; k++) {
        const v = 4 * i + k;
        a.toArray(position, 3 * v);
        b.toArray(other, 3 * v);
        corner[2 * v] = k >> 1; // 0: end a, 1: end b
        corner[2 * v + 1] = k & 1 ? 1 : -1;
        arrive[2 * v] = ta;
        arrive[2 * v + 1] = tb;
      }
      const q = 4 * i;
      index.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('aB', new THREE.BufferAttribute(other, 3));
    g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
    g.setAttribute('aArrive', new THREE.BufferAttribute(arrive, 2));
    g.setIndex(index);
    return g;
  }
}

/** A small seeded random (mulberry32): the same show each time for the same room. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let r = Math.imul(s ^ (s >>> 15), 1 | s);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

interface DustContext {
  doorX: number;
  doorZ: number;
  doorHalfW: number;
  doorH: number;
  axisX: number;
  axisZ: number;
  depthOf: (x: number, z: number) => number;
  rows: { depths: readonly number[]; times: readonly number[] };
}

/** The point pool: sparks along the heads' runs, a star per corner, dust in the room's air. */
function points(
  lines: LineBuilder,
  room: RoomDefinition,
  dustCtx: DustContext,
): THREE.BufferGeometry {
  const rand = random(7);
  const { min, max } = room.bounds;
  const total = SPARKS + TICKS + DUST;
  const position = new Float32Array(total * 3);
  const vel = new Float32Array(total * 3);
  const life = new Float32Array(total * 3);
  const dust = new Float32Array(total * 4);
  const dustLook = new Float32Array(total * 4);
  let n = 0;
  const put = (
    p: THREE.Vector3,
    v: readonly number[],
    t0: number,
    span: number,
    kind: number,
    d?: readonly [number, number, number, number],
    look?: readonly [number, number, number, number],
  ) => {
    position.set([p.x, p.y, p.z], 3 * n);
    vel.set(v, 3 * n);
    life.set([t0, span, kind], 3 * n);
    if (d) dust.set(d, 4 * n);
    if (look) dustLook.set(look, 4 * n);
    n++;
  };
  // Sparks: one every SPARK_DT of a head's run, spaced wider if the pool would overflow.
  const run = lines.list.reduce((sum, { ta, tb }) => sum + tb - ta, 0);
  const dt = Math.max(SPARK_DT, run / SPARKS);
  const p = new THREE.Vector3();
  for (const { a, b, ta, tb } of lines.list) {
    const count = Math.floor((tb - ta) / dt + rand());
    for (let k = 0; k < count && n < SPARKS; k++) {
      const f = (k + rand()) / count;
      const dir = new THREE.Vector3(rand() - 0.5, 0.4 + rand() * 0.8, rand() - 0.5).normalize();
      dir.multiplyScalar(0.25 + 0.65 * rand());
      put(
        p.lerpVectors(a, b, f),
        [dir.x, dir.y, dir.z],
        ta + (tb - ta) * f,
        0.25 + 0.3 * rand(),
        0,
      );
    }
  }
  for (const { p: corner, t } of lines.corners.slice(0, TICKS)) put(corner, [0, 0, 0], t, 0.4, 1);
  const mx = Math.min(0.15, (max[0] - min[0]) * 0.1);
  const my = Math.min(0.3, (max[1] - min[1]) * 0.15);
  const mz = Math.min(0.15, (max[2] - min[2]) * 0.1);
  const tau = Math.PI * 2;
  for (let i = 0; i < DUST; i++) {
    p.set(
      min[0] + mx + (max[0] - min[0] - 2 * mx) * rand(),
      min[1] + my + (max[1] - min[1] - 2 * my) * rand(),
      min[2] + mz + (max[2] - min[2] - 2 * mz) * rand(),
    );
    const phase = rand() * tau;
    const speed = 0.02 + 0.06 * rand();
    const amp = 0.05 + 0.06 * rand();
    const heading = rand() * tau;
    const swirlSign = rand() < 0.5 ? -1 : 1;
    // Draft strength near the doorway the show opened through (fades with depth, plume width & height).
    const depth = Math.max(0, dustCtx.depthOf(p.x, p.z));
    const lateral = Math.abs(
      (p.x - dustCtx.doorX) * -dustCtx.axisZ + (p.z - dustCtx.doorZ) * dustCtx.axisX,
    );
    const plume = dustCtx.doorHalfW + 0.5 + 0.35 * depth;
    const over = Math.max(0, p.y - min[1] - dustCtx.doorH);
    const draft =
      Math.exp(-depth / 1.8) *
      Math.exp(-(lateral * lateral) / (2 * plume * plume)) *
      Math.exp(-(over * over) / 0.8);
    // A few larger, softer bokeh motes; the rest tiny crisp-soft specks.
    const isBokeh = rand() < 0.16;
    const size = isBokeh ? 34 + 18 * rand() : 13 + 9 * rand();
    const bokeh = isBokeh ? 0.7 + 0.3 * rand() : 0;
    const twinklePhase = rand() * tau;
    const rowOn = nearestRow(depth, dustCtx.rows.depths, dustCtx.rows.times);
    put(
      p,
      [Math.cos(heading), swirlSign, Math.sin(heading)],
      SHOW.dustAt,
      0,
      2,
      [phase, speed, amp, draft],
      [size, bokeh, twinklePhase, rowOn],
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position.subarray(0, 3 * n), 3));
  g.setAttribute('aVel', new THREE.BufferAttribute(vel.subarray(0, 3 * n), 3));
  g.setAttribute('aLife', new THREE.BufferAttribute(life.subarray(0, 3 * n), 3));
  g.setAttribute('aDust', new THREE.BufferAttribute(dust.subarray(0, 4 * n), 4));
  g.setAttribute('aDustLook', new THREE.BufferAttribute(dustLook.subarray(0, 4 * n), 4));
  return g;
}

/** The room's six inner faces, LIFT inside them, each tagged with its face (0 floor, 1 ceiling, walls). */
function shell(room: RoomDefinition): THREE.BufferGeometry {
  const [x0, y0, z0] = room.bounds.min;
  const [x1, y1, z1] = room.bounds.max;
  const lo = [x0 + LIFT, y0 + LIFT, z0 + LIFT];
  const hi = [x1 - LIFT, y1 - LIFT, z1 - LIFT];
  const [a, b, c] = lo as [number, number, number];
  const [d, e, f] = hi as [number, number, number];
  const faces: [number, number[][]][] = [
    [
      0,
      [
        [a, b, c],
        [d, b, c],
        [d, b, f],
        [a, b, f],
      ],
    ],
    [
      1,
      [
        [a, e, c],
        [d, e, c],
        [d, e, f],
        [a, e, f],
      ],
    ],
    [
      WALLS.north,
      [
        [a, b, c],
        [d, b, c],
        [d, e, c],
        [a, e, c],
      ],
    ],
    [
      WALLS.south,
      [
        [a, b, f],
        [d, b, f],
        [d, e, f],
        [a, e, f],
      ],
    ],
    [
      WALLS.west,
      [
        [a, b, c],
        [a, b, f],
        [a, e, f],
        [a, e, c],
      ],
    ],
    [
      WALLS.east,
      [
        [d, b, c],
        [d, b, f],
        [d, e, f],
        [d, e, c],
      ],
    ],
  ];
  const position: number[] = [];
  const face: number[] = [];
  const index: number[] = [];
  for (const [id, quad] of faces) {
    const v = position.length / 3;
    for (const corner of quad) position.push(...corner);
    face.push(id, id, id, id);
    index.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 1));
  g.setIndex(index);
  return g;
}

/** The middle of `room`'s doorway nearest `point`, on its floor; null for a room without one. */
export function doorwayNear(room: RoomDefinition, point: Readonly<Vec3>): Vec3 | null {
  const o = nearestOpening(room, point);
  if (!o) return null;
  const { min, max } = room.bounds;
  const wall = { north: min[2], south: max[2], west: min[0], east: max[0] }[o.wall];
  return o.wall === 'north' || o.wall === 'south'
    ? [o.center, min[1], wall]
    : [wall, min[1], o.center];
}

/** The room's opening nearest the door's middle (the one it was opened through). */
function nearestOpening(room: RoomDefinition, door: Readonly<Vec3>) {
  const { min, max } = room.bounds;
  let best: RoomDefinition['openings'][number] | null = null;
  let bestD = Infinity;
  for (const o of room.openings) {
    const [x, z] =
      o.wall === 'north' || o.wall === 'south'
        ? [o.center, o.wall === 'north' ? min[2] : max[2]]
        : [o.wall === 'west' ? min[0] : max[0], o.center];
    const d = Math.hypot(x - door[0], z - door[2]);
    if (d < bestD) [best, bestD] = [o, d];
  }
  return best;
}

/** The doorway's frame: two runs up its jambs from the floor, meeting at the lintel's middle. */
function doorFrame(
  lines: LineBuilder,
  room: RoomDefinition,
  opening: RoomDefinition['openings'][number],
): void {
  const { min, max } = room.bounds;
  const inset = OUTLINE_GAP;
  const across = opening.wall === 'north' || opening.wall === 'south';
  const wall =
    opening.wall === 'north'
      ? min[2] + inset
      : opening.wall === 'south'
        ? max[2] - inset
        : opening.wall === 'west'
          ? min[0] + inset
          : max[0] - inset;
  const at = (along: number, y: number) =>
    across ? new THREE.Vector3(along, y, wall) : new THREE.Vector3(wall, y, along);
  const y0 = min[1] + 0.005;
  const y1 = min[1] + opening.height;
  for (const side of [-1, 1]) {
    const jamb = opening.center + (side * opening.width) / 2;
    lines.path(
      [at(jamb, y0), at(jamb, y1), at(opening.center, y1)],
      SHOW.dark,
      SHOW.dark + SHOW.trace * 0.8,
    );
  }
  const top = at(opening.center, y1);
  lines.loops.push({ t: SHOW.dark + SHOW.trace * 0.8, at: [top.x, top.y, top.z] });
}

/**
 * A box's twelve edges as one run from `start`: round its foot from the corner nearest the door,
 * up its four uprights at once, round its top.
 */
function boxOutline(
  lines: LineBuilder,
  box: THREE.Box3,
  door: THREE.Vector3,
  floorY: number,
  start: number,
): void {
  const lo = box.min.clone().subScalar(OUTLINE_GAP);
  const hi = box.max.clone().addScalar(OUTLINE_GAP);
  lo.y = Math.max(lo.y, floorY + 0.006); // on the floor, not under it
  const corners: (readonly [number, number])[] = [
    [lo.x, lo.z],
    [hi.x, lo.z],
    [hi.x, hi.z],
    [lo.x, hi.z],
  ];
  let first = 0;
  let near = Infinity;
  corners.forEach(([x, z], i) => {
    const d = Math.hypot(x - door.x, z - door.z);
    if (d < near) [first, near] = [i, d];
  });
  const ring = (y: number) =>
    [0, 1, 2, 3, 4].map((k) => {
      const [x, z] = corners[(first + k) % 4] ?? [0, 0];
      return new THREE.Vector3(x, y, z);
    });
  const t = SHOW.trace;
  lines.path(ring(lo.y), start, start + 0.4 * t);
  for (const [x, z] of corners) {
    lines.path(
      [new THREE.Vector3(x, lo.y, z), new THREE.Vector3(x, hi.y, z)],
      start + 0.4 * t,
      start + 0.6 * t,
    );
  }
  const top = ring(hi.y);
  lines.path(top, start + 0.6 * t, start + t);
  const [cx, cz] = corners[first] ?? [lo.x, lo.z]; // the loop closes where it began
  lines.loops.push({ t: start + t, at: [cx, hi.y, cz] });
}
