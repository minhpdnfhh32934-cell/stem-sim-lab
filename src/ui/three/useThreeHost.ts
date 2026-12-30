/**
 * The host of a 3D view: one WebGL renderer (per quality tier), a perspective camera centred on
 * the canvas's safe area, orbit controls (no panning; damping that settles), studio environment
 * lighting, frames drawn on demand only, taps and double-taps turned into rays, arrow-key
 * orbiting, smooth camera moves, and a clean teardown. A lost GPU context is reported once and
 * never retried (the view shows its 2D picture).
 *
 * Rendering on demand: `request()` draws one frame; the frame asks for another only while the
 * camera is still moving (damping after a drag, a camera move in progress) — an idle view costs
 * nothing.
 *
 * Every scene goes on the same stage (`stage.ts`: backdrop, theme-dependent light, exposure) and
 * its objects on their render layers (`layers.ts`). On the High tier with a discrete GPU the
 * frames go through the post-processing chain (`postfx.ts`, loaded on demand); a guard turns its
 * costly parts off when animated frames are slow. Without a real WebGL renderer (tests) there is
 * no environment and no post-processing.
 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useT } from '@/app/i18n';
import { cancelFrame, requestFrame } from '@/perf/frames';
import { effectiveTier, loweredByApp, usePerfStore } from '@/perf/perfStore';
import type { QualityTier } from '@/perf/tiers';
import { prefersReducedMotion } from './availability';
import { orbitForKey, tweenCamera, type CameraPose, type Vec3 } from './camera';
import { NO_INSETS, type Insets } from './frame';
import { gpuClass, postFxOverride, rendererString, type GpuClass } from './gpuInfo';
import { sameInsets } from './insets';
import { applyHostViewportProjection } from './viewport';
import { assignLayers, seeAllLayers } from './layers';
import { createEnvironment, type Environment } from './lighting';
import { createTapTracker, ndcFromEvent } from './pick';
import type { PostFx } from './postfx';
import { PostFxGuard, disableTransmission, sceneWantsBloom } from './postfxSupport';
import type { Quality3D } from './quality3d';
import { isWebGLRenderer, type RendererFactory, type RendererLike } from './renderer';
import { StageKeeper, currentTheme } from './stage';
import { prepareStudio } from './studio';

/** Where the camera goes and how far it may zoom from there. */
export interface Placement extends CameraPose {
  min: number;
  max: number;
}

/** Duration of an animated camera move (ms; style guide: 700 ms, ease-in-out cubic). */
export const CAMERA_MOVE_MS = 700;

export interface ThreeHostOptions {
  createRenderer: RendererFactory;
  quality: Quality3D;
  /** Vertical field of view (degrees) of the whole virtual image. */
  fov: number;
  near?: number;
  far?: number;
  canvasClass: string;
  /** Controls over the canvas, measured now (the picture is centred in the rest). */
  insets?: () => Insets;
  /** The canvas or the controls over it changed size; `insetsChanged`: the safe area moved. */
  onLayout?: (host: ThreeHost, insetsChanged: boolean) => void;
  /** Orbit/zoom changed the camera; runs before the requested frame is drawn. */
  onCameraChange?: (host: ThreeHost) => void;
  /** The learner turned the view and it has come to rest (not for a zoom or a move by the app). */
  onTurned?: (host: ThreeHost) => void;
  /** The renderer could not start, or its GPU context was lost (never retried). */
  onFail: () => void;
  /** A tap (not a drag, not a pinch) on the canvas: the ray under the pointer. */
  onTap?: (ray: THREE.Raycaster, e: PointerEvent) => void;
  /** A double click / double tap on the canvas. */
  onDoubleTap?: (ray: THREE.Raycaster, e: MouseEvent) => void;
  /** After every frame drawn (labels follow the picture). */
  onFrame?: (host: ThreeHost) => void;
  /** Elements whose size changes re-measure the insets (in addition to the host). */
  observe?: () => Iterable<Element>;
  /**
   * Orbit limits from straight above (degrees from +y): a habitat on the ground uses [10, 85] so
   * the camera never goes under the ground. Default: free.
   */
  polarLimits?: readonly [number, number];
  /** The camera never goes below this height (world units), however it orbits or zooms. */
  floor?: number;
  /** Development builds: registers read-only test hooks; returns their cleanup. */
  debug?: (host: ThreeHost) => () => void;
}

/** What the host draws with now (debug hooks: end-to-end tests assert what ran). */
export interface QualityInEffect {
  tier: QualityTier;
  degraded: boolean;
  /** 'full' once the post-processing chain draws the frames. */
  postFx: 'none' | 'full';
  gpu: GpuClass;
}

type CompileAttempt = { scene: THREE.Scene; postfx: PostFx | null; version: number };

const PROGRAM_COMPILE_TIMEOUT_MS = 2_000;
const OLD_PICTURE_MS = 150;
/** Pixels per side once 3D was too slow (`perfStore.coarse`): half as many to fill. */
export const COARSE_PIXELS = 0.7;

/** Read-only hooks of the 3D views for end-to-end tests (dev builds only). */
declare global {
  interface Window {
    __simlab3d?: Record<string, unknown>;
  }
}

export class ThreeHost {
  readonly renderer: RendererLike;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly canvas: HTMLCanvasElement;
  readonly raycaster = new THREE.Raycaster();
  readonly quality: Quality3D;
  scene: THREE.Scene | null = null;
  /** Frames drawn so far. */
  frames = 0;
  private readonly el: HTMLElement;
  /** null: the studio's light is still being made (`studio.ts`); nothing is drawn before it. */
  private env: Environment | null = null;
  private readonly stage = new StageKeeper();
  private postfx: PostFx | null = null;
  /** What each scene's programs were compiled for: the chain, or null for the direct path. */
  private readonly compiled = new WeakMap<THREE.Scene, PostFx | null>();
  private compiling: CompileAttempt | null = null;
  private compileTimer: ReturnType<typeof setTimeout> | null = null;
  private sceneVersion = 0;
  private guard = new PostFxGuard();
  private readonly fov: number;
  private insets: Insets = NO_INSETS;
  private raf = 0;
  private tween: { from: CameraPose; to: Placement; start: number } | null = null;
  private readonly followedTarget = new THREE.Vector3();
  private readonly followDelta = new THREE.Vector3();
  private readonly followPlacement: Placement = {
    target: [0, 0, 0],
    position: [0, 0, 0],
    min: 5,
    max: 20,
  };
  private following = false;
  /** The learner is dragging the camera (orbit or pinch) right now. */
  private held = false;
  /** They turned it since it last came to rest. */
  private turning = false;
  private readonly cleanups: (() => void)[] = [];
  private disposed = false;
  private disposeScene: (() => void) | null = null;
  /** The scene set last has been drawn. */
  private drawn = false;
  /** Frees a scene that was never drawn, once the scene after it holds the programs they share. */
  private neverDrawn: (() => void) | null = null;
  /** Frees the scene before it, whose picture is still shown. */
  private replaced: (() => void) | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | undefined;
  private contextLost = false;
  private readonly opts: () => ThreeHostOptions;

  /** Throws when the renderer cannot start (no WebGL). */
  constructor(
    el: HTMLElement,
    opts: () => ThreeHostOptions,
    private readonly waiting = () => '',
  ) {
    const o = opts();
    this.el = el;
    this.opts = opts;
    this.quality = o.quality;
    this.fov = o.fov;
    this.renderer = o.createRenderer({
      antialias: o.quality.antialias,
      // A place's sun casts shadows on any real graphics card; without one nothing is drawn.
      shadows: o.quality.shadows || o.quality.accents,
    });
    this.canvas = this.renderer.domElement;
    this.renderer.localClippingEnabled = true;
    this.fitPixels();
    this.canvas.className = o.canvasClass;
    el.appendChild(this.canvas);
    // Studio lighting for every scene this renderer draws (none with a fake renderer).
    const light = () => {
      if (this.disposed || this.contextLost) return;
      this.env = o.quality.envMap
        ? createEnvironment(this.renderer)
        : { texture: null, dispose: () => undefined };
      this.request();
    };
    if (o.quality.envMap && isWebGLRenderer(this.renderer)) {
      void prepareStudio()
        .then(light)
        .catch(() => {
          this.opts().onFail();
        });
    } else light();
    this.camera = new THREE.PerspectiveCamera(o.fov, 1, o.near ?? 0.1, o.far ?? 400);
    // The camera draws every layer; picking rays test every layer (shells can be picked).
    seeAllLayers(this.camera);
    seeAllLayers(this.raycaster);
    this.insets = o.insets?.() ?? NO_INSETS;
    this.applyViewport();
    this.controls = new OrbitControls(this.camera, this.canvas);
    // Orbit and zoom only: the target stays on the subject, so the zoom limits keep the camera
    // outside it. Damping: a drag glides to a stop (the frames that settle it are requested).
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.14;
    if (o.polarLimits) {
      this.controls.minPolarAngle = THREE.MathUtils.degToRad(o.polarLimits[0]);
      this.controls.maxPolarAngle = THREE.MathUtils.degToRad(o.polarLimits[1]);
    }
    const onChange = () => {
      this.opts().onCameraChange?.(this);
      this.request();
    };
    const onStart = () => {
      this.held = true;
    };
    const onEnd = () => {
      this.held = false;
      this.request();
    };
    this.controls.addEventListener('change', onChange);
    this.controls.addEventListener('start', onStart);
    this.controls.addEventListener('end', onEnd);
    this.cleanups.push(() => {
      this.controls.removeEventListener('change', onChange);
      this.controls.removeEventListener('start', onStart);
      this.controls.removeEventListener('end', onEnd);
    });
    this.raycaster.params.Line = { threshold: 0.12 };
    this.listen();
    this.startPostFx();
  }

  /**
   * Loads the post-processing chain when the quality table asks for it and the renderer really
   * runs on a discrete GPU (the development override may force it for art probes).
   */
  private startPostFx(): void {
    const r = this.renderer;
    if (this.quality.postFx !== 'full' || !isWebGLRenderer(r)) return;
    const actual = gpuClass(rendererString(r.getContext()));
    if (postFxOverride() !== 'on' && actual !== 'discrete' && actual !== 'unknown') return;
    void import('./postfx').then(({ createPostFx }) => {
      if (this.disposed || this.contextLost) return;
      this.cancelCompilation();
      this.postfx = createPostFx(r, this.scene ?? new THREE.Scene(), this.camera, {
        width: this.width(),
        height: this.height(),
        pixelRatio: r.getPixelRatio(),
        theme: currentTheme(),
        samples: this.quality.msaaSamples,
      });
      if (this.scene) this.preparePostFx(this.scene);
      this.request();
    });
  }

  /** A new scene for the chain: its bounds (AO clip box and radius), theme and refraction. */
  private preparePostFx(scene: THREE.Scene): void {
    const fx = this.postfx;
    if (!fx) return;
    // The time between the pictures of two scenes is mostly the building of the second, not the
    // card's: a slider would turn the effects off for good.
    this.guard = new PostFxGuard();
    fx.setScene(scene);
    fx.setTheme(currentTheme());
    const box = new THREE.Box3();
    for (const o of scene.children) if (!o.userData.place) box.expandByObject(o);
    fx.setSubject(box);
    if (!fx.state.transmission) disableTransmission(scene);
  }

  /** The canvas at the element's size, with the tier's pixels (fewer once 3D was too slow). */
  private fitPixels(): void {
    const r = this.renderer;
    const ratio = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatioCap);
    r.setPixelRatio(usePerfStore.getState().coarse ? ratio * COARSE_PIXELS : ratio);
    r.setSize(this.width(), this.height());
    if (this.postfx && isWebGLRenderer(r)) {
      this.postfx.setSize(this.width(), this.height(), r.getPixelRatio());
    }
  }

  width(): number {
    return Math.max(1, this.el.clientWidth);
  }

  height(): number {
    return Math.max(1, this.el.clientHeight);
  }

  /** Controls over the canvas as last measured. */
  currentInsets(): Insets {
    return this.insets;
  }

  projectionFov(): number {
    return this.fov;
  }

  /** Draws a frame soon (once, however often it is asked before then). */
  request = (): void => {
    if (!this.raf && !this.disposed) this.raf = requestFrame(this.render);
  };

  /**
   * Shows a scene and owns it: `dispose` runs once the next scene is drawn, or with the host. Until
   * then the last picture, its labels and its compiled programs stay, so a slider that builds the
   * lesson's scene anew at every step does not blank the view (#481) — for `OLD_PICTURE_MS` at most:
   * an old picture must not stand next to new numbers while programs compile or a place loads.
   * `null`: the next scene is on its way, or there is none. A scene never drawn is freed as soon as
   * the next one is set.
   */
  setScene(scene: THREE.Scene | null, dispose?: () => void): void {
    if (this.disposed) {
      dispose?.();
      return;
    }
    this.cancelCompilation();
    if (this.drawn) {
      this.replaced = this.disposeScene;
      this.hideTimer = setTimeout(this.hide, OLD_PICTURE_MS);
    } else if (this.disposeScene) this.neverDrawn = this.disposeScene;
    this.disposeScene = dispose ?? null;
    this.drawn = false;
    if (this.frames === 0) this.hide();
    this.scene = scene;
    this.sceneVersion++;
    if (scene) {
      assignLayers(scene);
      this.stage.apply(scene, this.renderer, this.quality.envIntensity);
      this.preparePostFx(scene);
      if (this.neverDrawn) {
        this.askForPrograms();
        this.neverDrawn();
        this.neverDrawn = null;
      }
    }
    this.request();
  }

  /** Nothing of an earlier scene is shown any more, the names drawn over it included. */
  private readonly hide = (): void => {
    this.show(false);
    // A scene that took longer to build than the old picture stays has not asked for any yet.
    if (this.replaced) this.askForPrograms();
    this.freeReplaced();
  };

  /** The canvas and the page-drawn layers over it, not their element: that one holds the focus. */
  private show(on: boolean): void {
    for (const layer of this.el.children) {
      (layer as HTMLElement).style.visibility = on ? '' : 'hidden';
    }
    // The empty stage says that a picture is coming (ui.css).
    if (on) delete this.el.dataset.waiting;
    else this.el.dataset.waiting = this.waiting();
  }

  /**
   * Before a scene is freed: three.js deletes a program with the last scene that uses it, so the
   * scene set last asks for its own first, or a slider links them again at every step (#481).
   */
  private askForPrograms(): void {
    if (!this.scene || !this.env || this.contextLost) return;
    this.light(this.scene);
    void this.compile(this.scene, this.postfx).catch(() => undefined);
  }

  private freeReplaced(): void {
    clearTimeout(this.hideTimer);
    this.replaced?.();
    this.replaced = null;
  }

  /** The camera's pose now. */
  pose(): CameraPose {
    const p = this.camera.position;
    const t = this.controls.target;
    return { target: [t.x, t.y, t.z], position: [p.x, p.y, p.z] };
  }

  /** Unit direction from the target to the camera now. */
  direction(fallback: Vec3): Vec3 {
    const d = this.camera.position.clone().sub(this.controls.target);
    if (d.lengthSq() < 1e-12) return fallback;
    d.normalize();
    return [d.x, d.y, d.z];
  }

  /**
   * Moves the camera to a placement: at once, or (`animate`) smoothly over CAMERA_MOVE_MS —
   * always at once when the learner asked for reduced motion.
   */
  place(p: Placement, o: { animate?: boolean } = {}): void {
    const from = this.pose();
    // What is left of the last orbit's glide would turn the new pose as well: spend it first.
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
    if (!o.animate || prefersReducedMotion() || this.frames === 0) {
      this.tween = null;
      this.setPose(p);
      this.controls.minDistance = p.min;
      this.controls.maxDistance = p.max;
      // The floor's limit of the last view would lift this one; `render` sets its own again.
      if (this.opts().floor !== undefined) this.controls.maxPolarAngle = Math.PI;
      this.controls.update();
      this.request();
      return;
    }
    this.setPose(from);
    const d0 = this.camera.position.distanceTo(this.controls.target);
    const d1 = Math.hypot(
      p.position[0] - p.target[0],
      p.position[1] - p.target[1],
      p.position[2] - p.target[2],
    );
    // Limits wide enough for every step of the move (they tighten when it ends).
    this.controls.minDistance = Math.min(p.min, d0, d1);
    this.controls.maxDistance = Math.max(p.max, d0, d1);
    this.tween = { from, to: p, start: performance.now() };
    this.request();
  }

  /**
   * Keeps a world-space target centred without allocating per frame. The first placement uses the
   * regular camera helper; later updates translate the camera and target together, preserving the
   * learner's orbit and zoom.
   */
  follow(target: Vec3, offset: Vec3): void {
    if (!this.following) {
      const p = this.followPlacement;
      const distance = Math.hypot(offset[0], offset[1], offset[2]);
      p.target[0] = target[0];
      p.target[1] = target[1];
      p.target[2] = target[2];
      p.position[0] = target[0] + offset[0];
      p.position[1] = target[1] + offset[1];
      p.position[2] = target[2] + offset[2];
      p.min = distance * 0.65;
      p.max = distance * 1.8;
      this.place(p);
      this.following = true;
    } else {
      this.followDelta.set(target[0], target[1], target[2]).sub(this.followedTarget);
      if (this.followDelta.lengthSq() > 0) {
        this.controls.target.add(this.followDelta);
        this.camera.position.add(this.followDelta);
      }
    }
    this.followedTarget.set(target[0], target[1], target[2]);
  }

  /** Ends camera tracking before the normal overview framing is placed. */
  stopFollowing(): void {
    this.following = false;
  }

  /** True while an animated camera move is running. */
  moving(): boolean {
    return this.tween !== null;
  }

  /** True while the learner drags the camera (a view should not glide away under their hand). */
  dragging(): boolean {
    return this.held;
  }

  /** Re-measures the controls over the canvas; tells the view when the safe area moved. */
  relayout(): void {
    const next = this.opts().insets?.() ?? NO_INSETS;
    if (sameInsets(next, this.insets)) return;
    this.insets = next;
    this.applyViewport();
    this.opts().onLayout?.(this, true);
    this.request();
  }

  /** Read-only facts for the end-to-end test hooks. */
  info(): {
    geometries: number;
    textures: number;
    programs: number;
    calls: number;
    triangles: number;
    frames: number;
  } {
    const i = this.renderer.info;
    return {
      geometries: i.memory.geometries,
      textures: i.memory.textures,
      programs: i.programs?.length ?? 0,
      calls: i.render.calls,
      triangles: i.render.triangles,
      frames: this.frames,
    };
  }

  /** Quality tier in effect, and whether the app lowered it by itself (overload). */
  static tierInEffect(): { tier: QualityTier; degraded: boolean } {
    const perf = usePerfStore.getState();
    return { tier: effectiveTier(perf), degraded: loweredByApp(perf) };
  }

  /** The tier in effect plus what this host draws with (post-processing, GPU class). */
  qualityInEffect(): QualityInEffect {
    return {
      ...ThreeHost.tierInEffect(),
      postFx: this.postfx ? 'full' : 'none',
      gpu: this.quality.gpu,
    };
  }

  /** The post-processing parts still running (null without the chain). */
  postFxState(): { ao: boolean; bloom: boolean; transmission: boolean } | null {
    return this.postfx ? { ...this.postfx.state } : null;
  }

  /** Registers a test hook as `window.__simlab3d[key]`; returns its removal. */
  static registerDebug(key: string, hook: object): () => void {
    const all = (window.__simlab3d ??= {});
    all[key] = hook;
    return () => {
      const all = window.__simlab3d;
      if (all?.[key] === hook) Reflect.deleteProperty(all, key);
    };
  }

  dispose(): void {
    this.disposed = true;
    this.cancelCompilation();
    if (this.raf) cancelFrame(this.raf);
    this.raf = 0;
    for (const c of this.cleanups.splice(0)) c();
    this.freeReplaced();
    this.neverDrawn?.();
    this.neverDrawn = null;
    this.disposeScene?.();
    this.disposeScene = null;
    this.controls.dispose();
    this.postfx?.dispose();
    this.postfx = null;
    this.stage.dispose();
    this.env?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.canvas.remove();
    delete this.el.dataset.waiting;
    this.scene = null;
  }

  private setPose(p: CameraPose): void {
    this.controls.target.set(...p.target);
    this.camera.position.set(...p.position);
    this.camera.lookAt(this.controls.target);
  }

  private applyViewport(): void {
    applyHostViewportProjection(this.camera, this);
  }

  private readonly render = (): void => {
    this.raf = 0;
    if (this.disposed || this.contextLost || !this.env) return;
    const scene = this.scene;
    let fx = this.postfx;
    if (scene) {
      this.light(scene);
      if (!this.preparePrograms(scene, fx)) {
        // The chain came after this scene's first picture: drawn without it until it can be used.
        if (!this.drawn) return;
        fx = null;
      }
    }
    const tw = this.tween;
    if (tw) {
      const u = (performance.now() - tw.start) / CAMERA_MOVE_MS;
      this.setPose(tweenCamera(tw.from, tw.to, u));
      if (u >= 1) {
        this.tween = null;
        this.controls.minDistance = tw.to.min;
        this.controls.maxDistance = tw.to.max;
      }
      this.request();
    }
    const floor = this.opts().floor;
    if (floor !== undefined) {
      const c = this.controls;
      const down = (floor - c.target.y) / this.camera.position.distanceTo(c.target);
      c.maxPolarAngle = Math.acos(THREE.MathUtils.clamp(down, -1, 1));
    }
    // Damping: keeps gliding (and asking for frames through 'change') until it settles.
    if (this.controls.update()) this.turning = !tw;
    else if (this.turning && !this.held) {
      this.turning = false;
      this.opts().onTurned?.(this);
    }
    if (!scene) return;
    if (fx) {
      // Parts may have turned see-through since the last frame (fades): keep them out of AO.
      assignLayers(scene);
      fx.setHighlight(sceneWantsBloom(scene));
      fx.render();
      this.watchPostFx(scene, fx);
    } else {
      this.renderer.render(scene, this.camera);
    }
    if (this.canvas.style.visibility) this.show(true);
    this.frames++;
    this.drawn = true;
    // Before the labels are laid out: those of the old scene would push the new ones away.
    this.freeReplaced();
    this.opts().onFrame?.(this);
  };

  /**
   * Holds the first draw until the scene and, when present, its post-processing programs compile.
   * A scene that needs no new program is drawn in this beat: a slider builds one at every step,
   * and one that waited for the next beat was replaced before it was ever drawn.
   */
  private preparePrograms(scene: THREE.Scene, fx: PostFx | null): boolean {
    if (this.compiled.get(scene) === fx || (!fx && !this.renderer.compileAsync)) return true;
    if (
      this.compiling?.scene === scene &&
      this.compiling.postfx === fx &&
      this.compiling.version === this.sceneVersion
    ) {
      return false;
    }

    const attempt = { scene, postfx: fx, version: this.sceneVersion };
    this.compiling = attempt;
    const finish = () => {
      if (!this.isCurrentCompilation(attempt)) return;
      this.clearCompileTimer();
      this.compiling = null;
      this.compiled.set(scene, fx);
      this.request();
    };
    this.compileTimer = setTimeout(finish, PROGRAM_COMPILE_TIMEOUT_MS);
    const programs = () => (this.renderer.info.programs ?? []) as { isReady(): boolean }[];
    const known = programs().length;
    void this.compile(scene, fx).then(finish, finish);
    // The chain asks for all of its programs at once too (`PostFx.compileAsync`).
    if (!known || programs().length > known || !programs().every((p) => p.isReady())) return false;
    this.cancelCompilation();
    this.compiled.set(scene, fx);
    return true;
  }

  /** Asks for every program of the scene before it returns; they are linked when it resolves. */
  private compile(scene: THREE.Scene, fx: PostFx | null): Promise<unknown> {
    try {
      const asked = fx ? fx.compileAsync() : this.renderer.compileAsync?.(scene, this.camera);
      return Promise.resolve(asked);
    } catch {
      // Compiled at the first draw instead.
      return Promise.resolve();
    }
  }

  /** A place lights its scene with its own photo's light (`enterPlace`), else the studio. */
  private light(scene: THREE.Scene): void {
    scene.environment =
      (scene.userData.environment as THREE.Texture | undefined) ?? this.env?.texture ?? null;
  }

  private isCurrentCompilation(attempt: CompileAttempt): boolean {
    return (
      !this.disposed &&
      !this.contextLost &&
      this.compiling === attempt &&
      this.scene === attempt.scene &&
      this.postfx === attempt.postfx &&
      this.sceneVersion === attempt.version
    );
  }

  private clearCompileTimer(): void {
    if (this.compileTimer === null) return;
    clearTimeout(this.compileTimer);
    this.compileTimer = null;
  }

  private cancelCompilation(): void {
    this.clearCompileTimer();
    this.compiling = null;
  }

  /** Slow animated frames turn off one costly part at a time (visual only, never a number). */
  private watchPostFx(scene: THREE.Scene, fx: PostFx): void {
    if (!this.guard.frame(performance.now())) return;
    const off = fx.degrade();
    if (off === 'transmission') disableTransmission(scene);
    // One line for whoever looks at the console; the learner sees no notice (nothing they read
    // changed).
    // eslint-disable-next-line no-console
    if (off) console.debug(`[3d] post-processing: ${off} turned off (slow frames)`);
  }

  private listen(): void {
    const canvas = this.canvas;
    const tap = createTapTracker();
    const ndc = new THREE.Vector2();
    const rayFor = (e: { clientX: number; clientY: number }) => {
      ndcFromEvent(e, canvas, ndc);
      this.camera.updateMatrixWorld();
      this.raycaster.setFromCamera(ndc, this.camera);
      return this.raycaster;
    };
    const onDown = (e: PointerEvent) => {
      tap.down(e);
    };
    const onCancel = (e: PointerEvent) => {
      tap.cancel(e);
    };
    const onUp = (e: PointerEvent) => {
      if (!tap.up(e)) return;
      const cb = this.opts().onTap;
      if (cb && this.drawn) cb(rayFor(e), e);
    };
    const onDouble = (e: MouseEvent) => {
      const cb = this.opts().onDoubleTap;
      if (cb && this.drawn) cb(rayFor(e), e);
    };
    // Keyboard users orbit with the arrow keys (the host element takes the focus).
    const onKey = (e: KeyboardEvent) => {
      const step = orbitForKey(e.key);
      if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      if (step.left) this.controls.rotateLeft(step.left);
      if (step.up) this.controls.rotateUp(step.up);
      this.request();
    };
    // A lost GPU context (driver reset) never retries: the 2D view takes over.
    const onLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.cancelCompilation();
      this.postfx?.dispose();
      this.postfx = null;
      this.opts().onFail();
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    canvas.addEventListener('dblclick', onDouble);
    canvas.addEventListener('webglcontextlost', onLost);
    this.el.addEventListener('keydown', onKey);
    this.cleanups.push(() => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('dblclick', onDouble);
      canvas.removeEventListener('webglcontextlost', onLost);
      this.el.removeEventListener('keydown', onKey);
    });

    this.cleanups.push(
      usePerfStore.subscribe((s, before) => {
        if (s.coarse === before.coarse) return;
        this.fitPixels();
        if (!this.drawn) return;
        // At once: a resized canvas is empty until it is drawn.
        cancelFrame(this.raf);
        this.render();
      }),
    );

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      this.fitPixels();
      const next = this.opts().insets?.() ?? NO_INSETS;
      const changed = !sameInsets(next, this.insets);
      this.insets = next;
      this.applyViewport();
      this.opts().onLayout?.(this, changed);
      this.request();
    });
    ro.observe(this.el);
    for (const e of this.opts().observe?.() ?? []) ro.observe(e);
    this.cleanups.push(() => {
      ro.disconnect();
    });
  }
}

/**
 * Creates the view's `ThreeHost` in `hostRef`'s element and frees it on unmount, or when
 * `quality.tier`, `createRenderer` or `key` change (a new renderer). Callbacks in `options` may
 * change on every render (the latest ones are used). A renderer that cannot start calls
 * `onFail` and leaves the ref empty.
 */
export function useThreeHost(
  hostRef: RefObject<HTMLElement | null>,
  options: ThreeHostOptions,
  key = '',
): RefObject<ThreeHost | null> {
  const ref = useRef<ThreeHost | null>(null);
  const opts = useRef(options);
  const waiting = useT()('stage.loading');
  const waitingRef = useRef(waiting);
  useLayoutEffect(() => {
    opts.current = options;
    waitingRef.current = waiting;
  });
  const { createRenderer } = options;
  const tier = options.quality.tier;
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let host: ThreeHost;
    try {
      host = new ThreeHost(
        el,
        () => opts.current,
        () => waitingRef.current,
      );
    } catch {
      opts.current.onFail();
      return;
    }
    ref.current = host;
    const undebug = import.meta.env.DEV ? opts.current.debug?.(host) : undefined;
    return () => {
      undebug?.();
      if (ref.current === host) ref.current = null;
      host.dispose();
    };
  }, [hostRef, createRenderer, tier, key]);
  return ref;
}
