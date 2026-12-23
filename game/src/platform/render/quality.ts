import type { GraphicsQuality } from '../../persistence/settings';
import { LIGHT_SLOTS } from '../../world/lighting';
import { INTEGRATED_GPU } from './qualityWatch';

/**
 * What each graphics quality preset turns on — the one place that says so; WorldRenderer applies
 * it. Both apply to scenes with enhanced lighting (every world scene since phase UX1); basic
 * scenes look the same under every preset.
 */
export interface QualityConfig {
  /**
   * Each room lit by its own fixtures (world/lighting.ts, phase UX2): a key spot with shadows and
   * fills. Without it one light over the scene, as before UX2: the cheap model, about twice as
   * fast on a software renderer (24 against 11 fps in the Physics Lab under SwiftShader), and the
   * default there (WorldRenderer).
   */
  roomLights: boolean;
  /** Each room's key light casts shadows (one 1024² map per lit room, phase UX2). */
  shadows: boolean;
  /**
   * Image-based light from a generated room (three's RoomEnvironment, prefiltered once): metals
   * and glossy surfaces reflect a soft room instead of only the lights. 0: none. The hemisphere
   * light gives way in proportion (`HEMISPHERE_GIVES_WAY` in WorldRenderer), so the room is not
   * lit twice: High keeps Medium's brightness.
   */
  environment: number;
  /**
   * The most device pixels drawn per CSS pixel, under the config's own cap
   * (`graphics.maxPixelRatio`, 2). Low draws one: on a 1.5–2× laptop screen that is a half to a
   * quarter of the pixels to shade, the largest cut an integrated GPU can take; Medium 1.5 (on a 2×
   * screen, 56 % of the pixels; Phú 2026-11-10); the HUD and menus stay sharp (they are HTML).
   * Every scene, basic or enhanced.
   */
  maxPixelRatio: number;
  /**
   * The anisotropic filtering floor of every texture the renderer draws (render-quality audit
   * F3): a texture gets max(its own value, this), never less than it had; three caps it at the
   * GPU's own maximum when it uploads. A filter, not a pass: Low's one change of cost.
   */
  anisotropy: number;
  /** The key lights' shadow maps (px a side; audit F7). Each key slot keeps one: 4 × size² × ~8 B. */
  shadowMapSize: number;
  /**
   * Live station screens' texels per metre (audit F2; a status screen 1.2× this). They repaint and
   * re-upload with their mipmaps 10 times a second while a run goes: Low keeps the 640 of before,
   * its cost unchanged (review HIGH-2); labels, ruler and tape are drawn once, at F2's density.
   */
  screenPxPerM: number;
  /**
   * Clear glassware drawn as a near-clear filter plus a sheen pass (audit F4; finishes.ts), and
   * liquids' sheen pass (F13): one more draw per glassware mesh. Off: the 35 % paint of before.
   */
  sheen: boolean;
  /**
   * Reflective materials (metal, glass and liquid sheen) get the room light as their own
   * environment map at this intensity, and metal turns fully metallic (audit F5, F6); the walls
   * keep `environment`. 0: none (a full metal without one renders black).
   */
  reflections: number;
  /**
   * The soft shade along walls, in corners and round furniture (roomShade.ts, #481), 0–1. High has it
   * from its ambient occlusion pass (`post`): 0 there.
   */
  roomShade: number;
  /**
   * Light thrown back by floor and ceiling onto the upper walls (roomShade.ts, #481): under the room
   * lights they were nearly black above the lamps' cones. None at Low, whose sun lights them.
   */
  roomBounce: number;
  /**
   * Mirrors' reflections (Phase H-1): their render target as a share of the drawing buffer's size
   * (one more render of what the mirror sees while it is in view and near). 0: none, the glass
   * alone (Low: no new pass).
   */
  mirrorScale: number;
  /**
   * The most times a second a shadow map is drawn while what it shows moves (shadowCache.ts:
   * otherwise only when something changed). Medium: 30 — a moving dial or ball redraws the whole
   * room's shadows, the heaviest load a laptop CPU met there (Phú 2026-11-10). Infinity: every frame.
   */
  shadowRateHz: number;
  /**
   * How far the key lights' shadow edges are blurred (three's `shadow.radius` on the PCF map: 1 is
   * three's default, a hard edge). High's larger maps take a wider blur, a penumbra like a real
   * lamp's (4: three's five taps).
   */
  shadowRadius: number;
  /**
   * The post-processing chain (Phase G, `render/post.ts`, its own chunk loaded only for it):
   * ambient occlusion where things meet, bloom on what glows, MSAA on its target, tone mapping in
   * the last pass. Off: the canvas drawn directly, as before.
   */
  post: boolean;
  /**
   * Reflections of the room the player stands in, captured from it once (a cube camera at its
   * middle, prefiltered) instead of the generated room: steel and glass show the lab they are in.
   */
  roomReflections: boolean;
  /**
   * Real surfaces (Phase G-2, `render/surfaces.ts`): photographed CC0 materials laid in world space
   * on floors, walls, ceilings, furniture and props, loaded only for it.
   */
  surfaces: boolean;
  /**
   * Model detail (Phase G-3, `render/detail.ts`): bevelled boxes and twice the segments of round
   * parts, laid over every model as it is drawn; same sizes and places.
   */
  modelDetail: boolean;
  /**
   * The city under a glass floor (Phase V-2, render/city): none (the floor as it was, Low),
   * a simple city of plain buildings (Medium), or the full one (High), in detail near the tower.
   */
  city: 'none' | 'simple' | 'full';
  /**
   * The room's colour grade on the WebGL picture (Phase Max; postLook.ts `grade`): white balance, saturation and contrast by room and daylight, eased across a
   * door. A pass only while it differs from neutral: none in a neutral lab.
   */
  grade: boolean;
  /**
   * GTAO's samples a pixel (three's default 16: 3 directions × 6 steps). Max 24 (3 × 8): smoother
   * contact shading where things meet, for a little more of the pass.
   */
  aoSamples: number;
  /**
   * People's hair and clothes follow their bodies (Phase Max; render/body/motion.ts): pushed back
   * by the air as they walk, lagging a start and settling after a stop. A shader change per body.
   */
  motion: boolean;
  /**
   * Glass that bends what is behind it and particles soft where they meet a surface (Phase Max;
   * effectsPass.ts): one pass after the ambient occlusion, reading its depth. Needs `post`.
   */
  effects: boolean;
  /**
   * Liquid surfaces in detail (High; ContainerView.ts liquidSurface): the meniscus's bright rim
   * at the glass, ripples from a stream or a drop. A define on each surface's reflection pass.
   */
  liquids: boolean;
  /**
   * The lights-on show as a lab's door opens onto its dark room (owner, 2026-12-10; lightShow.ts),
   * under WebGL. It needs `roomLights` (it dims and relights the room's own lights) and `post`:
   * its LED lines carry their halo in their own shader, and the chain's bloom spreads their
   * brightest parts (over its threshold), at no extra pass (owner, 2026-12-13: High, uncut).
   */
  lightShow: boolean;
}

/**
 * Measured (P3.5): the room light costs ~0.7 ms a frame on an RTX 5070 Laptop GPU but triples
 * the frame under SwiftShader, and its gain is subtle (steel and brass reflect a soft room): High
 * only. Low drops the shadow passes (one per lit room since phase UX2), the room lights (three
 * lights instead of eleven: quality.test.ts) and the extra pixels of a high-DPI screen.
 * Presentation only: no preset reaches the simulation (quality.test.ts).
 *
 * Render-quality audit (docs/render-quality-audit.md §5, §12): Low stays cost-neutral — no new
 * draw, pass or map, only the texture filter, and live screens keep their old texel density;
 * Medium adds contact shadows; High alone has the glassware filter and sheen, reflections and
 * 2048² shadow maps (~128 MiB for the four key slots, against ~32 MiB at 1024²). Medium keeps the
 * glass paint: without an environment map a sheen pass catches only the spot lights' glints, so
 * a filter there left glass nearly invisible for one more draw each (review MED-1; turning
 * `sheen` on for Medium is one value, for the user's eyes). The look values (sheen, reflection
 * intensity, metalness) are starting points for the user's eyes, not tuned results.
 */
/** Live screens' texels per metre from Medium up (audit F2: sharp from about 1 m, native). */
const SCREEN_PX_PER_M = 1600;

/**
 * The levels were renamed on 2026-11-18 (Phú): Medium is the former High, High the former Ultra
 * (Phase G); the former Medium is gone. On 2026-12-14 (owner) the level above High (the former
 * Max, then Ultra) was removed: High is the top. Comments and documents written before then name
 * the levels as they were.
 */
export const QUALITY: Record<GraphicsQuality, QualityConfig> = {
  low: {
    roomLights: false,
    shadows: false,
    environment: 0,
    maxPixelRatio: 1,
    shadowRateHz: Infinity, // (no shadows)
    anisotropy: 4,
    shadowMapSize: 1024,
    screenPxPerM: 640, // as before F2
    sheen: false,
    reflections: 0,
    roomShade: 1,
    roomBounce: 0,
    mirrorScale: 0,
    shadowRadius: 1,
    post: false,
    roomReflections: false,
    surfaces: false,
    modelDetail: false,
    city: 'none',
    grade: false,
    aoSamples: 16,
    motion: false,
    effects: false,
    liquids: false,
    lightShow: false,
  },
  // The former High (renamed 2026-11-18, Phú).
  medium: {
    roomLights: true,
    shadows: true,
    // environment was 0.25: it veiled distant contrast
    environment: 0.08,
    // 2026-12-13 (N11): Phase V's caps for the default preset (docs/phase-v-report.md §9.1),
    // lost when the levels were renamed on 2026-11-18: on a 2× screen 56 % of the pixels, and a
    // moving dial or ball redraws the room's shadows at most 30 times a second.
    maxPixelRatio: 1.5,
    shadowRateHz: 30,
    anisotropy: 16,
    shadowMapSize: 2048,
    screenPxPerM: SCREEN_PX_PER_M,
    sheen: true,
    reflections: 1,
    roomShade: 0.7,
    roomBounce: 0.9,
    mirrorScale: 1,
    shadowRadius: 1,
    post: false,
    roomReflections: false,
    surfaces: false,
    modelDetail: false,
    city: 'simple',
    grade: false,
    aoSamples: 16,
    motion: false,
    effects: false,
    liquids: false,
    lightShow: false, // no bloom pass (post): its lines would not bloom as at High
  },
  // Phase G (docs/phase-g-ultra-contract.md, "Ultra" there): Medium's look and more, for the
  // reference GPU (RTX 5070 Laptop, 60 fps or more). Chosen only by the player, after its dialog;
  // never by default. Ultra until 2026-11-18, when Phú renamed it High; the top level since 2026-12-14.
  high: {
    roomLights: true,
    shadows: true,
    environment: 0.08,
    maxPixelRatio: Infinity,
    shadowRateHz: Infinity,
    anisotropy: 16,
    shadowMapSize: 4096,
    screenPxPerM: SCREEN_PX_PER_M,
    sheen: true,
    reflections: 1,
    roomShade: 0,
    roomBounce: 1.2,
    mirrorScale: 1,
    shadowRadius: 4,
    post: true,
    roomReflections: true,
    // SimLab does not ship their 107 MB (public/ultra, scripts/game/build.mjs).
    surfaces: import.meta.env.VITE_SIMLAB_EMBED !== '1',
    modelDetail: true,
    city: 'full',
    // 2026-12-14 (owner, N11): the room's colour grade, hair and clothes that move, glass that
    // bends light, soft particles, liquids in detail and 24 AO samples; Ultra, which had the wear
    // textures on top, was removed the same day (docs/phase-n11-perf.md, "Ultra removed").
    grade: true,
    aoSamples: 24,
    motion: true,
    effects: true,
    liquids: true,
    lightShow: true, // the show, uncut: the same bloom (owner, 2026-12-13)
  },
};

/**
 * How many of the room light pool's slots draw (roomLights.ts): key spots, how many of those cast
 * shadows, and the other spots. Every lit material loops over the drawn spots for every pixel and
 * samples every shadowed one's map, dark slots too.
 */
export interface LightBudget {
  readonly key: number;
  readonly shadowed: number;
  readonly other: number;
}

/** The whole pool (world/lighting.ts LIGHT_SLOTS): 4 shadowed keys and 8 other spots. */
export const FULL_LIGHTS: LightBudget = {
  key: LIGHT_SLOTS.key,
  shadowed: LIGHT_SLOTS.key,
  other: LIGHT_SLOTS.other,
};

/**
 * Medium on processor graphics (N11 Tier 2, 2026-12-13; docs/phase-n11-perf.md): the lights were
 * two thirds of the Radeon 610M's GPU frame there (12 spots and 4 shadow lookups a pixel: 17.9 ms,
 * against 5.8 ms with Low's three lights). Two keys, the first (the player's room's) alone casting,
 * and six other spots: every lab's own lights still fit (Chemistry 1 + 6, Biology with its annex
 * and the Physics wing 2 + 6), so a lab looks as lit as before but for the shadows of a second
 * room's key; a neighbour seen through an open door may lose some of its fills.
 */
export const LITE_LIGHTS: LightBudget = { key: 2, shadowed: 1, other: 6 };

/**
 * The room lights' budget for `quality` on the GPU named `gpuName`: lite at Medium on processor
 * graphics (qualityWatch.ts INTEGRATED_GPU; not a software renderer, whose tests keep Medium's
 * look), else the whole pool. `prefer` (the developer preference `simlab.dev.lightBudget`) forces
 * either.
 */
export function lightBudget(
  quality: GraphicsQuality,
  gpuName: string,
  prefer: string | null = null,
): LightBudget {
  if (prefer === 'lite') return LITE_LIGHTS;
  if (prefer === 'full') return FULL_LIGHTS;
  return quality === 'medium' && INTEGRATED_GPU.test(gpuName) ? LITE_LIGHTS : FULL_LIGHTS;
}
