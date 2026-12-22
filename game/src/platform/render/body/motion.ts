import * as THREE from 'three';
import { markWind, VERTEX_HEAD } from '../../wallpaper/look';
import type { Actor } from './actor';

/**
 * Motion (Phase Max): hair and clothes follow the body. The air a person moves through pushes
 * their loose hair and clothes back, eased so they lag a start and settle after a stop; standing,
 * they barely stir (indoors there is no wind). The wallpaper's motion (wallpaper/look.ts
 * `windOffset`) without its look: no rim of light, no ink or colour change — the game's own people,
 * moving like cloth and hair do. The outline moves with them, so the ink never lags.
 *
 * A shader change only (no per-frame geometry work): the body's materials compile once more.
 * Off (another level), `uMotion` is 0: the body as drawn before, still and plain.
 */
export interface Motion {
  /** Each frame: the room's clock, and how fast (m/s) the body walks forward. */
  update(dt: number, time: number, speed: number): void;
  /** 1 under High, 0 otherwise (eased). */
  setOn(on: boolean): void;
}

/** The air's push (m/s-ish) standing still: a breath of stirring, no more. */
const STILL_AIR = 0.12;
/** Seconds hair and cloth take to follow a change of pace (most of the way). */
const LAG_S = 0.35;

const MOVE = /* glsl */ `
#include <skinning_vertex>
transformed += uMotion * windOffset(position, objectNormal);
`;

export function secondaryMotion(actor: Actor): Motion {
  markWind(actor);
  const model = actor.model;
  const uniforms = {
    uWind: { value: new THREE.Vector3(0, 0, STILL_AIR) },
    uGust: { value: 0 },
    uTime: { value: 0 },
    uMotion: { value: 1 },
    // The head's middle in the bind pose: its bone at the skull's base, the middle 0.1 m up.
    uHead: {
      value: model.bones.head
        .getWorldPosition(new THREE.Vector3())
        .sub(actor.group.position)
        .add(new THREE.Vector3(0, 0.1 * (actor.character.appearance.heightM / 1.75), 0)),
    },
  };
  const outlines = model.outlines ? [model.outlines.body, model.outlines.coat] : [];
  const done = new Set<THREE.Material>();
  for (const mesh of [...model.meshes, ...outlines]) {
    const material = mesh.material as THREE.Material;
    if (done.has(material)) continue;
    done.add(material);
    const before = material.onBeforeCompile.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uMotion;\n${VERTEX_HEAD}`)
        .replace('#include <skinning_vertex>', MOVE);
    };
    const cacheKey = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${cacheKey()}|max-motion`;
    material.needsUpdate = true;
  }
  let on = 1;
  return {
    setOn(value) {
      on = value ? 1 : 0;
    },
    update(dt, time, speed) {
      uniforms.uTime.value = time;
      const k = dt > 0 ? 1 - Math.exp(-dt / LAG_S) : 1;
      // The body faces −z: walking forward, the air comes from the front (+z back along it).
      const wind = uniforms.uWind.value;
      wind.z += (STILL_AIR + speed - wind.z) * k;
      uniforms.uGust.value += (Math.min(1, speed / 3) - uniforms.uGust.value) * k;
      uniforms.uMotion.value += (on - uniforms.uMotion.value) * k;
    },
  };
}
