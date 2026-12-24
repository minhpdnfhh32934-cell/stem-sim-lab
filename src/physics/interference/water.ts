/**
 * The two pictures of the waves that are reckoned for every pixel (three.js): the water of the ripple
 * tank, lit by the true slope of its surface, and the bright and dark bands under it. Both use the
 * formula of `heightAt`, u/(2a) = ½[cos(φ₁ − q₁r₁) + cos(φ₂ − q₂r₂)], with φ = ωt of the engine's
 * instant; lengths are metres of the picture.
 */
import * as THREE from 'three';
import type { Source } from './model';

export interface WaveUniforms {
  uPhase: { value: THREE.Vector2 };
  uQ: { value: THREE.Vector2 };
  uS1: { value: THREE.Vector2 };
  uS2: { value: THREE.Vector2 };
  /** Height of a crest of 2a. */
  uCrest: { value: number };
}

/** `at`: where a source stands in the picture's (x, z); `scale`: picture metres per lesson metre. */
export const waveUniforms = (
  sources: readonly [Source, Source],
  at: (s: Source) => [number, number],
  scale: number,
  crest: number,
): WaveUniforms => ({
  uPhase: { value: new THREE.Vector2() },
  uQ: { value: new THREE.Vector2(sources[0].k / scale, sources[1].k / scale) },
  uS1: { value: new THREE.Vector2(...at(sources[0])) },
  uS2: { value: new THREE.Vector2(...at(sources[1])) },
  uCrest: { value: crest },
});

/** Phases within one turn: a float in the shader has no digits to spare after minutes of waves. */
export function setPhase(u: WaveUniforms, sources: readonly [Source, Source], t: number): void {
  const turn = 2 * Math.PI;
  u.uPhase.value.set((sources[0].omega * t) % turn, (sources[1].omega * t) % turn);
}

const WAVES = /* glsl */ `
uniform vec2 uPhase;
uniform vec2 uQ;
uniform vec2 uS1;
uniform vec2 uS2;
uniform float uCrest;
varying vec2 vTank;
// u/(2a) and its two slopes.
vec3 simlabWaves(vec2 p) {
  vec2 d1 = p - uS1;
  vec2 d2 = p - uS2;
  float r1 = max(length(d1), 1e-5);
  float r2 = max(length(d2), 1e-5);
  float a1 = uPhase.x - uQ.x * r1;
  float a2 = uPhase.y - uQ.y * r2;
  vec2 slope = uQ.x * sin(a1) * d1 / r1 + uQ.y * sin(a2) * d2 / r2;
  return vec3(0.5 * (cos(a1) + cos(a2)), 0.5 * slope);
}`;

function withWaves(
  material: THREE.MeshStandardMaterial,
  uniforms: WaveUniforms,
  o: { key: string; reach: number; include: string; code: string },
): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec2 vTank;\nvoid main() {')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvTank = position.xz / ${o.reach.toFixed(6)};`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${WAVES}\nvoid main() {`)
      .replace(o.include, `${o.include}\n${o.code}`);
  };
  material.customProgramCacheKey = () => `${o.key}|${o.reach.toFixed(6)}`;
  return material;
}

/** Water: lighter on the crests, darker in the troughs, its shine from the slope at the pixel. */
export const waterMaterial = (color: string, uniforms: WaveUniforms): THREE.MeshStandardMaterial =>
  withWaves(new THREE.MeshStandardMaterial({ color, roughness: 0.12 }), uniforms, {
    key: 'simlab.ripple-water',
    reach: 1,
    include: '#include <normal_fragment_maps>',
    code: /* glsl */ `
{
  vec3 wave = simlabWaves(vTank);
  normal = normalize(mat3(viewMatrix) * vec3(-uCrest * wave.y, 1.0, -uCrest * wave.z));
  vec3 crest = mix(diffuseColor.rgb, vec3(1.0), 0.45);
  diffuseColor.rgb = mix(0.4 * diffuseColor.rgb, crest, 0.5 + 0.5 * wave.x);
}`,
  });

/**
 * The screen under the tank. A crest gathers the lamp's light, a trough spreads it: for low waves the
 * brightness follows −∇²u, which is k²u of each wave. `reach`: how many times wider the lamp throws
 * the picture. How strong the bands are is an illustration.
 */
export const screenMaterial = (
  color: string,
  uniforms: WaveUniforms,
  reach: number,
): THREE.MeshStandardMaterial =>
  withWaves(new THREE.MeshStandardMaterial({ color, roughness: 0.9 }), uniforms, {
    key: 'simlab.ripple-screen',
    reach,
    include: '#include <color_fragment>',
    code: /* glsl */ `
{
  vec2 q2 = uQ * uQ / max(uQ.x * uQ.x, uQ.y * uQ.y);
  float r1 = length(vTank - uS1);
  float r2 = length(vTank - uS2);
  float light = 0.5 * (q2.x * cos(uPhase.x - uQ.x * r1) + q2.y * cos(uPhase.y - uQ.y * r2));
  diffuseColor.rgb *= 0.62 + 0.38 * light;
}`,
  });
