import * as THREE from 'three';
import type { MATERIALS } from '../../gameplay/item';
import { GLASSWARE, LOOKS } from './looks';

type Look = (typeof MATERIALS)[number];

interface FinishSpec {
  readonly color: string;
  readonly look: Look;
  /** Glows in its own colour × this (a `light` look glows × 1). */
  readonly glow?: number;
  /** See-through looks: instead of the look's own opacity. */
  readonly opacity?: number;
  /** Clear lab glassware: a filter and a sheen pass on High (looks.ts GLASSWARE_LOOK). */
  readonly glassware?: boolean;
  /** Explicit roughness override (e.g. matte black blackout surfaces: roughness 1, no reflection). */
  readonly roughness?: number;
}

/**
 * The finishes props are drawn in besides their body (props/*): one shared palette, so the rooms
 * speak one material language. Trim is the station controls' trim (WorldRenderer); inlays are the
 * emblem's colours laid in the floor, without its glow.
 */
export const FINISHES = {
  trim: { color: '#25292e', look: 'plastic' },
  steel: { color: '#b4bcc4', look: 'metal' },
  'frame-dark': { color: '#3a424b', look: 'painted' },
  stone: { color: '#d6dadd', look: 'satin' },
  'worktop-epoxy': { color: '#2b3138', look: 'satin' },
  'worktop-white': { color: '#eef1f3', look: 'satin' },
  wood: { color: '#b08a5a', look: 'matte' },
  glass: { color: '#cfe8f0', look: 'glass', opacity: 0.35, glassware: true },
  'reagent-amber': { color: '#b8742a', look: 'glass', opacity: 0.6 },
  'specimen-fluid': { color: '#d9cf8f', look: 'glass', opacity: 0.5 },
  foliage: { color: '#4f8a4b', look: 'matte' },
  pot: { color: '#b5653a', look: 'matte' },
  'book-a': { color: '#7a3b2e', look: 'matte' },
  'book-b': { color: '#2e5a7a', look: 'matte' },
  'book-c': { color: '#c9a24a', look: 'matte' },
  'glow-cool': { color: '#eaf2fb', look: 'light' },
  'glow-warm': { color: '#ffd9a0', look: 'light' },
  // Phase U: the starship doors' seam and header light
  'glow-cyan': { color: '#8fe6ff', look: 'light' },
  // Phase U-3: the Physics deck's hull panels (their seams are the wall's own dark paint)
  hull: { color: '#eef2f5', look: 'satin' },
  // Phase U-4: the Chemistry module's accents, teal and amber
  amber: { color: '#e39a2d', look: 'satin' },
  'pipe-teal': { color: '#23867c', look: 'satin' },
  'inlay-teal': { color: '#3aa99b', look: 'satin' },
  // Phase U-5: the Biology greenhouse — light wood, moss, and its glazing (bright as the sky)
  'wood-light': { color: '#ead6b4', look: 'matte' },
  moss: { color: '#62a044', look: 'matte' },
  sky: { color: '#dfeaf2', look: 'light' },
  'emblem-cyan': { color: '#4fb3d9', look: 'satin', glow: 0.45 },
  // A whiteboard's face, lit under its board light (Phú 2026-11-30: the teacher's board clearly seen)
  'board-face': { color: '#f4f6f8', look: 'satin', glow: 0.45 },
  'emblem-pale': { color: '#cdeefa', look: 'light' },
  'emblem-warm': { color: '#ffb454', look: 'light' },
  'emblem-glow': { color: '#ffb454', look: 'glass', opacity: 0.25 },
  'inlay-cyan': { color: '#4fb3d9', look: 'satin' },
  'inlay-pale': { color: '#cdeefa', look: 'satin' },
  'inlay-warm': { color: '#ffb454', look: 'satin' },
  // UX2 lobby: the periodic table's f block
  'tile-f': { color: '#a596d6', look: 'satin' },
  // UX2 preparation: anodised aluminium (sign plates, frames, rails) beside stainless steel; linen
  // (coats, pillow, paper); the nitrile gloves' blue; black rubber (pedal, foot ring).
  aluminium: { color: '#c6ccd2', look: 'satin' },
  linen: { color: '#eceef0', look: 'matte' },
  'glove-blue': { color: '#5b8fd8', look: 'matte' },
  rubber: { color: '#2b2e32', look: 'rubber' },
  // UX3 doors: a leaf's vision panel (tinted safety glass, opaque: the scene behind a closed door
  // is not loaded), the clean areas' silicone seal line, the pictogram's blue, the warning yellow.
  'vision-glass': { color: '#4d6170', look: 'satin' },
  seal: { color: '#8e979f', look: 'rubber' },
  'sign-blue': { color: '#2f6fb3', look: 'satin' },
  'hazard-yellow': { color: '#f2c230', look: 'satin' },
  // UX3 rooms: the toilet seat's white plastic; the mirror's silvered glass (nearly opaque over its
  // light back plate: it reads as a mirror, never as a window); and tile grout.
  'seat-white': { color: '#f7f6f2', look: 'plastic' },
  mirror: { color: '#dfe8ec', look: 'glass', opacity: 0.85 },
  grout: { color: '#b9c1c6', look: 'matte' },
  // Phase G (High's fittings, dress/fittings.ts): the exit sign's lit green, the call point's red.
  'exit-green': { color: '#17a05a', look: 'light' },
  'alarm-red': { color: '#c42a2a', look: 'plastic' },
  // Phase V: the sky in the hub's clerestories and oculus, painted by the time of day (sky.ts).
  'outside-sky': { color: '#eaf2fb', look: 'light' },
  // Phase V-2: the hub's glass floor, faintly green as laminated glass is.
  // Biology's doors: a clear pane, and the leaves etched in it
  'pane-glass': { color: '#dcefe6', look: 'glass', opacity: 0.2 },
  'etched-glass': { color: '#f4faf5', look: 'glass', opacity: 0.55 },
  'floor-glass': { color: '#d6ecea', look: 'glass', opacity: 0.12 },
  // Phase N8b: the pilot apparatus (props/pilot.ts, props/circuit.ts) — turned brass, an unlit
  // display window, a meter's dial card, clear acrylic (a protractor), an unlit red LED.
  brass: { color: '#c9a24a', look: 'metal' },
  'display-dark': { color: '#161b1f', look: 'satin' },
  'dial-white': { color: '#f3f1ea', look: 'matte' },
  acrylic: { color: '#e4f0f5', look: 'glass', opacity: 0.4 },
  'led-red': { color: '#7a1a12', look: 'satin' },
  // The optics darkroom (Phú 2026-12-11, dress/darkroom.ts): navy acoustic fabric, matte black
  // velvet (the blackout curtain, the mural's ground), the six colours of white light's spectrum
  // lit (the cornice strip, the prism's fan, the benches' glow) and a green laser's beam.
  acoustic: { color: '#2b3b52', look: 'matte' },
  velvet: { color: '#0d0f13', look: 'matte' },
  'spectrum-red': { color: '#ff3b30', look: 'light' },
  'spectrum-orange': { color: '#ff8c1a', look: 'light' },
  'spectrum-yellow': { color: '#ffe03a', look: 'light' },
  'spectrum-green': { color: '#34d96a', look: 'light' },
  'spectrum-blue': { color: '#2f7bff', look: 'light' },
  'spectrum-violet': { color: '#8a4dff', look: 'light' },
  'laser-green': { color: '#5dff7a', look: 'light' },
  // Phase N11 (2026-12-13): the coming-soon portal, matte black all over (#05070a, roughness 1,
  // opaque, no reflection) but for its lit header sign: "hidden in black" (owner).
  blackout: { color: '#05070a', look: 'matte', roughness: 1 },
  // Its dim edge: a thin line round the doorway, the leaves' meeting groove and seams, so the black
  // front reads as a sealed door, not a hole in the wall (lead, 2026-12-13).
  'blackout-edge': { color: '#3a4552', look: 'matte', roughness: 1 },
  // Physics Gallery (N11, 2026-12-14): bright architectural cladding, dark base, and restrained LEDs.
  'gallery-white': { color: '#e8edf1', look: 'matte' },
  'gallery-graphite': { color: '#343b43', look: 'matte' },
  'gallery-joint': { color: '#68737d', look: 'matte' },
  'gallery-ice': { color: '#d8f1ff', look: 'light' },
  'gallery-amber': { color: '#f2a33a', look: 'light' },
  'gallery-electric': { color: '#34c6f4', look: 'light' },
  // Dynamics' zone colour (N11 phase 2a, 2026-12-14): its door outline, route stripe, shelf signs.
  'gallery-green': { color: '#3fbf7f', look: 'light' },
  // Energy & Momentum's zone colour (N11 phase 2b, 2026-12-15): door outline, route stripe, shelf signs.
  'gallery-orange': { color: '#e8892b', look: 'light' },
  // Optics' zone colour (N11 phase 2b, 2026-12-15): its door outline, route stripe, shelf signs.
  'gallery-violet': { color: '#8a5cf0', look: 'light' },
  // Fluids, Heat & Gases' zone colour (N11 phase 2b, 2026-12-15): its door outline, route stripe, shelf signs.
  'gallery-blue': { color: '#3b82f6', look: 'light' },
  // Oscillations & Waves' zone colour (N11 phase 3, 2026-12-15): its door outline, route stripe, shelf signs.
  'gallery-teal': { color: '#2bb5a8', look: 'light' },
  // Magnetism & Nuclear's zone colour (N11 phase 2b, 2026-12-15): door outline, stripe, shelf signs.
  'gallery-red': { color: '#d94848', look: 'light' },
  'gallery-display': { color: '#17232d', look: 'satin' },
} as const satisfies Record<string, FinishSpec>;

export type Finish = keyof typeof FINISHES;

/** Lit and see-through surfaces cast no shadow (as entity meshes in WorldRenderer). */
export const castsShadowIn = (look: Look) => look !== 'light' && look !== 'glass';

/**
 * The materials of props: one per finish, and one per colour and look for decor bodies (which,
 * unlike entities, share theirs: nothing glows on focus), each made on first use and shared by
 * every copy. Owned here and freed by `dispose()` (the renderer's lifetime).
 */
export class Palette {
  private readonly finishes = new Map<Finish, THREE.MeshStandardMaterial>();
  private readonly surfaces = new Map<string, THREE.MeshStandardMaterial>();

  finish(finish: Finish): THREE.MeshStandardMaterial {
    let material = this.finishes.get(finish);
    if (!material) {
      const spec: FinishSpec = FINISHES[finish];
      material = make(
        spec.color,
        spec.look,
        spec.glow,
        spec.opacity,
        spec.glassware,
        spec.roughness,
      );
      material.userData.finish = finish; // its High surface (surfaces.ts)
      this.finishes.set(finish, material);
    }
    return material;
  }

  /** An item's own colour and look, as its entity mesh has it (`light` glows in its colour). */
  surface(color: string, look: Look): THREE.MeshStandardMaterial {
    const key = `${color}:${look}`;
    let material = this.surfaces.get(key);
    if (!material) {
      material = make(color, look);
      material.userData.look = look; // its High surface (surfaces.ts)
      this.surfaces.set(key, material);
    }
    return material;
  }

  dispose(): void {
    for (const material of this.finishes.values()) material.dispose();
    for (const material of this.surfaces.values()) material.dispose();
    this.finishes.clear();
    this.surfaces.clear();
  }
}

function make(
  color: string,
  look: Look,
  glow = look === 'light' ? 1 : 0,
  opacity?: number,
  glassware = false,
  roughness?: number,
) {
  return new THREE.MeshStandardMaterial({
    color,
    ...LOOKS[look],
    ...(roughness !== undefined ? { roughness, metalness: 0, envMapIntensity: 0 } : {}),
    ...(glassware ? { name: GLASSWARE } : {}),
    ...(glow > 0 ? { emissive: color, emissiveIntensity: glow } : {}),
    ...(opacity === undefined ? {} : { opacity }),
    // See-through: no depth write, so what is inside (liquid in glass, the ball in its halo) shows.
    ...(look === 'glass' ? { depthWrite: false } : {}),
  });
}
