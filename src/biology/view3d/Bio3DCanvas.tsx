/**
 * The 3D canvas of a biology lesson (every lesson but mitosis, which has its own view): one
 * WebGL renderer per quality tier, studio lighting, page-drawn labels (CSS2D), an orbit camera
 * that keeps the subject in the space the controls leave free, frames drawn on demand only
 * (orbit, a new model, a new moment, a resize) or every frame while the lesson animates (then
 * frame times feed the overload ladder). A scene may offer named framings (a close-up: `view`)
 * and name callouts with leader lines (`callouts`, the page's label layer). A lost GPU context
 * hands the lesson to its 2D picture; everything is freed on unmount.
 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { effectiveTier, usePerfStore, useTierConfig } from '@/perf/perfStore';
import type { QualityTier } from '@/perf/tiers';
import type { LookPreset } from '@/ui/three/lighting';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { GROUND_POLAR_LIMITS, VIEW_FOV } from '@/ui/three/camera';
import {
  DEFAULT_VIEW,
  NO_INSETS,
  addInsets,
  fitPoints,
  fitPointsDistance,
  fitSphereDistance,
  fitStanding,
  pointsInView,
} from '@/ui/three/frame';
import { declutterLayer } from '@/ui/three/labelDeclutter';
import { measureInsets } from '@/ui/three/insets';
import { LabelLayer, type LabelItem } from '@/ui/three/labelLayer';
import { LABEL_EDGE, type Rect } from '@/ui/three/labels';
import { useFrameLoop } from '@/ui/three/loop';
import { quality3d } from '@/ui/three/quality3d';
import { webglRenderer, type RendererFactory } from '@/ui/three/renderer';
import { ThreeHost, useThreeHost, type QualityInEffect } from '@/ui/three/useThreeHost';
import { SceneKit, type Bio3DCameraMode, type Bio3DScene, type SceneFrame, type Vec3 } from './kit';
import { useBio3DHealth, type Bio3DLesson } from './prefs';

export type { Bio3DCameraMode } from './kit';

/** Vertical field of view (degrees) of a real place: wide, as someone standing there sees it. */
const STANDING_FOV = 50;

/** Read-only hook for end-to-end tests (dev builds only). */
export interface Bio3DDebug {
  lesson: Bio3DLesson;
  info(): { calls: number; triangles: number; geometries: number; textures: number };
  /** Page rectangle the subject's bounding sphere is drawn in. */
  subjectRect(): { left: number; top: number; right: number; bottom: number } | null;
  /** Number of frames drawn so far. */
  frames(): number;
  /**
   * True while an animated camera move (a framing glide) is running. The camera only moves when
   * a frame is drawn, so on a slow machine two reads of `project` can agree mid-glide.
   */
  moving(): boolean;
  /** Quality tier in effect and what the host draws with (post-processing, GPU class). */
  quality(): QualityInEffect;
  /** What the scene draws now (its own `state()`), or null. */
  state(): unknown;
  /** Page point (CSS px) of a world point, or null when no scene is drawn. */
  project(p: Vec3): [number, number] | null;
  /** Ids of the name callouts drawn now. */
  callouts(): string[];
}

export interface Bio3DFollowCamera {
  /** Fills a reusable point with the followed body's world position. */
  readTarget: (out: Vec3) => boolean;
  /** Fixed camera offset in world units when following begins. */
  offset: Vec3;
}

declare global {
  interface Window {
    __simlabBio3d?: Bio3DDebug;
  }
}

export interface Bio3DCanvasProps {
  lesson: Bio3DLesson;
  /** Builds the scene from the lesson's model; called again when `buildKey` changes. */
  build: (kit: SceneKit) => Bio3DScene;
  buildKey: string;
  /** Accessible description of the picture (what it shows now). */
  label: string;
  /** The lesson's time (s): the scene is moved there, not rebuilt. */
  time?: number;
  /**
   * The exact time while the lesson plays, read every frame, so the page need not render for each
   * one; undefined when it stands (`time` is exact then).
   */
  clock?: (() => number) | undefined;
  /**
   * Changes with every new frame of the lesson's engine: the scene is moved again even at the same
   * time (a paused run whose parameter changed, #402).
   */
  frame?: number;
  /** Illustrative motion runs (scene.tick every frame). */
  running?: boolean;
  /** Optional follow camera; other biology and physics views keep their overview framing. */
  cameraMode?: Bio3DCameraMode;
  followCamera?: Bio3DFollowCamera;
  viewDir?: Vec3;
  /**
   * The scene is a real place: the camera stands this high (world units) with a wide view, and
   * never goes under the ground.
   */
  eye?: number | undefined;
  /** Width / height of the subject (for counting a corner control from the top or the side). */
  aspect?: number;
  /** Incremented to frame the subject again from the default direction. */
  resetNonce?: number;
  /** HUD whose `data-inset` children cover the canvas edges. */
  hudRef?: RefObject<HTMLElement | null>;
  createRenderer?: RendererFactory;
  /** Light preset of the scene (habitats: outdoor sky and sun). */
  look?: LookPreset;
  /** A tap on the picture: the scene's id of what it hit (`Bio3DScene.pick`), or null. */
  onPick?: (id: string | null) => void;
  /** The picked part's id (the scene marks it). */
  selected?: string | null;
  /** The scene's named framing to show (`Bio3DScene.frames`); default: the whole subject. */
  view?: string;
  /** Texts of the scene's name callouts by id; null or absent: no callouts. */
  callouts?: Readonly<Record<string, string>> | null;
}

/** The stage around the view, with the cards the page lays over it; the view's own HUD without one. */
const stageOf = (hudRef?: RefObject<HTMLElement | null>): HTMLElement | null =>
  hudRef?.current?.closest<HTMLElement>('.stage') ?? hudRef?.current ?? null;

function tokenReader(): (name: string) => string {
  const css = getComputedStyle(document.documentElement);
  // Theme tokens only; the neutral fallback is for environments without the stylesheet.
  return (name) => css.getPropertyValue(name).trim() || 'gray';
}

function followWindowHeight(host: ThreeHost): number {
  const camera = host.camera;
  const view = camera.view;
  const visibleHeight = view?.enabled && view.fullHeight > 0 ? view.height / view.fullHeight : 1;
  const distance = camera.position.distanceTo(host.controls.target);
  return 2 * distance * Math.tan((camera.fov * Math.PI) / 360) * visibleHeight;
}

export function Bio3DCanvas(props: Bio3DCanvasProps) {
  const {
    lesson,
    buildKey,
    label,
    time,
    clock,
    frame: engineFrame,
    running = false,
    cameraMode,
    followCamera,
    viewDir = DEFAULT_VIEW,
    eye,
    aspect = 1.4,
    resetNonce = 0,
    hudRef,
    createRenderer = webglRenderer,
    look,
    selected = null,
    view,
    callouts = null,
  } = props;
  const tier = useTierConfig();
  const tierName: QualityTier = usePerfStore(effectiveTier);
  const theme = useResolvedTheme();
  const quality = quality3d(tierName, tier);
  const FOV = eye === undefined ? VIEW_FOV : STANDING_FOV;
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<Bio3DScene | null>(null);
  const labelsRef = useRef<CSS2DRenderer | null>(null);
  const buildRef = useRef(props.build);
  const timeRef = useRef(time);
  const clockRef = useRef(clock);
  const viewRef = useRef(viewDir);
  const pickRef = useRef(props.onPick);
  const selectedRef = useRef(selected);
  const viewNameRef = useRef(view);
  const calloutsRef = useRef(callouts);
  const cameraModeRef = useRef(cameraMode);
  const followCameraRef = useRef(followCamera);
  const followTargetRef = useRef<Vec3>([0, 0, 0]);
  const previousCameraModeRef = useRef<Bio3DCameraMode | undefined>(undefined);
  const calloutLayerRef = useRef<LabelLayer | null>(null);
  const priorityLabelRef = useRef<HTMLElement | null>(null);
  const coveredRef = useRef(false);
  /**
   * What the camera framed last (a new subject size is framed again). In a real place also the tilt
   * of someone who stands there (`up`) and the learner's own, when a view from above was `kept`.
   */
  const framedRef = useRef<{
    radius: number;
    center: Vec3;
    up: number;
    kept: number | null;
  } | null>(null);
  const framedPoseRef = useRef<{ position: Vec3; target: Vec3 } | null>(null);
  /** The learner turned the subject so that it no longer fitted: the camera stepped back. */
  const steppedBackRef = useRef(false);
  // The latest props for the effects below (layout effects run before them).
  useLayoutEffect(() => {
    buildRef.current = props.build;
    timeRef.current = time;
    clockRef.current = clock;
    viewRef.current = viewDir;
    pickRef.current = props.onPick;
    selectedRef.current = selected;
    calloutsRef.current = callouts;
    cameraModeRef.current = cameraMode;
    followCameraRef.current = followCamera;
  });

  /** The moment the scene has to show now. */
  const timeNow = () => clockRef.current?.() ?? timeRef.current;

  /** The framing in effect: the scene's named `view`, or the whole subject. */
  const frameOf = (s: Bio3DScene): SceneFrame =>
    (viewNameRef.current !== undefined ? s.frames?.[viewNameRef.current] : undefined) ?? {
      bounds: s.bounds,
    };

  const syncFollow = (h: ThreeHost) => {
    if (cameraModeRef.current !== 'follow') return;
    const camera = followCameraRef.current;
    if (camera?.readTarget(followTargetRef.current)) {
      h.follow(followTargetRef.current, camera.offset);
      sceneRef.current?.setCameraMode?.('follow', followWindowHeight(h));
    }
  };

  const resizeFollowWindow = (h: ThreeHost) => {
    if (cameraModeRef.current === 'follow')
      sceneRef.current?.setCameraMode?.('follow', followWindowHeight(h));
  };

  /**
   * Fits the framing in effect from `dir` ('view': the framing's own direction, else the view's;
   * null: keep the learner's direction), at once or (`animate`) gliding there.
   */
  /** The camera is still where `frame` put it: the learner has not turned or zoomed the view. */
  const asFramed = (h: ThreeHost): boolean => {
    const pose = framedPoseRef.current;
    const at = (v: THREE.Vector3, p: Vec3) =>
      (v.x - p[0]) ** 2 + (v.y - p[1]) ** 2 + (v.z - p[2]) ** 2 < 1e-8;
    return (
      pose !== null && at(h.camera.position, pose.position) && at(h.controls.target, pose.target)
    );
  };

  const frame = (h: ThreeHost, dir: 'view' | null, animate = false) => {
    const s = sceneRef.current;
    if (!s) return;
    if (dir === 'view') steppedBackRef.current = false;
    const f = frameOf(s);
    const d =
      dir === 'view'
        ? new THREE.Vector3(...(f.dir ?? viewRef.current)).normalize()
        : h.camera.position.clone().sub(h.controls.target).normalize();
    if (d.lengthSq() < 1e-9) d.set(...viewRef.current).normalize();
    const b = f.bounds;
    const insets = addInsets(h.currentInsets(), b.labelInsets);
    const standingEye = b.fitEye ?? eye;
    const standing =
      standingEye !== undefined && b.points
        ? fitStanding(
            b.points,
            b.center,
            [d.x, d.y, d.z],
            standingEye,
            FOV,
            h.width(),
            h.height(),
            insets,
            b.fitMargin,
            b.lookDown,
          )
        : null;
    const toCamera: [number, number, number] = [d.x, d.y, d.z];
    const far = (distance: number) =>
      b.points?.length ? Math.max(b.radius * 0.6, distance) : distance;
    // A subject given by its outline is framed tightly (the target slides to its middle), unless
    // it has name callouts (the habitats): their columns need the margins of a fit about the
    // centre, or a tight fit leaves them no room and they disappear. A sphere: about its centre.
    const free =
      b.points?.length && !s.callouts
        ? fitPoints(b.points, b.center, toCamera, FOV, h.width(), h.height(), insets, b.fitMargin)
        : {
            target: b.center,
            distance: b.points?.length
              ? fitPointsDistance(b.points, b.center, toCamera, FOV, h.width(), h.height(), insets)
              : fitSphereDistance(b.radius, FOV, h.width(), h.height(), insets),
          };
    // Someone who looks from above in a real place stays there (a view kept once still is), unless
    // the new subject is so low that the same direction would end below their eyes.
    const was = framedRef.current;
    const above =
      dir === null &&
      was !== null &&
      standingEye !== undefined &&
      ((was.kept !== null && Math.abs(d.y - was.kept) < 0.02) ||
        (Math.abs(d.y - was.up) > 0.02 && h.camera.position.y > 1.05 * standingEye)) &&
      free.target[1] + d.y * far(free.distance) >= standingEye;
    const stand = above ? null : standing;
    if (stand) d.set(...stand.back);
    const fit = stand ?? free;
    const dist = far(fit.distance);
    const cam = h.camera;
    cam.near = Math.max(0.01, dist / 400);
    cam.far = dist * 20;
    cam.updateProjectionMatrix();
    const [cx, cy, cz] = fit.target;
    const target: Vec3 = [cx, cy, cz];
    const position: Vec3 = [cx + d.x * dist, cy + d.y * dist, cz + d.z * dist];
    h.place(
      {
        target,
        position,
        // Zooming in stops outside the subject's sphere (or, for a flat subject, at a third of
        // the framing distance); out, at three times it.
        min: b.points?.length ? dist * 0.3 : Math.max(b.radius * 1.05, dist * 0.35),
        max: dist * 3,
      },
      { animate },
    );
    framedPoseRef.current = h.moving()
      ? { position, target }
      : {
          position: [cam.position.x, cam.position.y, cam.position.z],
          target: [h.controls.target.x, h.controls.target.y, h.controls.target.z],
        };
    framedRef.current = {
      radius: b.radius,
      center: [...b.center],
      up: standing ? standing.back[1] : d.y,
      kept: above ? d.y : null,
    };
    // A new place to stand: the photo on the ground is seen from there (`enterPlace`).
    if (stand)
      (s.kit.scene.userData.stand as ((moving: () => boolean) => void) | undefined)?.(() =>
        h.moving(),
      );
    if (cameraModeRef.current === 'follow') {
      h.stopFollowing();
      syncFollow(h);
    }
  };

  /**
   * A framing holds from one side only: a long subject turned upright went under the controls. Once
   * turned it is fitted again from where it is seen now, and comes nearer again when turned back.
   * A learner who zoomed chose the distance; in a real place they stand where they stand.
   */
  const refitTurned = (h: ThreeHost) => {
    const s = sceneRef.current;
    const pose = framedPoseRef.current;
    if (!s || !pose || eye !== undefined || cameraModeRef.current === 'follow') return;
    const b = frameOf(s).bounds;
    if (!b.points?.length || b.fitEye !== undefined) return;
    const { position, target } = h.pose();
    const far = (p: Vec3, t: Vec3) => Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]);
    const framed = far(pose.position, pose.target);
    if (Math.abs(far(position, target) - framed) > 1e-3 * framed) return;
    const fits = pointsInView(
      b.points,
      target,
      position,
      FOV,
      h.width(),
      h.height(),
      addInsets(h.currentInsets(), b.labelInsets),
    );
    if (fits && !steppedBackRef.current) return;
    steppedBackRef.current = true;
    frame(h, null, true);
  };

  /** Screen boxes (canvas px) of the scene's own labels: the callouts never cover them. */
  const sceneLabelRects = (host: HTMLElement): Rect[] => {
    const layer = host.querySelector('.bio3d__labels');
    if (!layer) return [];
    const box = host.getBoundingClientRect();
    return Array.from(layer.children, (el) => {
      const r = el.getBoundingClientRect();
      return {
        left: r.left - box.left,
        top: r.top - box.top,
        right: r.right - box.left,
        bottom: r.bottom - box.top,
      };
    }).filter((r) => r.right > r.left && r.bottom > r.top);
  };

  /** Name callouts with leaders (on when the lesson gives texts and the scene has anchors). */
  const drawCallouts = (h: ThreeHost) => {
    const layer = calloutLayerRef.current;
    const host = hostRef.current;
    if (!layer || !host) return;
    const s = sceneRef.current;
    const texts = calloutsRef.current;
    if (!s?.callouts || !texts) {
      layer.clear();
      return;
    }
    const items: LabelItem[] = s.callouts(h.camera).flatMap((c) => {
      const text = texts[c.id];
      return text
        ? [{ id: c.id, text, point: c.point, ...(c.color ? { color: c.color } : {}) }]
        : [];
    });
    const w = h.width();
    const hh = h.height();
    const i = h.currentInsets();
    layer.update(
      items,
      h.camera,
      w,
      hh,
      { left: i.left, top: i.top, right: w - i.right, bottom: hh - i.bottom },
      Math.max(h.quality.labelCap, s.calloutCap ?? 0),
      {
        ...(s.calloutObstacles?.(viewNameRef.current) ?? {}),
        rects: sceneLabelRects(host),
        edge: LABEL_EDGE,
      },
    );
  };

  // Renderer, camera and controls: one set per quality tier (and lesson, subject aspect).
  const hostRt = useThreeHost(
    hostRef,
    {
      createRenderer,
      quality,
      fov: FOV,
      near: 0.05,
      far: 2000,
      canvasClass: 'bio3d__canvas',
      // Every population lives on the ground: the orbit never goes under it.
      // (A real place lets it look up from just above the ground.)
      ...(eye === undefined ? { polarLimits: GROUND_POLAR_LIMITS } : { floor: 0.15 * eye }),
      insets: () => {
        return hostRef.current
          ? measureInsets(hostRef.current, stageOf(hudRef), NO_INSETS, aspect)
          : NO_INSETS;
      },
      observe: () => {
        const root = stageOf(hudRef);
        if (!root) return [];
        const elements = [...root.querySelectorAll<HTMLElement>('[data-inset]')];
        // The explanation is mounted hidden before its five-second delay, so the host observes it
        // from the start and remeasures when it becomes a visible stage inset.
        const explanation = root.querySelector<HTMLElement>('.scene-explanation');
        if (explanation) elements.push(explanation);
        return elements;
      },
      onLayout: (h) => {
        labelsRef.current?.setSize(h.width(), h.height());
        // The card that explains a run came, went or moved: the picture glides clear of it and
        // back, unless the learner has chosen their own view. Any other change fits at once.
        const covered = Boolean(stageOf(hudRef)?.querySelector('.scene-explanation[data-inset]'));
        const byCard = covered || coveredRef.current;
        coveredRef.current = covered;
        if (byCard && (h.dragging() || !(h.moving() || asFramed(h)))) return;
        frame(h, null, byCard);
      },
      onCameraChange: resizeFollowWindow,
      onTurned: refitTurned,
      onFail: () => {
        useBio3DHealth.setState({ failed: true });
      },
      onFrame: (h) => {
        const labels = labelsRef.current;
        if (h.scene && labels) {
          labels.render(h.scene, h.camera);
          declutterLayer(labels.domElement, priorityLabelRef.current ?? undefined);
        }
        drawCallouts(h);
        // Down at the eyes or lower it is the floor that tilts the view, not the learner.
        const f = framedRef.current;
        const { position } = h.camera;
        if (f && f.kept === null && eye !== undefined && position.y <= 1.05 * eye)
          f.up = (position.y - h.controls.target.y) / (position.distanceTo(h.controls.target) || 1);
      },
      onTap: (ray) => {
        const s = sceneRef.current;
        if (!s?.pick || !pickRef.current) return;
        pickRef.current(s.pick(ray));
      },
      debug: (h) => {
        const host = hostRef.current;
        const hook: Bio3DDebug = {
          lesson,
          info: () => {
            const i = h.info();
            return {
              calls: i.calls,
              triangles: i.triangles,
              geometries: i.geometries,
              textures: i.textures,
            };
          },
          subjectRect: () => {
            const s = sceneRef.current;
            if (!s || !host) return null;
            const box = host.getBoundingClientRect();
            const c = new THREE.Vector3(...s.bounds.center);
            h.camera.updateMatrixWorld();
            const r = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
            const v = new THREE.Vector3();
            for (let k = 0; k < 64; k++) {
              const y = 1 - (2 * (k + 0.5)) / 64;
              const rr = Math.sqrt(1 - y * y);
              const a = k * 2.39996;
              v.set(rr * Math.cos(a), y, rr * Math.sin(a))
                .multiplyScalar(s.bounds.radius)
                .add(c)
                .project(h.camera);
              const x = box.left + ((v.x + 1) / 2) * box.width;
              const yy = box.top + ((1 - v.y) / 2) * box.height;
              r.left = Math.min(r.left, x);
              r.right = Math.max(r.right, x);
              r.top = Math.min(r.top, yy);
              r.bottom = Math.max(r.bottom, yy);
            }
            return r;
          },
          frames: () => h.frames,
          moving: () => h.moving(),
          quality: () => h.qualityInEffect(),
          state: () => sceneRef.current?.state?.() ?? null,
          project: (p) => {
            if (!sceneRef.current || !host) return null;
            const box = host.getBoundingClientRect();
            h.camera.updateMatrixWorld();
            const v = new THREE.Vector3(...p).project(h.camera);
            return [box.left + ((v.x + 1) / 2) * box.width, box.top + ((1 - v.y) / 2) * box.height];
          },
          callouts: () => calloutLayerRef.current?.shown() ?? [],
        };
        // `__simlabBio3d` is kept as an alias for the existing end-to-end tests.
        window.__simlabBio3d = hook;
        const unregister = ThreeHost.registerDebug(lesson, hook);
        return () => {
          unregister();
          if (window.__simlabBio3d === hook) delete window.__simlabBio3d;
        };
      },
    },
    `${lesson}|${String(aspect)}|${String(eye)}`,
  );

  // Not a layout effect: the page attaches the HUD's ref after this component's layout effects.
  useEffect(() => {
    const hud = hudRef?.current;
    if (!hud) {
      priorityLabelRef.current = null;
      return;
    }
    const update = () => {
      priorityLabelRef.current = hud.querySelector<HTMLElement>('[data-label-priority]');
    };
    update();
    const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(update);
    observer?.observe(hud, { childList: true, subtree: true });
    return () => observer?.disconnect();
  }, [hudRef]);

  // Page-drawn labels (sharp at any zoom), one layer per renderer.
  useEffect(() => {
    const h = hostRt.current;
    const host = hostRef.current;
    if (!h || !host) return;
    // A new renderer (tier) frames its first scene from scratch.
    framedRef.current = null;
    const labels = new CSS2DRenderer();
    labels.setSize(h.width(), h.height());
    labels.domElement.className = 'bio3d__labels';
    host.appendChild(labels.domElement);
    labelsRef.current = labels;
    // Name callouts with leader lines: over the scene's own labels.
    const callouts = new LabelLayer(host, 'bio3d__callouts');
    calloutLayerRef.current = callouts;
    return () => {
      if (labelsRef.current === labels) labelsRef.current = null;
      if (calloutLayerRef.current === callouts) calloutLayerRef.current = null;
      labels.domElement.remove();
      callouts.dispose();
    };
  }, [hostRt, tierName, createRenderer, lesson, aspect]);

  // Scene: rebuilt when the model, the tier or the theme changes; the renderer stays.
  useEffect(() => {
    const h = hostRt.current;
    if (!h) return;
    const kit = new SceneKit({
      tier: tierName,
      segments: tier.sphereSegments,
      maxParticles: tier.maxParticles,
      token: tokenReader(),
      transmission: quality.transmission,
      hdr: quality.bloom,
      shadows: quality.shadowScenes,
      accents: quality.accents,
      look,
    });
    let built: Bio3DScene;
    try {
      built = buildRef.current(kit);
    } catch (e) {
      kit.dispose();
      throw e;
    }
    let active = true;
    const mount = () => {
      if (!active || kit.isDisposed) return;
      const t = timeNow();
      if (t !== undefined) built.setTime?.(t, timeRef.current);
      built.select?.(selectedRef.current);
      sceneRef.current = built;
      h.setScene(built.kit.scene, () => {
        kit.dispose();
      });
      const prev = framedRef.current;
      const b = frameOf(built).bounds;
      const pose = h.pose();
      const moved =
        !prev ||
        Math.abs(b.radius - prev.radius) > 0.05 * prev.radius ||
        Math.hypot(
          b.center[0] - prev.center[0],
          b.center[1] - prev.center[1],
          b.center[2] - prev.center[2],
        ) >
          0.1 * prev.radius ||
        // Same size, but part of the outline is out of view (an electron added, another molecule).
        (b.points !== undefined &&
          !pointsInView(
            b.points,
            pose.target,
            pose.position,
            FOV,
            h.width(),
            h.height(),
            h.currentInsets(),
          ));
      // A new subject size is framed again (keeping the learner's direction once they orbited);
      // while the whole outline stays in view, the learner's own zoom and orbit stay too.
      h.stopFollowing();
      if (cameraModeRef.current === 'follow') syncFollow(h);
      else if (moved) frame(h, prev ? null : 'view');
      h.request();
    };
    const preparation = kit.prepare(h.renderer);
    if (preparation) {
      void preparation.then(mount).catch((error: unknown) => {
        if (!active || kit.isDisposed) return;
        console.error(error);
        useBio3DHealth.setState({ failed: true });
      });
    } else mount();
    return () => {
      active = false;
      // Shown: the host frees it once the next scene is drawn. Never shown: nobody else will.
      if (sceneRef.current === built) {
        sceneRef.current = null;
        h.setScene(null);
      } else kit.dispose();
    };
    // `frame`, `frameOf` and `timeNow` only read refs and the scene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    buildKey,
    tier,
    tierName,
    theme,
    createRenderer,
    lesson,
    aspect,
    hostRt,
    quality.transmission,
    quality.bloom,
    quality.shadowScenes,
    look,
  ]);

  // A new moment of the lesson: the scene moves, nothing is rebuilt. Also when the clock stops: the
  // time shown last may be the one it stands at, and the scene has moved on since.
  const live = clock !== undefined;
  useEffect(() => {
    const s = sceneRef.current;
    const t = timeNow();
    if (!s || t === undefined) return;
    s.setTime?.(t, timeRef.current);
    const h = hostRt.current;
    if (cameraModeRef.current === 'follow' && h) syncFollow(h);
    h?.request();
  }, [time, live, engineFrame, hostRt]);

  // Changes of camera choice go through the same measured overview frame or follow placement.
  useEffect(() => {
    if (cameraMode === undefined) return;
    const h = hostRt.current;
    if (!h) return;
    const previous = previousCameraModeRef.current;
    previousCameraModeRef.current = cameraMode;
    if (cameraMode === 'follow') syncFollow(h);
    else {
      sceneRef.current?.setCameraMode?.('overview');
      h.stopFollowing();
      if (previous === 'follow') frame(h, 'view', true);
    }
    // syncFollow and frame read the current scene and camera props through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraMode, hostRt]);

  // The picked part: the scene marks it; its card (a `data-inset` box) may have come or gone.
  useEffect(() => {
    const s = sceneRef.current;
    if (!s?.select) return;
    s.select(selected);
    hostRt.current?.relayout();
    hostRt.current?.request();
  }, [selected, hostRt]);

  // "Đặt lại góc nhìn".
  useEffect(() => {
    const h = hostRt.current;
    if (resetNonce && h) frame(h, 'view');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetNonce]);

  // Another framing (overview / close-up): the camera glides to it from its own direction.
  useEffect(() => {
    if (viewNameRef.current === view) return;
    viewNameRef.current = view;
    const h = hostRt.current;
    if (h) frame(h, 'view', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // Callouts on, off or in another language: draw them again.
  const calloutKey = callouts ? JSON.stringify(callouts) : '';
  useEffect(() => {
    hostRt.current?.request();
  }, [calloutKey, hostRt]);

  // The motion stopped: the scene settles into its resting picture (nothing left half-grown).
  useEffect(() => {
    const s = sceneRef.current;
    if (running || !s?.rest) return;
    s.rest();
    hostRt.current?.request();
  }, [running, hostRt]);

  // Illustrative motion and the lesson's clock: every frame while either runs (frame times feed the
  // overload ladder).
  useFrameLoop(running || live, (dt) => {
    const s = sceneRef.current;
    const ticks = running && s?.tick !== undefined;
    if (!s || !(clock || ticks)) return;
    if (clock) s.setTime?.(clock(), timeRef.current);
    if (ticks) s.tick?.(dt);
    const h = hostRt.current;
    if (cameraModeRef.current === 'follow' && h) syncFollow(h);
    h?.request();
  });

  return <div ref={hostRef} className="bio3d__gl" role="img" aria-label={label} />;
}
