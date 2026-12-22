import * as THREE from 'three';

/** What three keeps of a render target's or a texture's GL objects (WebGLProperties). */
interface GlTarget {
  __webglFramebuffer?: WebGLFramebuffer | WebGLFramebuffer[];
}
interface GlTexture {
  __webglTexture?: WebGLTexture;
}

/**
 * Depth-only shadow maps (N11, 2026-12-13; docs/phase-n11-perf.md). three r186 gives each PCF shadow
 * map a full RGBA8 colour texture beside the depth texture its shadows sample (WebGLShadowMap:
 * `new WebGLRenderTarget(w, h)`): never read, 16 MB per 2048² map, 64 MB per 4096² one — 64 MB at
 * Medium and 256 MB at High for the four key lights. Each time three has made a shadow
 * map's framebuffer, its colour texture is taken off it and shrunk to one texel, through three's own
 * state cache; the depth texture, what the shadows are, is not touched. Once per framebuffer: three
 * makes a new one when a map is resized (the preset's map size), and that one is stripped in turn.
 * VSM maps (which read their colour target) and point lights' cube maps are left as they are.
 *
 * Installed on the world renderer's WebGL renderer; returns the uninstall.
 */
export function depthOnlyShadows(renderer: THREE.WebGLRenderer): () => void {
  const shadowMap = renderer.shadowMap;
  const render = shadowMap.render.bind(shadowMap);
  const stripped = new WeakSet<WebGLFramebuffer>();
  shadowMap.render = (lights, scene, camera) => {
    render(lights, scene, camera);
    if (shadowMap.type !== THREE.PCFShadowMap) return;
    for (let i = 0; i < lights.length; i++) {
      const map = (lights[i] as Partial<THREE.SpotLight> | undefined)?.shadow?.map;
      if (map && (map as { isWebGLCubeRenderTarget?: boolean }).isWebGLCubeRenderTarget !== true) {
        strip(renderer, map, stripped);
      }
    }
  };
  return () => {
    shadowMap.render = render;
  };
}

/** `map`'s colour texture off its framebuffer and one texel big, if three has made it since. */
function strip(
  renderer: THREE.WebGLRenderer,
  map: THREE.RenderTarget,
  stripped: WeakSet<WebGLFramebuffer>,
): void {
  const framebuffer = (renderer.properties.get(map) as GlTarget).__webglFramebuffer;
  if (!framebuffer || Array.isArray(framebuffer) || stripped.has(framebuffer)) return;
  stripped.add(framebuffer);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const { state } = renderer;
  state.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
  gl.drawBuffers([gl.NONE]); // nothing written to colour: depth alone
  const colour = (renderer.properties.get(map.texture) as GlTexture).__webglTexture;
  if (colour) {
    state.bindTexture(gl.TEXTURE_2D, colour);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    state.unbindTexture();
  }
  // The framebuffer three had bound, bound again through three (its cache follows).
  renderer.setRenderTarget(
    renderer.getRenderTarget(),
    renderer.getActiveCubeFace(),
    renderer.getActiveMipmapLevel(),
  );
}
