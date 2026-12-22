/**
 * Once a session, off the page's thread (#481): the studio light of every 3D view, and which card
 * draws it. Done on the page, each took it about 0.3 s, during which nothing moved.
 */
import * as THREE from 'three';
import { rendererString } from './gpuInfo.shared';
import { studioLight } from './studioLight';
import type { StudioMessage } from './studio';

const post = (message: StudioMessage, transfer: Transferable[] = []) => {
  self.postMessage(message, { transfer });
};

// The views' own context settings, so a laptop reports the card that really draws them.
const renderer = new THREE.WebGLRenderer({
  canvas: new OffscreenCanvas(1, 1),
  powerPreference: 'low-power',
});
const gl = renderer.getContext() as WebGL2RenderingContext;
post({
  kind: 'card',
  renderer: rendererString(gl),
  maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
});

const { texture } = studioLight(renderer);
const { __webglTexture: source } = renderer.properties.get(texture) as {
  __webglTexture: WebGLTexture;
};
const size = (texture.image as unknown as { width: number }[])[0]?.width ?? 0;
gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
const levels: Uint16Array<ArrayBuffer>[][] = [];
for (let level = 0; level < texture.mipmaps.length; level++) {
  const side = size >> level;
  levels.push(
    Array.from({ length: 6 }, (_, face) => {
      const pixels = new Uint16Array(side * side * 4);
      const target = gl.TEXTURE_CUBE_MAP_POSITIVE_X + face;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target, source, level);
      gl.readPixels(0, 0, side, side, gl.RGBA, gl.HALF_FLOAT, pixels);
      return pixels;
    }),
  );
}
// A driver that will not hand the light back: the page makes its own, as it did before.
if (!size || !levels.length || gl.getError() !== gl.NO_ERROR) post({ kind: 'light', levels: null });
else
  post(
    { kind: 'light', levels },
    levels.flat().map((pixels) => pixels.buffer),
  );
renderer.forceContextLoss();
