/** The studio's light as three.js reads it: made on a renderer, or put together from pixels. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { StudioPixels } from './studio';

/** Renders the studio and filters it for every roughness (three.js's PMREM: a cube with levels). */
export function studioLight(renderer: THREE.WebGLRenderer): THREE.WebGLCubeRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const target = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  return target;
}

/**
 * The same light from the pixels `studio.worker.ts` read back: the target three.js would have made
 * (its shaders read the size and the number of levels from it), filled instead of drawn.
 */
export function studioFromPixels(
  renderer: THREE.WebGLRenderer,
  levels: StudioPixels,
): THREE.WebGLCubeRenderTarget {
  const sides = levels.map((faces) => Math.sqrt((faces[0]?.length ?? 0) / 4));
  const target = new THREE.WebGLCubeRenderTarget(sides[0] ?? 0, {
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: false,
    type: THREE.HalfFloatType,
    colorSpace: THREE.LinearSRGBColorSpace,
    depthBuffer: false,
  });
  const { texture } = target;
  texture.mipmaps = sides.map((side) => ({ width: side, height: side })) as typeof texture.mipmaps;
  texture.isPMREMTexture = true;
  renderer.initRenderTarget(target);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const { __webglTexture: cube } = renderer.properties.get(texture) as {
    __webglTexture: WebGLTexture;
  };
  // three.js remembers the state it set: put back to its defaults before and after.
  renderer.resetState();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube);
  levels.forEach((faces, level) => {
    const side = sides[level] ?? 0;
    faces.forEach((pixels, face) => {
      const at = gl.TEXTURE_CUBE_MAP_POSITIVE_X + face;
      gl.texSubImage2D(at, level, 0, 0, side, side, gl.RGBA, gl.HALF_FLOAT, pixels);
    });
  });
  renderer.resetState();
  return target;
}
