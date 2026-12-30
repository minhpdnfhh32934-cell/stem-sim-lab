import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RoomDefinition } from '../../../world/definitions';
import type { SizeOf } from '../dress';
import { painted } from '../dress/paint';
import type { Ambient, AmbientTools } from './index';
import { Show } from './show';

/** A law of physics drawn as one mesh, moved in its vertex shader. */
export interface Law {
  /** Its name: its shader program's key. */
  readonly name: string;
  readonly isIn: (room: RoomDefinition) => boolean;
  /** Its pieces (`piece`) in world coordinates, from `room.bounds`. */
  build(room: RoomDefinition, sizeOf: SizeOf): THREE.BufferGeometry[];
  /** How far a vertex may move from where it was built (m), each way along x, y, z. */
  readonly reach: readonly [number, number, number];
  readonly uniforms: () => Record<string, THREE.IUniform>;
  /** GLSL: the uniforms' declarations and functions. */
  readonly head: string;
  /**
   * GLSL for a vertex: may change `at` (its place), `objectNormal`, `vColor`, `glow` (how much of its
   * own colour it shines with) and `metal` (1: polished, it mirrors a bright room). `aLaw` is what
   * `piece` gave it.
   */
  readonly move: string;
  /** One show (s), and how often (s) it comes again (Show's own rule without it). */
  readonly seconds: number;
  readonly againS?: number;
  /** Not drawn at all while at rest. */
  readonly hidden?: boolean;
  /**
   * Writes the uniforms `t` s into a show (−1: at rest), `gain` 1 … 0 as it is brought to rest; `dt`
   * for what goes on from where it stood.
   */
  pose(u: Record<string, THREE.IUniform>, t: number, gain: number, dt: number): void;
  /** The moment of a show it stands in with reduced motion. */
  readonly stillAt: number;
}

/** What every vertex of a law's pieces carries besides its place, normal and colour. */
export type LawData = readonly [kind: number, a: number, b: number];
/** The kind of a piece that never moves. */
export const FIXED: LawData = [-1, 0, 0];

/** `geometry` in the colour `hex`, its vertices marked with `data` for the shader (`aLaw`). */
export function piece(geometry: THREE.BufferGeometry, hex: string, data: LawData = FIXED) {
  geometry.deleteAttribute('uv');
  if (!geometry.index) {
    geometry.setIndex([...Array(geometry.getAttribute('position').count).keys()]);
  }
  const { count } = geometry.getAttribute('position');
  const law = new Float32Array(count * 3);
  for (let i = 0; i < law.length; i += 3) law.set(data, i);
  geometry.setAttribute('aLaw', new THREE.BufferAttribute(law, 3));
  return painted(geometry, hex);
}

/** The half of a ball of radius `r` that faces +x, pressed to a depth `d` (m). */
export const dome = (r: number, d: number, segments: number, rows: number) =>
  new THREE.SphereGeometry(r, segments, rows, Math.PI / 2, Math.PI).scale(d / r, 1, 1);

/** Turns `at` and the normal by the angle a about an axis along x (or z) through `pivot`. */
export const TURN = /* glsl */ `
void turnAbout( inout vec2 p, inout vec2 n, vec2 pivot, float a ) {
  mat2 turn = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) );
  p = pivot + turn * ( p - pivot );
  n = turn * n;
}`;

/**
 * A cord (`rod`) of radius r that keeps, however far off, one pixel of a picture 900 high to its
 * width: thinner, it breaks into dashes that crawl along it as it swings. The colour thins out
 * instead, towards the lit room's behind it.
 */
export const CORDED = /* glsl */ `
void drawCord( inout vec3 at, inout vec3 color, vec3 normal, float r ) {
  float away = - ( modelViewMatrix * vec4( at, 1.0 ) ).z;
  float least = 0.8 * away / ( projectionMatrix[ 1 ][ 1 ] * 450.0 );
  if ( r >= least ) return;
  at += normal * ( least - r );
  color = mix( vec3( 0.42 ), color, max( 0.5, r / least ) );
}`;

/**
 * A polished ball in a lit laboratory, painted: what the mirrored ray `r` meets, as a share of the
 * metal's own colour. Pale ceiling with two rows of lamps, a dark line at the horizon, the floor.
 * Not an emission: with the room's light off the ball is dark too.
 */
const MIRRORED = /* glsl */ `
float mirrored( vec3 r ) {
  float above = mix( 0.72, 1.05, smoothstep( 0.0, 0.7, r.y ) );
  float below = mix( 0.62, 0.2, smoothstep( - 0.95, - 0.04, r.y ) );
  vec2 q = r.xz / max( r.y, 0.05 );
  float lamp = ( 1.0 - smoothstep( 0.24, 0.34, abs( abs( q.x ) - 0.75 ) ) )
    * ( 1.0 - smoothstep( 1.05, 1.2, abs( q.y ) ) );
  return mix( below, above, smoothstep( - 0.05, 0.03, r.y ) ) + 1.1 * lamp * step( 0.0, r.y );
}`;

/** 1 while a pass asks for the scene's normals instead of its picture (LawMaterial). */
const NORMALS = { value: 0 };

/**
 * Lit by the room like everything in it (roomShade.ts), its vertices moved by its law. A class of
 * its own, so a copy (a dark room's, the lights-on show's) keeps moving with the same uniforms.
 *
 * High's ambient occlusion draws the scene's normals in another material, where nothing here would
 * move: `allowOverride` keeps that one off, and this one draws its normals itself (post.ts).
 */
class LawMaterial extends THREE.MeshStandardMaterial {
  private law: Law | null = null;
  uniforms: Record<string, THREE.IUniform> = {};

  static of(law: Law): LawMaterial {
    const material = new LawMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.08,
    });
    material.allowOverride = false;
    return material.follow(law, law.uniforms());
  }

  override onBeforeRender(_: THREE.WebGLRenderer, scene: THREE.Scene): void {
    NORMALS.value = scene.overrideMaterial ? 1 : 0;
  }

  override copy(source: LawMaterial): this {
    super.copy(source);
    return source.law ? this.follow(source.law, source.uniforms) : this;
  }

  private follow(law: Law, uniforms: Record<string, THREE.IUniform>): this {
    this.law = law;
    this.uniforms = uniforms;
    this.onBeforeCompile = (shader, renderer) => {
      THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms, { uLawNormals: NORMALS });
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nattribute vec3 aLaw;\nvarying vec2 vLaw;\n${law.head}`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>\nvec3 at = position;\nfloat glow = 0.0;\nfloat metal = 0.0;\n{\n${law.move}\n}\nvLaw = vec2( glow, metal );`,
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = at;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec2 vLaw;\nuniform float uLawNormals;\n${MIRRORED}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
if ( vLaw.y > 0.5 ) {
  vec3 seen = reflect( - normalize( vViewPosition ), normal );
  diffuseColor.rgb *= mirrored( inverseTransformDirection( seen, viewMatrix ) );
}`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vLaw.x;',
        )
        .replace(
          '#include <dithering_fragment>',
          '#include <dithering_fragment>\nif ( uLawNormals > 0.5 ) gl_FragColor = vec4( 0.5 * normal + 0.5, 1.0 );',
        );
    };
    this.customProgramCacheKey = () => `law:${law.name}`;
    return this;
  }
}

/** Its box and sphere hold the whole movement: three culls by them, the tests check the box. */
function bound(geometry: THREE.BufferGeometry, reach: Law['reach']): void {
  const [at, law] = [geometry.getAttribute('position'), geometry.getAttribute('aLaw')];
  const [fixed, moving, p] = [new THREE.Box3(), new THREE.Box3(), new THREE.Vector3()];
  for (let i = 0; i < at.count; i++) {
    (law.getX(i) < 0 ? fixed : moving).expandByPoint(p.fromBufferAttribute(at, i));
  }
  geometry.boundingBox = moving.expandByVector(p.set(...reach)).union(fixed);
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
}

const ease = (x: number) => x * x * (3 - 2 * x);

/** A law's decoration (ambient/index.ts): one mesh, one draw, in the one room it belongs to. */
export function lawPiece(law: Law): Ambient {
  let room: RoomDefinition | null = null;
  let mesh: THREE.Mesh<THREE.BufferGeometry, LawMaterial> | null = null;
  let asked: AmbientTools | null = null;
  let still = false;
  let show = new Show(law.seconds, law.againS);
  /** From its rest, or stood in its still pose. */
  const begin = (uniforms: LawMaterial['uniforms'], tools: AmbientTools) => {
    ({ still } = tools);
    show = new Show(law.seconds, law.againS);
    law.pose(uniforms, still ? law.stillAt : -1, 1, 0);
    if (mesh && law.hidden) mesh.visible = false;
  };
  return {
    add(into, group, materials, tools) {
      if (!law.isIn(into)) return;
      const pieces = law.build(into, tools.sizeOf);
      const geometry = mergeGeometries(pieces);
      for (const made of pieces) made.dispose();
      bound(geometry, law.reach);
      const material = LawMaterial.of(law);
      materials.push(material);
      mesh = new THREE.Mesh(geometry, material);
      mesh.name = law.name;
      mesh.userData = { part: 'skirting', roomId: into.id }; // receives shadows, casts none
      group.add(mesh);
      room = into;
      asked = tools;
      begin(material.uniforms, tools);
    },
    update(dt, life, awake) {
      if (!mesh || !room || !asked) return;
      if (asked.still !== still) begin(mesh.material.uniforms, asked);
      if (still) return;
      show.update(dt, life, room);
      if (!awake(room.id)) return;
      law.pose(mesh.material.uniforms, show.t, 1 - ease(life.quiet), dt);
      if (law.hidden) mesh.visible = show.t >= 0;
    },
    drop(group) {
      if (mesh?.parent === group) mesh = room = null;
    },
    dispose() {},
  };
}
