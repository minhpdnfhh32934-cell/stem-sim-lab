/**
 * Real places for the physics 3D views (#454): a 360° photo behind the scene, the light measured
 * in that photo on every object (its sky as the environment, its sun as one lamp with shadows),
 * and a ground in metres painted with the photo itself, as it looked from where the camera first
 * stands. The files and the measured light come from `scripts/places/build_places.py`. A place is
 * a backdrop: no number of a lesson ever depends on it, and without its files a lesson keeps the
 * plain stage.
 */
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { SceneKit, Vec3 } from '@/biology/view3d/kit';
import { LAYER } from '@/ui/three/layers';
import facts from './places.json';

export type PlaceId = keyof typeof facts;

/** Height of the camera in a place (m): the eyes of someone standing, like the photo's camera. */
export const EYE = 1.6;

/**
 * Fine detail over the photo's ground, the metres one picture covers (an illustration), and the
 * surfaces of the things that stand in the place.
 */
const GROUND: Record<PlaceId, { detail: string; tile: number; things: string[] }> = {
  field: { detail: 'grass', tile: 2, things: [] },
  workshop: { detail: 'concrete', tile: 3, things: ['wood', 'arm', 'arm-normal'] },
};

export interface Place {
  id: PlaceId;
  sky: THREE.Texture;
  light: THREE.Texture;
  detail: THREE.Texture;
  things: Record<string, THREE.Texture>;
}

const url = (file: string) => `${import.meta.env.BASE_URL}places/${file}`;

async function load(id: PlaceId): Promise<Place> {
  const pictures = new THREE.TextureLoader();
  const surface = async (name: string) => {
    const t = await pictures.loadAsync(url(`surfaces/${name}.webp`));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (!name.endsWith('-normal')) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const names = GROUND[id].things;
  const [sky, light, detail, ...things] = await Promise.all([
    pictures.loadAsync(url(`${id}/sky.webp`)),
    new HDRLoader().loadAsync(url(`${id}/light.hdr`)),
    surface(GROUND[id].detail),
    ...names.map(surface),
  ]);
  sky.mapping = light.mapping = THREE.EquirectangularReflectionMapping;
  sky.colorSpace = THREE.SRGBColorSpace;
  // Seen at about its own size; smaller copies would also draw a seam where the photo's ends meet.
  sky.generateMipmaps = false;
  sky.minFilter = THREE.LinearFilter;
  const named = Object.fromEntries(things.map((t, k) => [names[k] ?? '', t] as const));
  return { id, sky, light, detail, things: named };
}

const loaded = new Map<PlaceId, Promise<Place | null>>();

/** The place: undefined while its files load, null when they cannot be read (the plain stage). */
export function usePlace(id: PlaceId): Place | null | undefined {
  const [place, setPlace] = useState<Place | null | undefined>(undefined);
  useEffect(() => {
    let mine: Place | null | undefined;
    let gone = false;
    let asked = loaded.get(id);
    if (!asked) {
      asked = load(id).catch((e: unknown) => {
        console.error(e);
        loaded.delete(id);
        return null;
      });
      loaded.set(id, asked);
    }
    void asked.then((p) => {
      if (gone) return;
      mine = p;
      setPlace(p);
    });
    return () => {
      gone = true;
      // Frees the graphics card's copies; the pictures stay and are sent again when needed.
      if (mine) {
        const { sky, light, detail, things } = mine;
        for (const t of [sky, light, detail, ...Object.values(things)]) t.dispose();
      }
    };
  }, [id]);
  return place;
}

const GROUND_VERTEX = /* glsl */ `
varying vec3 vAt;
void main() {
  vAt = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0);
}`;

/**
 * From `eye`, where the camera first stands, the ground is the photo. The photo knows nothing
 * behind its trees and houses: as the camera moves away (`moved`), the ground turns into plain
 * grass (or concrete) of the photo's own colour, so nothing is smeared along it.
 */
const GROUND_FRAGMENT = /* glsl */ `
#include <common>
uniform sampler2D sky;
uniform sampler2D detail;
uniform vec3 eye;
uniform vec3 plain;
uniform float tile;
uniform float moved;
uniform vec2 edge;
varying vec3 vAt;
void main() {
  vec2 uv = vAt.xz / tile;
  vec3 mean = max(textureLod(detail, uv, 10.0).rgb, 0.01);
  vec3 grain = texture2D(detail, uv).rgb / mean;
  vec3 patches = texture2D(detail, uv * 0.037).rgb / mean;
  float far = length(vAt.xz - eye.xz);
  vec3 photo = texture2D(sky, equirectUv(normalize(vAt - eye))).rgb;
  photo *= mix(vec3(1.0), grain, 0.3 * smoothstep(1.0, 8.0, far));
  vec3 bare = plain * mix(vec3(1.0), grain, 0.8) * mix(vec3(1.0), patches, 0.5);
  gl_FragColor = vec4(mix(photo, bare, moved), 1.0 - smoothstep(edge.x, edge.y, length(vAt.xz)));
  #include <colorspace_fragment>
}`;

export interface PlaceOptions {
  /** How far the ground reaches before only the photo is left (m). */
  ground: number;
  /** A sphere around what casts shadows; they fade out `reach` from the middle (first view only). */
  shadow: { center: Vec3; radius: number; reach?: number };
}

/** Puts the scene in the place: photo, light, sun and ground (at y = 0). */
export function enterPlace(kit: SceneKit, place: Place, o: PlaceOptions): void {
  const { scene } = kit;
  const { sun, shade } = facts[place.id];
  scene.remove(kit.rig);
  scene.background = place.sky;
  // The host lights the scene with it instead of the studio (`useThreeHost`, `applyStageLook`).
  scene.userData.environment = place.light;

  const lamp = new THREE.DirectionalLight(new THREE.Color().setRGB(...(sun.irradiance as Vec3)), 1);
  lamp.name = 'place-sun';
  const r = o.shadow.radius;
  lamp.target.position.set(...o.shadow.center);
  lamp.position
    .copy(lamp.target.position)
    .addScaledVector(new THREE.Vector3(...(sun.direction as Vec3)), 2 * r);
  // Software WebGL pays for every texel with CPU time: no shadow map there.
  lamp.castShadow = kit.accents;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.bias = -0.0005;
  lamp.shadow.normalBias = r / 1500;
  // `far` reaches the end of the long shadow on the ground, wherever the sun stands.
  Object.assign(lamp.shadow.camera, {
    left: -r,
    right: r,
    top: r,
    bottom: -r,
    near: r / 2,
    far: 8 * r,
  });
  // Post-processing draws the shadows with a camera that does not see the see-through hands.
  lamp.shadow.camera.layers.enableAll();
  scene.add(lamp, lamp.target);
  kit.keep({
    dispose: () => {
      lamp.dispose();
    },
  });

  const disc = kit.geometry(new THREE.CircleGeometry(o.ground, 64).rotateX(-Math.PI / 2));
  const eye = new THREE.Vector3();
  const moved = { value: 0 };
  let placed = false;
  // The app moved the camera to another place to stand (a resize, the reset button).
  scene.userData.stand = () => {
    placed = false;
  };
  const photo = kit.mesh(
    disc,
    kit.own(
      new THREE.ShaderMaterial({
        vertexShader: GROUND_VERTEX,
        fragmentShader: GROUND_FRAGMENT,
        uniforms: {
          sky: { value: place.sky },
          detail: { value: place.detail },
          eye: { value: eye },
          plain: { value: new THREE.Vector3(...(facts[place.id].ground as Vec3)) },
          tile: { value: GROUND[place.id].tile },
          moved,
          edge: { value: new THREE.Vector2(0.6 * o.ground, o.ground) },
        },
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
  photo.onBeforeRender = (_renderer, _scene, camera) => {
    const at = camera.position;
    if (!placed) {
      placed = true;
      eye.set(at.x, EYE, at.z);
    }
    const off = at.distanceTo(eye) / Math.hypot(eye.x, eye.z);
    moved.value = THREE.MathUtils.smoothstep(off, 0.06, 0.3);
  };
  const shadow = kit.own(new THREE.ShadowMaterial({ opacity: 1 - shade }));
  // From the first view the far end of a long shadow would fall on the photo's own houses.
  const reach = { value: o.shadow.reach ?? Math.max(8, 0.4 * r) };
  shadow.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { moved, reach });
    shader.vertexShader = shader.vertexShader.replace(
      'void main() {',
      'varying vec2 vGround;\nvoid main() {\n  vGround = position.xz;',
    );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        'varying vec2 vGround;\nuniform float moved;\nuniform float reach;\nvoid main() {',
      )
      .replace(
        '#include <tonemapping_fragment>',
        `gl_FragColor.a *= mix(1.0 - smoothstep(0.4 * reach, reach, length(vGround)), 1.0, moved);
        #include <tonemapping_fragment>`,
      );
  };
  const dark = kit.mesh(disc, shadow);
  dark.receiveShadow = true;
  photo.renderOrder = -2;
  dark.renderOrder = -1;
  for (const m of [photo, dark]) {
    m.name = 'place-ground';
    // Drawn on the photo as it is: no second tone curve, no contact shading, not the subject.
    m.userData.layer = LAYER.FX;
    m.userData.place = true;
  }
}
