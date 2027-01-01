import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Disposables } from '../../core/EventBus';
import type { Quat, Vec3 } from '../../core/math';
import type { GameSystem } from '../../core/SystemRunner';
import type { Game } from '../../game/Game';
import { LIGHTS_OFF, ROOM_LIGHTS } from '../../gameplay/interaction/behaviors';
import { attachKindForFinish } from '../../gameplay/experiment/assemblyOrder';
import type { ItemDefinition } from '../../gameplay/item';
import { inspectFov } from '../../gameplay/player/inspect';
import {
  climbBodyYaw,
  climbEye,
  createClimbPose,
  sampleClimbPose,
} from '../../gameplay/player/climb';
import { leanDirection } from '../../gameplay/player/lean';
import { settleShake } from '../../gameplay/player/carry';
import {
  createStumblePose,
  sampleStumble,
  STUMBLE_MAX_PITCH,
  stumbleBodyYaw,
  stumbleEye,
  stumbleViewYaw,
} from '../../gameplay/player/stumble';
import { createHurtFrame, hurtMotion, sampleHurt } from '../../gameplay/player/hurt';
import { ViewBob } from '../../gameplay/player/viewBob';
import type { GraphicsQuality } from '../../persistence/settings';
import type { RoomDefinition, SceneDefinition } from '../../world/definitions';
import { DAY_S, daylight } from '../../world/clock';
import { footprintOf, sharedWall, wallShown } from '../../world/dormancy';
import { roomLights } from '../../world/lighting';
import { roomSlabs, WALL_THICKNESS } from '../../world/roomGeometry';
import type { WorldEntity } from '../../world/World';
import { benchModel, type BenchFrame } from './bench/registry';
import { swapsOf } from './assembly';
import { ContainerViews } from './ContainerView';
import { Reveals } from './reveal';
import { SharedMaterials } from './sharedMaterials';
import { ExperimentView } from './ExperimentView';
import { HandsView } from './HandsView';
import { FALL_S, type LeafPose, leafPose, MEND_S } from './leafFall';
import { buildLauncher, type LauncherModel } from './launcherModel';
import { type ControlModel, type ControlShapes, controlShapes } from './consoleModel';
import { ContactShadows } from './contactShadows';
import { DecorBatches, type DecorMode } from './decorBatches';
import { ASLEEP_LAYER, RoomSleep } from './roomSleep';
import { OutOfWalk } from './outOfWalk';
import { withTimeout } from '../../core/timeout';
import { translateRoom } from '../../world/campus';
import { ATTACH_SHARE, ATTACH_SLICE_MAX_MS, ATTACH_SLICE_MS } from '../../world/SceneManager';
import { sliceAfter, Slicer } from '../../core/slicer';
import { FLOOR_SURFACES, SHELL_SURFACES, Surfaces } from './surfaces';
import {
  CEILING,
  CEILING_GLOW,
  DARK_CEILING,
  DARK_ROOM_AMBIENT,
  EXPOSURE,
  floorColorOf,
  FLOOR_ROUGHNESS,
  HEMISPHERE_GIVES_WAY,
  INDOOR_AMBIENT,
  SKIRTING_ROUGHNESS,
  skirtingOf,
  SWITCHED_OFF_AMBIENT,
  UNLIT_AMBIENT,
  WALL_ROUGHNESS,
} from './shellLook';
import { ModelDetail } from './detail';
import type * as PostModule from './post';
import type { Post, PostOptions } from './post';
import type { SeeThrough } from './effectsPass';
import { Finishes } from './finishes';
import { FloorPath } from './floorPath';
import { GuideSlotView } from './guideSlotView';
import { Outlines } from './outlines';
import { buildSpringFrame, type SpringFrame } from './hookeModel';
import { Palette } from './palette';
import { swingAngle } from '../../world/hinge';
import { attachParts, type Leaf, PropCache, type PropPart } from './props';
import { capacitorRemainsParts } from './props/elec';
import { RUPTURED_KEY } from '../../gameplay/circuit/CircuitSystem';
import { buildPendulumFrame, type PendulumFrame } from './pendulumModel';
import { buildTowerFrame, type TowerFrame } from './towerModel';
import { SELF_LAYER, SHADOW_LAYER } from './body/BodyModel';
import { BodyView } from './body/BodyView';
import { LOOKS } from './looks';
import { CardReaders } from './cardReaders';
import { ComingSoonSigns } from './comingSoonSigns';
import { isShelfSignItem, ShelfSigns } from './shelfSigns';
import { mergeStill } from './mergeStill';
import { makeStillTree } from './stillMatrices';
import { Mirrors } from './mirrors';
import { BoardWriting } from './boardWriting';
import { NpcActors } from './npcActors';
import { EmergencyView } from './emergency/EmergencyView';
import { RemotePlayers } from './remotePlayers';
import { PeriodicBoard } from './periodicBoard';
import { ProgressBoard } from './progressBoard';
import { StockView } from './stockView';
import { WallScreenView } from './wallScreenView';
import { CircuitView } from './circuitView';
import { FireView } from './fireView';
import { HandleView } from './handleView';
import { PhoneView } from './phoneView';
import { distinctPrograms } from './programKey';
import { LaptopView } from './laptopView';
import { TabletView } from './tabletView';
import { FULL_LIGHTS, lightBudget, QUALITY } from './quality';
import { DynamicResolution, resolutionStepsFor } from './dynamicResolution';
import { RoomLightPool } from './roomLights';
import { doorwayNear, LightShow } from './lightShow';
import { lightShare, nearestRow, showCut, showHold, type ShowWatch } from './lightShowTimeline';
import { ShadowCache } from './shadowCache';
import { depthOnlyShadows } from './depthOnlyShadows';
import { timeGpuFrames } from './gpuFrameTime';
import { drawFormula, TextWidths } from './formulaCanvas';
import { PaintedTexture } from './paintedTexture';
import { decimalComma, layoutFormula } from '../../core/formula';
import {
  INTEGRATED_GPU,
  lowerQuality,
  QualityWatch,
  SLOW_FPS,
  SOFTWARE_RENDERER,
} from './qualityWatch';
import { type ExplainAnchor, ExplainFraming } from './explainFraming';
import { AssemblyStage } from './assemblyStage';
import { type StudioRect, StudioView } from './studioView';
import { watchMotion } from '../motion';
import { prefersReducedMotion } from './assemblyHandTimeline';
import { AMBIENTS, type AmbientTools } from './ambient';
import { LifeWatch } from './ambient/life';
import { DarkroomGlow } from './darkroomGlow';
import { type DressPart, dressRoom } from './dress';
import { laserPath } from './dress/darkroom';
import { fittings } from './dress/fittings';
import { type Lamp, mirrorFloor, showMirror, wallMap } from './floorMirror';
import { paintSky } from './sky';
import { SkyGlass } from './skyGlass';
import type * as CityModule from './city/CityView';
import { around, glassGrid, glassPane, type Rect } from './glassFloor';
import {
  type Footprint,
  type Pool,
  drawSun,
  setRoomShade,
  setRoomShadeStrength,
  shadeMap,
  shadeRoomsOf,
  withoutRoomShade,
} from './roomShade';
import { Eyes, StationLight } from './roomMood';
import {
  baseboards,
  ceilingImage,
  floorImage,
  type FloorLook,
  floorLook,
  layImage,
  type ShellImage,
} from './roomShell';
import { panesOf, roofOf, Sunlight, type SunPane, type SunRoof } from './sunlight';
import { WaterStreams } from './water';

type StandardMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
type Lighting = Extract<SceneDefinition, { kind: 'world' }>['lighting'];
/** The materials a room's indirect light reaches (an ambient-occlusion map darkens it). */
type RoomLitMaterial =
  THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | THREE.MeshPhongMaterial;
const roomLit = (m: THREE.Material | THREE.Material[]): m is RoomLitMaterial =>
  m instanceof THREE.MeshStandardMaterial ||
  m instanceof THREE.MeshLambertMaterial ||
  m instanceof THREE.MeshPhongMaterial;

/** One scene's room shells: their meshes (own geometry each) and the materials they share. */
interface SceneRooms {
  readonly group: THREE.Group;
  readonly materials: readonly THREE.Material[];
  /** What they were built from: High's fittings come and go with the preset. */
  readonly rooms: readonly RoomDefinition[];
  readonly enhanced: boolean;
  /** The floors that show a sheen, but on Low. */
  readonly shiny: readonly (readonly [THREE.MeshStandardMaterial, RoomDefinition])[];
  /** Its glass floor, if it has one drawn (High): where it is, and the city's detail. */
  readonly glass: {
    readonly box: THREE.Box3;
    readonly detail: CityModule.CityDetail;
    /** Its room: the city is drawn while the room is (walls and a shut door hide both). */
    readonly roomId: string;
    readonly room: RoomDefinition;
  } | null;
  /** Its windows and its roof light, for the sun (sunlight.ts). */
  readonly windows: { readonly panes: readonly SunPane[]; readonly roof: SunRoof | null };
}

interface EntityView {
  readonly group: THREE.Group;
  /** Its prop's hinged leaves (a cabinet's doors), turned as the hinge system says (turnLeaves). */
  readonly leaves: readonly Leaf[];
  readonly mesh: StandardMesh;
  readonly entity: WorldEntity;
  /** A launcher's barrel pivot, turned by the `param.angle` state (degrees). */
  readonly barrel: THREE.Group | null;
  /** A launcher's drawn apparatus (its geometry and materials are freed with the view). */
  readonly launcher: LauncherModel | null;
  /** A pendulum stand's drawn frame (its geometry and materials are freed with the view). */
  readonly pendulum: PendulumFrame | null;
  /** A spring stand's drawn frame (its geometry and materials are freed with the view). */
  readonly spring: SpringFrame | null;
  /** A free-fall tower's drawn frame (its geometry and materials are freed with the view). */
  readonly tower: TowerFrame | null;
  /** A bench apparatus' frame, by its registered model (freed with the view). */
  readonly bench: BenchFrame | null;
  /** Its frames' fixed parts, merged (mergeStill.ts): freed with the view. */
  readonly merged: readonly THREE.BufferGeometry[];
  /** Its body's batch (addEntity), or null: its own mesh always draws it. */
  readonly bodyKey: string | null;
  /** Glow it has of its own (light panels); focus adds to it, `active` replaces it. */
  readonly baseEmissive: THREE.Color;
  /**
   * Its look's material, shared with every entity of that look and colour (`mesh.material` is a
   * copy of its own while it is focused, active or charred); null: its own for good (glass, a
   * light, a reveal: changed in place).
   */
  readonly shared: THREE.MeshStandardMaterial | null;
  /** A free-standing glass vessel: its contact shadow is round (contactShadows.ts). */
  readonly grounded: boolean;
  /** Where it was last seen, whether it was found standing there, its contact shadow shown (`rest`). */
  readonly rested: {
    readonly at: THREE.Vector3;
    readonly turn: THREE.Quaternion;
    looked: boolean;
    shown: boolean;
  };
}

/** Objects compiled together while the game is played (a neighbour scene's shaders). */
const COMPILE_BATCH = 24;
/**
 * The lights-on show's dark copies compiled together: nearly every one is a program of its own, so
 * a smaller batch than COMPILE_BATCH keeps each task short (N11 wing entry, 2026-12-14).
 */
const SHOW_COMPILE_BATCH = 8;
/** The longest a compile task runs before it gives the frame its turn (ms; compileOnly). */
const COMPILE_SLICE_MS = 6;
/**
 * How long ANGLE/D3D11 takes to compile one of the lit programs (ms, the Phase G trace: 200–220 ms
 * on the RTX 5070 Laptop) and on how many threads at once: the wait before asking if they are ready.
 */
const PROGRAM_MS = 230;
const COMPILERS = 4;
/** Milliseconds a frame may spend building High's detailed parts (render/detail.ts). */
const DETAIL_BUDGET_MS = 2.5;
const FOCUS_EMISSIVE = new THREE.Color('#2a3440');
/** How much larger (m, across each axis) a joined body is drawn than the furniture over it. */
const JOINED_PROUD = 0.006;
/** Framed in the assembly view, views farther than this × the apparatus's radius are hidden (N8c). */
const ISOLATE_MARGIN = 1.1;
const DEG = Math.PI / 180;
/** A lit sign's glow (its label's `lit`). */
const LIT_SIGN = 0.85;
/** A layer no camera or light renders: objects wait in it while their shaders compile. */
/** The longest a world load waits for High's chunk and surfaces (highReady). */
const HIGH_WAIT_MS = 20_000;
const PENDING_LAYER = 31;
/** The longest a world entry waits for its scene's programs, then its first draws (ms, each). */
const ENTRY_WAIT_MS = 15_000;
/** Whole frames a world entry draws under the light before it is shown (prepareEntry). */
const ENTRY_SHOWN_FRAMES = 2;
/** The longest a world entry waits for the GPU to be done with its first frames (ms). */
const GPU_DRAIN_MAX_MS = 3000;
/** A step long enough for every display's once-a-second look for its entity (buildEntry). */
const DISPLAY_LOOK_S = 1.5;
/** How long a world entry's build may run before a frame goes through (ms; buildEntry). */
const ENTRY_SLICE_MS = 40;
/** The same for a room waking while the player walks (ms; warmRoom). */
const WAKE_SLICE_MS = 2;
/** The layer of the objects being drawn off screen once (warmDraw), and how many a frame. */
const WARM_LAYER = 30;
const WARM_BATCH = 40;
const WARM_START = 8;
/**
 * The warm-up's budgets (WARM_START, WARM_BATCH, WARM_BYTES) are a 60 Hz frame's: where the usual
 * frame is longer they grow with it, to this many times at most. At the ~8 FPS of a software
 * renderer (SwiftShader) 40 objects a frame drew a hall's ~1000 first draws over seconds of frames
 * while its door waited; the frame's share of the work stays what it is at 60 Hz.
 */
const WARM_PACE_MAX = 8;
/** Idle work: more than one task a callback only with this much spare time left (ms); at the latest after (ms). */
const IDLE_MIN_MS = 3;
const IDLE_TIMEOUT_MS = 200;
const WARM_TAIL = 3;
/** The warm-up batch shrinks after a frame over SLOW × the usual interval + SLACK, grows under FAST ×. */
const WARM_SLOW = 1.5;
const WARM_SLACK_S = 0.002;
const WARM_FAST = 1.2;
/**
 * Slow frames shrink the batch only this long (s): where frames are slow anyway, not from the
 * warm-up, one a frame kept a door preparing for seconds (SwiftShader: 121 at ~9 FPS, 13 s).
 */
const WARM_MAX_S = 1;
/**
 * New texture data a warm-up batch may upload (bytes; at least one object a frame): a batch of the
 * hub's boards and signs uploaded 61 MB of canvases in one frame, the Physics Lab's 50 MB, and the
 * page waited 100–130 ms on the GPU process (RTX 5070, High; 2026-11-14).
 */
const WARM_BYTES = 8e6;
/** The same for a room waking while the player walks: 8 MB made frames of 50–60 ms (RTX 5060, #481). */
const WAKE_BYTES = 2e6;
/**
 * A world entry's warm-up, under the entering transition (prepareEntry): the milliseconds of first
 * draws a frame, and its budgets against a 60 Hz frame's (warmPace). In play a lab's 1412 first
 * draws took 46 frames (0.92 s, RTX 5070 laptop) at WARM_BATCH a frame; nobody sees these frames.
 */
const ENTRY_WARM_MS = 40;
const ENTRY_WARM_PACE = 8;
/**
 * High: the generated room light (RoomEnvironment) turned about x. Its brightest panel lies 31°
 * above the horizon towards +z, so unturned it lit every surface facing +z from the front: the
 * pendulum bay's back wall and sign were 24 % brighter than under Medium, a veil. Turned 40°, the
 * panel shines from above, as the lab's lamps do, and its light falls more evenly on the walls
 * (measured, docs/phase-high-clarity-report.md).
 */
const ROOM_LIGHT_TILT = -40 * DEG;
const BLACK = new THREE.Color(0x000000);
/** A set-down's see-through copy: pale and unlit, so it reads as "here", not as an object. */
const GHOST = new THREE.MeshBasicMaterial({
  color: 0xcfeeff,
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
});
/**
 * Signs and item labels: texels per metre of their face, and the widest canvas (render-quality
 * audit F2: sharp from about 1 m; was 400 and 2048). One value for every preset.
 */
const LABEL_PX_PER_M = 1000;
const LABEL_MAX_PX = 4096;
/** A contact shadow's radius against its vessel's widest half (a look value). */
const CONTACT_SPREAD = 1.2;
/** Apparatus at rest (`rest`): how far (m) its shade reaches past it, and what still counts as standing. */
const REST_SPREAD_M = 0.035;
const RESTS_M = 0.012;
/** How long (ms) nothing has come or gone before the rooms' shade is worked out again (`shadeAt`). */
const SHADE_WAIT_MS = 300;

/**
 * Three.js view of the world. It owns no game data: it mirrors World/GameState through events
 * (spawn, despawn, state change, focus) and, once per frame, copies the player transform and the
 * poses of dynamic (physics-driven) entities. Physics is the authority for those poses.
 * shortcut: placeholder primitives and flat lighting; real assets/PBR arrive in Phase 14.
 */
/** A see-through display's text: light on a tinted glass, framed (Phase T-1a). */
const GLASS_LABEL = {
  background: 'rgba(8, 22, 34, 0.55)',
  color: '#e8f6ff',
  frame: '#8fd8ff',
} as const;

/**
 * The close view of a board while the teacher works an example on it (its frame, m): in front and
 * a little to its right, looking a little below its middle — the board left of the middle, above
 * the dialogue box, the teacher beside it on the right; not shifted aside as for the Explain panel.
 */
const BOARD_VIEW = { from: [0.55, 0, 1.75], to: [0.55, -0.2, 0] } as const satisfies {
  from: Vec3;
  to: Vec3;
};

/**
 * How near its room (m) the city loads: a step after the door attached the room's scene (PREPARE_M,
 * 5 m), so that the GPU process does not link the programs of both in one wait of the frame.
 */
const CITY_NEAR_M = 4;
/** How long after a failed load the city is asked for again (s). */
const CITY_RETRY_S = 5;
/** How long the city stays loaded after the player leaves its room and door (s). */
const CITY_LINGER = 2;
/**
 * Paused or in the main menu nothing moves (systems run with dt 0), and behind the laptop, the lab
 * tablet or the wall screen it is hardly seen: the picture is drawn this many times a second, not at
 * the display's rate — a settings change still shows within 50 ms.
 */
const IDLE_HZ = 20;
/** High: rooms this near (m) the player have their reflections captured ahead of a visit. */
const CAPTURE_AHEAD_M = 3;

export class WorldRenderer implements GameSystem {
  readonly id = 'renderer';
  /** The WebGL device; null before init and after dispose. */
  private renderer: THREE.WebGLRenderer | null = null;
  private disposed = false;
  private readonly scene = new THREE.Scene();
  /**
   * An empty scene, no light in it: what the see-through pass's stand-ins are compiled in (it draws
   * each glass mesh as a scene of its own; N11 wing entry, 2026-12-14).
   */
  private readonly lightless = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly rooms = new THREE.Group();
  /** Room shells by scene: the current scene's and each resident neighbour's. */
  private readonly sceneRooms = new Map<string, SceneRooms>();
  private readonly views = new Map<string, EntityView>();
  /** The views a close-up's pick is cast at (reused: a press, a wheel event). */
  private readonly pickRoots: THREE.Object3D[] = [];
  /** Views whose pose physics changes every step; static views are positioned once. */
  private readonly dynamicViews = new Set<EntityView>();
  /** Walk-through door leaves: drawn slid along their own +x by their pair's opening fraction. */
  private readonly leafViews = new Set<EntityView>();
  /** Leaves kicked in (leafFall.ts), while down or on their way down or up: how far, which way. */
  private readonly downLeaves = new Map<EntityView, { u: number; side: 1 | -1; struck: boolean }>();
  private readonly downPose: LeafPose = { x: 0, y: 0, z: 0, tilt: 0, yaw: 0 };
  /** Views with hinged leaves (an item with `hinged`): turned each frame by its swing. */
  private readonly hingedViews = new Set<EntityView>();
  /** Running water (items with `visual.stream`), its shaders compiled before it is first shown. */
  private readonly water = new WaterStreams((object) => {
    const renderer = this.renderer;
    if (!renderer) return;
    void renderer
      .compileAsync(object, this.camera, this.scene)
      .then(() => this.keepPrograms(renderer)) // linked now, not at the first 'Turn on water'
      .catch((error: unknown) => this.game.log.warn('Water shaders did not compile', error));
  });
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  /** Shader programs already used once and kept for the session (precompile). */
  private readonly warmPrograms = new WeakSet<object>();
  /** Kinds of shadow caster already drawn once in a shadow pass (shadowKind: their depth programs). */
  private readonly warmShadows = new Set<string>();
  /** The usual frame interval (s), averaged while nothing is warmed. */
  private frameDt = 1 / 60;
  /**
   * Rooms' dressings by room and place (dressOf): built in a door's attach frame, the Physics
   * Lab's took ~12 ms of it (RTX 5070, 2026-11-14). Their geometry is freed with the room's shells
   * and uploaded again; a load (a new session frame) forgets them.
   */
  private readonly dresses = new Map<string, DressPart[]>();
  /** The walls so dressed, as their floors show them (floorMirror.ts), by dressing. */
  private readonly wallMaps = new WeakMap<DressPart[], Uint8Array>();
  /** The renderer's prefilter (pmremOf), made with its first environment. */
  private pmrem: THREE.PMREMGenerator | null = null;
  /** Work for idle time (prewarmNeighbours), and the idle callback waiting to run it. */
  private readonly idle: (() => void)[] = [];
  private idleHandle: number | null = null;
  /** Counts scene loads: a first-frame preparation superseded by a later one stops (prepareEntry). */
  private entries = 0;
  /** An attached scene's decor still to build (buildAttachedDecor), and its rooms meanwhile. */
  private readonly attachDecor = new Map<string, (() => void)[]>();
  private readonly holdDecor = new Set<string>();
  /** A loaded scene's decor and people being built over frames (buildEntry): nothing is drawn. */
  private building = false;
  /** While a loaded scene's first frame is asked for (prepareEntry): compileReflected at once. */
  private entering = false;
  /** The loaded scene's first-frame preparation (prepareEntry), awaited by the entry. */
  private entryReady: Promise<void> = Promise.resolve();
  /** The layers of the warm-up's batch of the frame, given back after its draw (warmStep). */
  private readonly warmMasks: number[] = [];
  /** Objects being drawn once before they are shown (warmDraw), a batch a frame. */
  private warming: {
    objects: THREE.Object3D[];
    culled: boolean[];
    next: number;
    tail: number;
    /** How many it draws a frame now (adapted to the frame time). */
    batch: number;
    /** Seconds since it started (WARM_MAX_S). */
    elapsed: number;
    /** Frames it has drawn in so far. */
    frames: number;
    /** Its budgets against a 60 Hz frame's (warmPace), fixed when it starts. */
    pace: number;
    /**
     * Under a covering screen (a world entry), the milliseconds a frame's batch may take: the batch
     * follows its own drawing time (entryWarmBatch) instead of the frame's; null in play.
     */
    targetMs: number | null;
    /** New texture data a batch may upload (bytes), at a 60 Hz frame's pace. */
    bytes: number;
    /** False once its room sleeps again or wakes anew: it ends there, touching nothing more. */
    wanted: () => boolean;
    /** A mirror's target its objects are drawn into; null: where the frame draws. */
    into: THREE.WebGLRenderTarget | null;
    /** When its last batch was drawn (ms, performance.now), under a covering screen. */
    lastAt: number | null;
    done: (frames: number) => void;
  } | null = null;
  private readonly canvasSize = new THREE.Vector2();
  /** The lights that may cast shadows (warmStep). */
  private readonly shadowLights: (THREE.SpotLight | THREE.DirectionalLight)[] = [];
  /** Their maps drawn again only when what they show changed (shadowCache.ts). */
  private shadowCache: ShadowCache | null = null;
  /** Slow frames held while playing: one preset lower, if the player never picked one. */
  private readonly qualityWatch = new QualityWatch();
  /**
   * The drawing buffer a step smaller while the GPU cannot hold the frame (dynamicResolution.ts,
   * N11 Tier 2): fed each frame's GPU time while playing at Medium and up, applied by `update`.
   */
  private readonly resolution = new DynamicResolution();
  private resolutionOn = false;
  private resolutionChanged = false;
  /** The Explain view's close camera and labels (Phase X). */
  private readonly explainFraming = new ExplainFraming();
  /** Phase N8a: the assembly view's close-up (the world camera orbiting the apparatus, its sockets). */
  private readonly assemblyStage: AssemblyStage;
  /** Phase N8a: the inspect window's piece and the assembly view's completed model, on a backdrop. */
  private readonly studio = new StudioView();
  /** What the studio shows ("piece:<id>", "done:<station>") or null, and where each view wants it. */
  private studioSubject: string | null = null;
  private readonly studioRects: { inspect: StudioRect | null; completed: StudioRect | null } = {
    inspect: null,
    completed: null,
  };
  /** The world's own background, and the close-up's plain one behind the apparatus (Phase N8a). */
  private worldBackground: THREE.Color | null = null;
  private readonly studioBackground = new THREE.Color('#1d232b');
  /** The held piece's view, hidden while the close-up is framed (Phase N8a), or null. */
  private hiddenInHand: EntityView | null = null;
  /** Phase N8c: the station framed by the close-up, and the views hidden round it meanwhile. */
  private isolated: string | null = null;
  private readonly isolatedViews: string[] = [];
  private readonly focusAt: Vec3 = [0, 0, 0];
  /** The station the Explain view frames, or null. */
  private explainFramed: string | null = null;
  private readonly explainTurn = new THREE.Euler();
  private readonly explainQuat = new THREE.Quaternion();
  /** When the last frame was drawn while idle (paused, the main menu, covered): performance.now(), ms. */
  private idleDrawnAt = -Infinity;
  /** The time (s) of the frames left out since: the next one drawn moves on by it too. */
  private idleDt = 0;
  /** Set just before the frame's own draw: the scene's first draw then checks the casters. */
  private shadowArmed = false;
  /** Label planes, one per item and language, shared by every view of the item. */
  private readonly labels = new Map<
    string,
    { geometry: THREE.PlaneGeometry; material: THREE.MeshStandardMaterial }
  >();
  // Reused each frame: a drawn (blended) position and rotation.
  private readonly drawnPosition: Vec3 = [0, 0, 0];
  /** The entity an action acted out shows where it was, until its `place` moment (Phase H-3). */
  private placing: string | null = null;
  /** The player's drawn feet and the view's lean direction this frame (scratch). */
  private readonly drawnFeet: Vec3 = [0, 0, 0];
  private readonly lean: Vec3 = [0, 0, 0];
  private readonly climbPose = createClimbPose();
  /** A climb's eye (world) this frame (scratch). */
  private readonly climbEye: Vec3 = [0, 0, 0];
  /** The view's bob with the steps and a stumble's pose (drawing only). */
  private readonly bob = new ViewBob();
  private readonly stumblePose = createStumblePose();
  /** A stumble's eye (world) and a fall's hurt this frame (scratch). */
  private readonly stumbleEye: Vec3 = [0, 0, 0];
  private readonly hurt = createHurtFrame();
  /** Burst capacitors' remains by prop and size (`remainsOf`). */
  private readonly remains = new Map<string, readonly PropPart[]>();
  /** The eye before any bob or stumble offset (never feeds drawing; for non-drawing reads). */
  private readonly eyeAt = new THREE.Vector3();
  private readonly drawnRotation: Quat = [0, 0, 0, 1];
  /** Station controls' shapes, one set per model and size, shared by every copy. */
  private readonly controls = new Map<string, ControlShapes>();
  /** Bench model keys without a model, warned about once each (drawn as their item's box). */
  private readonly unknownBenches = new Set<string>();
  /** Their dark trim (desk plinths, button bezels, display feet): one material for all. */
  private readonly trim = new THREE.MeshStandardMaterial({ color: '#25292e', ...LOOKS.plastic });
  /** Props' finishes and decor's surfaces: one material each, shared by every copy. */
  private readonly palette = new Palette();
  /** The optics darkroom's slow light: its spectrum's flow, the laser's shimmer and spark. */
  private readonly darkroomGlow = new DarkroomGlow(this.palette, prefersReducedMotion());
  /** The decorations that move by themselves, and what they know of the play. */
  private readonly ambients = AMBIENTS.map((make) => make());
  /** What is seen through the rooms' windows (their dressing's `outside-sky`). */
  private readonly skyGlass = new SkyGlass(prefersReducedMotion());
  /** The sun through them, and the room it was last looked for in (undefined: look again). */
  private readonly sunlight = new Sunlight(prefersReducedMotion());
  private sunRoom: string | null | undefined;
  /** The exposure where the player stands, and the light over the station in use. */
  private readonly eyes = new Eyes(prefersReducedMotion());
  private readonly stationLight = new StationLight(prefersReducedMotion());
  private readonly ambientTools: AmbientTools = {
    palette: this.palette,
    still: prefersReducedMotion(),
    sizeOf: (id) => this.game.content.items.tryGet(id)?.visual.size,
  };
  private readonly life: LifeWatch;
  /** Whether a room is drawn now (visible, not asleep or hidden behind a shut door): made once, read every frame. */
  private readonly roomVisible = (roomId: string) => this.sleep.isVisible(roomId);
  /** Whether the room at a spot is drawn now (outside every room: drawn), made once. */
  private readonly drawnAt = (x: number, z: number) => {
    const room = this.game.world.roomAt(x, z);
    return room === null || this.sleep.isVisible(room.id);
  };
  /** Props' parts, one set per prop and size, shared by entities and decor alike. */
  private readonly props = new PropCache();
  /**
   * Decor items: per scene and room, drawn in static batches (one per material: Low) or one
   * instanced mesh per part of each item (decorMode), instead of a view per copy.
   */
  private readonly decor = new DecorBatches(
    this.scene,
    this.palette,
    (item) => this.partsOf(item),
    (mesh) => {
      // In the preset's finishes, whenever a batch is drawn (a scene's build, a copy added later).
      this.finishes.adopt(mesh);
      this.adoptHigh(mesh);
      this.darknessDirty = true;
      // Decor in a shared wall: drawn while either of its rooms is (showWalls); any other with
      // its room, asleep or hidden with it if it is (a batch drawn again: a copy added, a preset).
      const walls = this.decor.sharedOf(mesh);
      const room = this.decor.roomOf(mesh);
      if (walls) mesh.visible = wallShown(walls, this.roomVisible);
      else if (room !== undefined) this.sleep.adopt(room, mesh);
      // Built while its scene is being attached: out of sight until compiled (precompile).
      // (With its children: a glass batch's sheen twin, finishes.ts, is a mesh of its own.)
      if (this.holdDecor.has(room ?? '')) {
        mesh.traverse((object) => object.layers.set(PENDING_LAYER));
      }
    },
    (mesh) => this.finishes.release(mesh),
  );
  /** High's model detail (render/detail.ts): bevelled boxes, rounder round parts. */
  private readonly detail = new ModelDetail();
  /** The time of day the sky was last painted for (sky.ts); −∞: not yet. */
  private skyPaintedAt = -Infinity;
  /** The rooms of a neighbour scene being attached: what spawns in them waits to be compiled. */
  private readonly attaching = new Set<string>();
  /** The rooms of a neighbour scene from its attach until its shaders are compiled (precompile). */
  private readonly settling = new Set<string>();
  /**
   * What is made for a settling room besides its views and decor (a coming-soon sign, a launcher's
   * trail and landing marks), by room: held out of sight until precompile has compiled it.
   */
  private readonly heldForAttach = new Map<string, THREE.Object3D[]>();
  /** The city under a glass floor (Phase V-2): loading, or drawn; its scene's id and detail. */
  private city: {
    view: CityModule.CityView | null;
    sceneId: string;
    detail: CityModule.CityDetail;
  } | null = null;
  /**
   * Which scene's glass floor each glass-floored room has (its city loads while the player is in
   * that room or at its door: Phú 2026-11-08, no city loaded anywhere else).
   */
  private readonly glassRooms = new Map<string, string>();
  /** Seconds before a city that failed to load is asked for again. */
  private cityRetry = 0;
  /** How long the player has been away from the city's room (s): it is freed after CITY_LINGER. */
  private cityAway = 0;
  private readonly cityFrustum = new THREE.Frustum();
  private readonly cityMatrix = new THREE.Matrix4();
  /** High's real surfaces (render/surfaces.ts), loaded only for it. */
  private readonly surfaces = new Surfaces(import.meta.env.BASE_URL, () =>
    this.renderer ? this.renderer.capabilities.getMaxAnisotropy() : 1,
  );
  /** High's post-processing (render/post.ts, its own chunk), while High is chosen. */
  private post: Post | null = null;
  /** The chunk's import (one for every caller), and the chunk once here. */
  private postFetch: Promise<void> | null = null;
  private postModule: typeof PostModule | null = null;
  /** What the chain was made with (the grade, the AO samples and the see-through pass). */
  private postOptions: PostOptions | null = null;
  /** The glassware and the stirred liquids High's see-through pass draws (effectsPass.ts). */
  private readonly seeThrough: SeeThrough = {
    glass: () => this.finishes.glassMeshes(),
    showGlass: (shown) => this.finishes.showGlass(shown),
    stirred: () => this.containers.stirred(),
  };
  private readonly postSize = new THREE.Vector2();
  /** Roots of the rooms not drawn, left out of three's walk while a frame draws (outOfWalk.ts). */
  private readonly walk = new OutOfWalk();
  /** Rooms out of sight left undrawn and off the GPU (world/dormancy.ts, Settings). */
  private readonly sleep = new RoomSleep({
    walk: this.walk,
    on: () => this.game.roomSleep,
    rooms: () => this.residentRooms(),
    closers: () => {
      const out: { id: string; x: number; z: number; near?: number }[] = [];
      for (const entity of this.game.world.allEntities()) {
        if (!entity.item.slider && !entity.item.door) continue;
        const near = entity.item.slider?.near;
        out.push({
          id: entity.id,
          x: entity.pose.position[0],
          z: entity.pose.position[2],
          ...(near !== undefined ? { near } : {}),
        });
      }
      return out;
    },
    opening: (id) => Math.max(this.game.doors.fraction(id), this.game.sliders.fraction(id)),
    roomAt: (x, z) => this.game.world.roomAt(x, z)?.id ?? null,
    objectsOf: (roomId) => this.objectsOf(roomId),
    scene: this.scene,
    warm: (objects, wanted) => this.warmRoom(objects, wanted),
    hurry: () => {
      this.hurried = true;
      this.warming?.done(this.warming.frames);
      this.warming = null;
    },
    changed: () => {
      this.placeRoomLights();
      this.showWalls();
    },
  });
  /** A door opened on a room still waking: it is shown as it is (warmRoom). */
  private hurried = false;
  private readonly subscriptions = new Disposables();
  private focusedId: string | null = null;
  private readonly hands: HandsView;
  private readonly experiment: ExperimentView;
  /** The see-through displays shown near the player (Phase T-1a). */
  private readonly reveals = new Reveals();
  private readonly hemisphere = new THREE.HemisphereLight('#ffffff', '#56606b', 1.6);
  private readonly sun = new THREE.DirectionalLight('#ffffff', 1.4);
  /** Enhanced scenes only: a low light from the side the sun is not, no shadows — walls facing
   * different ways read apart, and fronts of desks and apparatus are not flat. */
  private readonly fill = new THREE.DirectionalLight('#dfe8f5', 0.7);
  private enhanced = false;
  /** Enhanced and the preset lights rooms by their fixtures (quality.ts `roomLights`). */
  private roomLit = false;
  /** Rooms whose light switch is off (its `lightsOff` state): their lights, glow and fixtures dark. */
  private readonly darkRooms = new Set<string>();
  /**
   * A dark room's surfaces take their indirect light (ambient, environment, reflections) at
   * SWITCHED_OFF_AMBIENT through this ambient-occlusion map, per room: a lit room seen through a
   * door keeps its own (applyDarkness).
   */
  private readonly unlit = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  /** Materials darkened in place (drawn only in dark rooms). */
  private readonly darkened = new Set<RoomLitMaterial>();
  /** A dark copy of each material a lit room draws too, and the meshes wearing one (→ original). */
  private readonly darkTwins = new Map<RoomLitMaterial, RoomLitMaterial>();
  private readonly twinned = new Map<THREE.Mesh, RoomLitMaterial>();
  /**
   * Entity materials by look and colour: 175 entities of the Physics Lab drew with 175 materials
   * of 21 looks, a material change (uniforms) between each two (2026-11-13, Low/Medium).
   */
  private readonly paints = new SharedMaterials<THREE.MeshStandardMaterial>();
  /** Something that changes which meshes are dark: applied once before the next frame. */
  private darknessDirty = false;
  /**
   * When (ms, performance.now) the rooms' shade is worked out (roomShade.ts): a while after the last
   * change, once, for a neighbour scene comes in over many frames and the work takes one of them.
   */
  private shadeAt = Infinity;
  /** Each built room's ceiling material (its glow goes with the room's lights). */
  private readonly ceilings = new Map<string, THREE.MeshStandardMaterial>();
  /** Enhanced scenes' key and fill: each room's own lights, in a fixed pool (roomLights.ts). */
  private readonly roomLights = new RoomLightPool(this.scene);
  /** The lights-on show as a lab's door opens (High: lightShow.ts), its room held dark. */
  private readonly show = new LightShow(this.scene, ({ sound, at }) =>
    this.game.events.publish('LightShowSound', { sound, position: [at[0], at[1], at[2]] }),
  );
  /** The show's room until its own lights are back in (its fixtures' glow off meanwhile). */
  private showDark: string | null = null;
  /** The show's room light, 0 dark to 1 as normal (its indirect light, the ambient there). */
  private showLight = 1;
  /** The door the show was opened through (its leaves' ids), and whether it has shut since. */
  private showDoor: { ids: readonly string[]; shut: boolean } | null = null;
  /**
   * The show room's lit materials, each drawn meanwhile by a copy darkened through its AO map (as
   * a switched-off room's), whose strength the show ramps: a uniform, never a program change.
   * Their programs are compiled with the lab's scene (prepareShow); all are given back at its end.
   */
  private readonly showTwins = new Map<RoomLitMaterial, RoomLitMaterial>();
  private readonly showSwapped = new Map<THREE.Mesh, RoomLitMaterial>();
  /** Each room light's row time in the show (by where it hangs), found once. */
  private readonly showRows = new Map<THREE.SpotLight, number>();
  private readonly showShare = (light: THREE.SpotLight): number => {
    const t = this.show.time;
    if (t === null) return 1;
    let row = this.showRows.get(light);
    if (row === undefined) {
      const { depths, times } = this.show.rows;
      row = nearestRow(this.show.depthOf(light.position.x, light.position.z), depths, times);
      this.showRows.set(light, row);
    }
    return lightShare(t, row);
  };
  private readonly watch: ShowWatch = {
    playing: true,
    paused: false,
    hidden: false,
    peerInRoom: false,
    switchedOff: false,
    doorShut: false,
    playerInRoom: false,
    supported: true,
  };
  /** Rooms lit this visit (shown, or stood in): no show again until their scene leaves. */
  private readonly shownRooms = new Set<string>();
  /** The player's body: its shadow, its reflection, and what the player sees looking down. */
  private readonly body: BodyView;
  /** The world's people (Phase Y: the hub's teacher). */
  private readonly npcActors: NpcActors;
  /** An emergency call answered (Phú 2026-11-13): the helicopter, the ceiling, the squad. */
  private readonly emergency: EmergencyView;
  /** The other players in the room (Phase M). */
  private readonly remotePlayers: RemotePlayers;
  /** The hub's learning progress board, drawn from the save. */
  private readonly progressBoard: ProgressBoard;
  private readonly periodicBoard: PeriodicBoard;
  /** The cabinets' stock, drawn with the decor (Phase N2). */
  private readonly stockView: StockView;
  /** The Physics hall's wall screen: the chosen experiment (Phase N2). */
  private readonly wallScreen: WallScreenView;
  /** The circuit bench's boards: sockets, parts, leads, readings (Phase E-1). */
  private readonly circuits: CircuitView;
  /** Fire, smoke and the extinguisher's jet (Phase E-2). */
  private readonly fire: FireView;
  /** A part slid by hand: its outline while aimed at, sparks where it strikes an end (Phase K). */
  private readonly handleView: HandleView;
  /** The player's phone in the hand (Phase E-2b). */
  private readonly phone: PhoneView;
  /** The hub laptop's screen and lights (Phase F-2). */
  private readonly laptop: LaptopView;
  /** The held lab tablet's screen (Phase N2). */
  private readonly tablet: TabletView;
  /** What the hub's teacher writes on a board (Phase Y-3). */
  private readonly boardWriting: BoardWriting;
  /** The held object's see-through copy where a set-down would put it, and whose it is. */
  private ghost: THREE.Object3D | null = null;
  private ghostOf: string | null = null;
  /** Mirrors' reflections, at `mirrorScale` of the drawing buffer (the preset's). */
  private readonly mirrors: Mirrors;
  /** The card readers beside walk-through doors (Phase H-3). */
  private readonly readers = new CardReaders();
  /** Lit bilingual header signs on sealed coming-soon room portals (Phase N11). */
  private readonly comingSoonSigns = new ComingSoonSigns();
  /** Modern station parts-shelf signs and rounded tier chips in the Physics wing (N11, 2026-12-14). */
  private readonly shelfSigns = new ShelfSigns();
  private mirrorScale = 0;
  private readonly bufferSize = new THREE.Vector2();
  /** The eye (bobbed, before a shake) the mirrors measure their range from this frame. */
  private readonly mirrorEye = new THREE.Vector3();
  /** The pictures of floors and ceilings (enhanced), one for all rooms alike, kept once made. */
  private readonly shellImages = new Map<FloorLook | 'ceiling', ShellImage | null>();
  /** The prefiltered room light (graphics quality), made once on first use, then kept. */
  private environment: THREE.Texture | null = null;
  /** High: each room's reflections, captured from it once (startCapture, captureStep), while it is resident. */
  private readonly roomEnvironments = new Map<string, THREE.Texture>();
  /** The captured room reflecting now (High), or null for the generated one. */
  private reflectedRoom: string | null = null;
  private reflectionClock = 0;
  /** A room's reflections being captured, a cube face a frame (captureStep). */
  private capture: {
    readonly roomId: string;
    readonly target: THREE.WebGLCubeRenderTarget;
    readonly cube: THREE.CubeCamera;
    face: number;
  } | null = null;
  /** What the preset changes on materials and textures (finishes.ts), applied as things come. */
  private readonly finishes: Finishes;
  /** The physical lab's glassware: glass, liquid, mark and stopper, drawn from container state. */
  private readonly containers: ContainerViews;
  /** What the held object can act on, outlined (Phase A, A2); version trackers drawn last. */
  private readonly outlines = new Outlines();
  private outlinedHeld = -1;
  private outlinedGuide = -1;
  /** The guided task's way on the floor (A5) and fixed placement slot outline; `guided`: version drawn. */
  private readonly floorPath = new FloorPath();
  private readonly guideSlot = new GuideSlotView();
  private guided = -1;
  private readonly outlineIds: string[] = [];
  /** Soft shadows under free-standing glass vessels (Medium and up): one instanced draw. */
  private readonly contact = new ContactShadows();
  /** The experiment group's children when last adopted (its lanes come with a run's view). */
  private lanes = -1;
  private lastLane: THREE.Object3D | null = null;
  /**
   * The canvas's size in device pixels as the browser composites it (`device-pixel-content-box`),
   * once known: the drawing buffer is sized from it exactly (render-quality audit F8).
   */
  private deviceBox: { width: number; height: number } | null = null;
  private observed = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly game: Game,
    /** The page's canvas, in `host` (main.ts makes it). */
    private readonly canvas: HTMLCanvasElement,
    /** Whether a panel lies over the whole view (RendererHost). */
    private readonly coversWorld: () => boolean = () => false,
  ) {
    this.life = new LifeWatch(game, coversWorld);
    this.camera = new THREE.PerspectiveCamera(game.config.graphics.fov, 1, 0.05, 200);
    this.camera.rotation.order = 'YXZ';
    this.hands = new HandsView(game);
    this.body = new BodyView(game);
    this.boardWriting = new BoardWriting(this.scene, game);
    this.npcActors = new NpcActors(
      this.scene,
      game,
      this.contact,
      (partId, out) => this.explainPart(partId, out),
      (x, z) => {
        // Outside every room (a corridor of no room): drawn, as before.
        const room = this.game.world.roomAt(x, z);
        return room === null || this.sleep.isVisible(room.id);
      },
    );
    this.emergency = new EmergencyView(this.scene, game, this.contact, {
      ceilingOf: (roomId) => this.ceilingOf(roomId),
      hide: (entityId, hidden) => {
        const view = this.views.get(entityId);
        if (view) this.showView(view, !hidden);
        else this.decor.hide(entityId, hidden);
      },
      // Its own view's twin (sharing geometry and materials), or its decor batch's.
      copyOf: (entityId) => this.views.get(entityId)?.group.clone() ?? this.decor.copyOf(entityId),
      sky: () => this.palette.finish('outside-sky').color,
      prepare: (roots) => {
        // As a neighbour scene's parts: for the frame's target (High's composer), in batches.
        const renderer = this.renderer;
        if (!renderer) return;
        const objects: THREE.Object3D[] = [];
        for (const root of roots) {
          root.traverse((o) => {
            if ((o as Partial<THREE.Mesh>).material) objects.push(o);
          });
        }
        this.compileOnly(renderer, objects, COMPILE_BATCH).catch((error: unknown) =>
          this.game.log.warn('Emergency shaders did not compile', error),
        );
      },
    });
    this.remotePlayers = new RemotePlayers(this.scene, game, this.contact);
    this.progressBoard = new ProgressBoard(this.scene, game);
    this.stockView = new StockView(
      this.decor,
      game,
      (roomId) => this.sceneOf(roomId),
      (item) => this.partsOf(item),
    );
    this.wallScreen = new WallScreenView(this.scene, game);
    this.periodicBoard = new PeriodicBoard(this.scene, game, (texture) =>
      this.device?.initTexture(texture),
    );
    this.fire = new FireView(this.scene, game);
    this.handleView = new HandleView(this.scene, game, (id) => this.views.get(id)?.group ?? null);
    this.phone = new PhoneView(this.scene, game);
    this.laptop = new LaptopView(this.scene, game);
    this.tablet = new TabletView(game);
    this.circuits = new CircuitView(this.scene, game, this.palette, this.props, this.fire.smoke);
    this.mirrors = new Mirrors(
      this.hands.group,
      (on) => this.body.reflecting(on),
      (target, wanted) => this.compileReflected(target, wanted),
    );
    this.experiment = new ExperimentView(game);
    // A launcher's trail and marks made for a scene being attached: compiled with it (holdForAttach).
    this.experiment.made = (stationId, objects) => {
      const roomId = game.world.entity(stationId)?.roomId;
      if (roomId !== undefined) this.holdForAttach(roomId, objects);
    };
    this.assemblyStage = new AssemblyStage(game, (id) => this.views.get(id)?.group ?? null);
    this.finishes = new Finishes(QUALITY[game.graphicsQuality]);
    this.decor.mode = decorMode(game.graphicsQuality, this.staticBatches);
    this.containers = new ContainerViews({
      source: game.stations,
      pour: game.liquids,
      nameOf: (entity) => game.texts.of(entity.item, 'displayName'),
    });
  }

  init(): void {
    const renderer = this.makeWebgl(this.canvas);
    this.renderer = renderer;
    // Under High, its chunk on its way now: by the first scene's load it is here, and the chain is
    // made and compiled for during the load, not in the lab's first frames.
    if (QUALITY[this.game.graphicsQuality].post) this.fetchPost();
    if (QUALITY[this.game.graphicsQuality].surfaces) this.syncSurfaces(true);
    // A software renderer (no GPU) draws room lights at half the frame rate of the one-light
    // model: it is the default there unless the player picked a preset (quality.ts).
    const gl = renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    this.game.softwareRenderer = SOFTWARE_RENDERER.test(name);
    this.game.gpuName = name;
    // Without a graphics card every pixel's shade is the processor's work: a fifth more a frame (#481).
    if (!this.game.softwareRenderer) shadeRoomsOf(renderer);
    if (SOFTWARE_RENDERER.test(name)) {
      this.game.preferGraphicsQuality('low', `a software renderer (${name})`);
    } else if (INTEGRATED_GPU.test(name)) {
      // A laptop's processor graphics: Medium's shadows and room lights over 2× its pixels were
      // what made it slow (Phú's friend, 2026-11-10).
      this.game.preferGraphicsQuality('low', `graphics built into the processor (${name})`);
    }
    this.setUpDevice(renderer);
    if (!renderer.extensions.has('WEBGL_multi_draw')) {
      this.staticBatches = false;
      this.decor.mode = 'instanced';
    }

    this.worldBackground = new THREE.Color('#151a20');
    this.scene.background = this.worldBackground;
    this.scene.add(this.assemblyStage.group);
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.assemble();
    this.setLighting('basic');

    const resize = () => this.resize();
    window.addEventListener('resize', resize);
    this.subscriptions.add(() => window.removeEventListener('resize', resize));
    const restored = () => this.contextRestored();
    this.canvas.addEventListener('webglcontextrestored', restored);
    this.subscriptions.add(() => this.canvas.removeEventListener('webglcontextrestored', restored));
    this.observeDevicePixels();
    this.resize();

    const s = this.subscriptions;
    s.add(watchMotion(() => this.followMotion()));
    this.followScenes(s);
    s.add(this.game.addAttachSettle((sceneId) => this.precompile(sceneId)));
    // A world entry is shown once its scene is ready for its first frame (prepareEntry).
    s.add(this.game.addLoadSettle(() => this.entryReady));
    this.followEntities(s);
    this.hands.attach(s);
    this.body.attach(s);
    this.experiment.attach(s);
    this.followAssembly(s);
  }

  /** A restored context has no programs, and nothing once drawn into a texture and kept. */
  private contextRestored(): void {
    this.mirrors.remake();
    this.environment?.dispose();
    this.environment = null;
    this.pmrem?.dispose();
    this.pmrem = null;
    this.dropRoomReflections(); // the generated room is made anew, the captured ones as visited
    this.shadowCache?.invalidate();
  }

  /** Less motion asked for, or no more: what moves by itself follows during play too. */
  private followMotion(): void {
    const still = prefersReducedMotion();
    this.darkroomGlow.still = still;
    this.skyGlass.still = still;
    this.sunlight.still = still;
    this.eyes.still = still;
    this.stationLight.still = still;
    this.ambientTools.still = still;
    this.npcActors.reduced = still;
  }

  /** The device drawing now (null before init and after dispose). */
  private get device(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  private makeWebgl(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: this.game.config.graphics.antialias,
        stencil: true, // outlines draw outside their object's silhouette (outlines.ts)
      });
    } catch (error) {
      throw new Error('WebGL is not available in this browser', { cause: error });
    }
    // three checks each new program's link and compile status the first time it is used: a
    // synchronous query that waits for the GPU process to finish every program queued before it.
    // ANGLE/D3D11 compiles the lit materials in ~200 ms each, so a door's shaders, compiled in the
    // background, stalled the page that long (Phase G trace: GetShaderiv waiting on the command
    // buffer). The checks only report errors: off, as three recommends for production.
    renderer.debug.checkShaderErrors = false;
    renderer.localClippingEnabled = true; // a container's liquid is cut by its level plane
    depthOnlyShadows(renderer); // no unread colour texture on the shadow maps (N11, 2026-12-13)
    // For the frame-rate watch (N11) and the dynamic resolution (N11 Tier 2).
    timeGpuFrames(renderer, (ms) => {
      this.qualityWatch.gpu(ms);
      if (this.resolutionOn && this.resolution.frame(ms)) this.resolutionChanged = true;
    });
    return renderer;
  }

  /** What the device draws with. Shadows are cast only where a scene asks (setLighting). */
  private setUpDevice(device: THREE.WebGLRenderer): void {
    device.shadowMap.enabled = true;
    device.shadowMap.type = THREE.PCFShadowMap;
  }

  /** What the scene always holds, without WebGL (quality.test.ts builds the same scene). */
  private assemble(): void {
    // The camera joins the scene so the first-person hands attached to it are drawn.
    this.camera.add(this.hands.group);
    this.scene.add(
      this.hemisphere,
      this.sun,
      this.sun.target,
      this.fill,
      this.fill.target,
      this.rooms,
      this.camera,
      this.experiment.group,
      this.body.group,
      this.mirrors.group,
      this.readers.group,
      this.comingSoonSigns.group,
      this.shelfSigns.group,
      this.contact.mesh,
      this.containers.group,
      this.outlines.warm,
      this.outlines.markers,
      this.stockView.anchors,
      this.floorPath.mesh,
      this.guideSlot.group,
    );
    // Lights are seen from the warm layer too: three keys a program by the lights, so a warm draw
    // without them would compile programs nothing else uses.
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Light)) return;
      object.layers.enable(WARM_LAYER);
      if (object instanceof THREE.SpotLight || object instanceof THREE.DirectionalLight) {
        this.shadowLights.push(object);
        object.shadow.camera.layers.enable(SHADOW_LAYER); // the body's shadow-only meshes
      }
    });
    const cache = new ShadowCache(this.shadowLights);
    cache.minInterval = 1 / QUALITY[this.game.graphicsQuality].shadowRateHz;
    this.shadowCache = cache;
    // After three's matrix update, before its shadow pass; once, on the frame's own draw (not a
    // mirror's, a room reflection's or the AO's, which draw no shadows).
    this.scene.onBeforeRender = () => {
      if (!this.shadowArmed) return;
      this.shadowArmed = false;
      cache.update(this.scene, performance.now() / 1000);
    };
  }

  update(dt: number): void {
    const { session } = this.game.state;
    const covered = this.coversWorld();
    if (session.paused || session.phase !== 'playing' || this.warming || this.building || covered) {
      this.qualityWatch.reset();
    } else if (this.qualityWatch.frame(dt)) this.tooSlow();
    this.followResolution();
    // A scene being built, its spawning spread over frames (SceneManager.spawnLoaded): nothing is
    // drawn until it has loaded, the last frame (or the entering transition) stays on the screen;
    // drawn half-built, each frame would compile its new programs itself (2026-12-13, N11 loading).
    if (session.phase === 'loading' || this.building) return;
    // (Not while warming: a world being prepared draws its warm-up batches every frame.)
    if ((session.paused || session.phase === 'menu' || covered) && !this.warming) {
      const now = performance.now();
      if (now - this.idleDrawnAt < 1000 / IDLE_HZ) {
        this.idleDt += dt;
        return;
      }
      this.idleDrawnAt = now;
    } else this.idleDrawnAt = -Infinity; // the first idle frame is drawn
    dt += this.idleDt;
    this.idleDt = 0;
    this.followShow(dt);
    if (this.darknessDirty) this.applyDarkness(); // what is drawn, not how: before WebGL too
    if (performance.now() >= this.shadeAt) this.shadeRooms();
    this.detail.update(DETAIL_BUDGET_MS); // High's detailed parts, a few at a time
    // The hub's sky by the time of day: repainted once a game minute (0.625 s), not every frame.
    const clockS = this.game.state.world.clockS;
    if (Math.abs(clockS - this.skyPaintedAt) >= DAY_S / 1440) {
      this.skyPaintedAt = clockS;
      paintSky(this.palette.finish('outside-sky'), clockS);
    }
    this.skyGlass.update(clockS, dt * (1 - this.life.quiet));
    this.followSun(clockS, dt);
    const device = this.device;
    if (!device) return;
    const p = this.game.state.player;
    const { physics } = this.game;
    // Positions physics steps are drawn blended between its last two steps (renderPlayer,
    // renderPose), so they move evenly at any frame rate; the view turns with the latest input.
    // Its own array: drawnPosition is reused for every dynamic body below, before the body stands.
    const feet = physics.renderPlayer(this.drawnFeet);
    // The eye, leaned in along the view as the player system eased it (gameplay/player/lean.ts),
    // or, climbing onto/down from a bench, the eye of the body bowed over it as BodyView draws it.
    if (p.climb) {
      const cp = sampleClimbPose(p.climb, p.height, this.climbPose);
      const bodyYaw = climbBodyYaw(p.climb, p.yaw);
      const eye = climbEye(cp, p.climb, p.eyeHeight, p.height, feet, bodyYaw, p.yaw, this.climbEye);
      this.camera.position.set(eye[0], eye[1], eye[2]);
    } else {
      leanDirection(p.yaw, p.pitch, this.lean);
      this.camera.position.set(
        feet[0] + this.lean[0] * p.lean,
        // A heavy load's step: the eye dips as each foot comes down (0 for none or a light one).
        feet[1] + p.eyeHeight + this.lean[1] * p.lean - p.carry.dip,
        feet[2] + this.lean[2] * p.lean,
      );
    }
    // Sitting or lying (Phase F-1): the view from the seat or the pillow; getting up, eased back
    // to the eye (a start from sleep goes faster: it began part way).
    if (p.rest) this.camera.position.fromArray(p.rest.eye);
    else if (p.rising) {
      const t = p.rising.t * p.rising.t * (3 - 2 * p.rising.t);
      const [x, y, z] = p.rising.from;
      this.camera.position.set(
        x + (this.camera.position.x - x) * t,
        y + (this.camera.position.y - y) * t,
        z + (this.camera.position.z - z) * t,
      );
    }
    // The view bobs and sways with the steps (`viewBob.ts`, as the settings ask), and a stumble
    // moves it as the body pitches onto a bench or falls (`stumble.ts`). Drawing only: the
    // player's position, yaw and pitch, and every aim and interaction ray, stay at the unbobbed eye.
    const stumble = p.stumble ?? null;
    // The unbobbed eye: what anything derived from the camera other than drawing reads.
    this.eyeAt.copy(this.camera.position);
    const level = this.game.controls.viewBob;
    let viewPitch = p.pitch + p.glance;
    let viewYaw = p.yaw;
    let viewRoll = 0;
    if (level === 'off') {
      this.bob.reset(); // no offsets at all
    } else {
      const { gait } = this.game.gait;
      const bob = this.bob.update(
        dt,
        gait.phase,
        gait.speed,
        p.grounded && p.rest === null && p.rising === null && p.climb === null && stumble === null,
        level,
      );
      const yawSin = Math.sin(p.yaw);
      const yawCos = Math.cos(p.yaw);
      this.camera.position.x += yawCos * bob.x;
      this.camera.position.y += bob.y;
      this.camera.position.z -= yawSin * bob.x;
      viewPitch += bob.pitch;
      viewRoll = bob.roll;
    }
    if (stumble) {
      // From the drawn head's eye (`stumbleEye`: the body turned as BodyView turns it, the head
      // as far as it turns), never from where the standing eye would be moved along the fall.
      const pose = sampleStumble(stumble, feet, p, this.stumblePose);
      const bodyYaw = stumbleBodyYaw(stumble, p.yaw);
      viewYaw = stumbleViewYaw(bodyYaw, p.yaw);
      const eye = stumbleEye(pose, p.eyeHeight, feet, bodyYaw, viewYaw, this.stumbleEye);
      this.camera.position.x += eye[0] - feet[0];
      this.camera.position.y += eye[1] - feet[1] - p.eyeHeight;
      this.camera.position.z += eye[2] - feet[2];
      viewPitch += (pose.look - viewPitch) * pose.hold + pose.dip;
      viewRoll += pose.roll;
      // A hard landing (`hurt.ts`, as the settings ask): the view jolts the way the body fell
      // (back from its facing), and sways getting up — as much as the view bob lets it.
      if (this.game.controls.hurtEffect) {
        const hurt = sampleHurt(stumble, hurtMotion(level), this.hurt);
        this.camera.position.x += Math.sin(stumble.facing) * hurt.jolt;
        this.camera.position.y -= 0.5 * Math.abs(hurt.jolt);
        this.camera.position.z += Math.cos(stumble.facing) * hurt.jolt;
        viewPitch += hurt.kick;
        viewRoll += hurt.sway;
      }
    }
    device.getDrawingBufferSize(this.bufferSize);
    if (this.show.roomId !== null) {
      this.show.viewport(this.bufferSize.x, this.bufferSize.y, device.getPixelRatio());
    }
    this.mirrors.setScale(this.mirrorScale, this.bufferSize.x, this.bufferSize.y);
    this.mirrorEye.copy(this.camera.position); // the eye a mirror's range is measured from
    // (Clamped only while a stumble tilts it: otherwise the pitch is drawn as it always was.)
    if (stumble)
      viewPitch = THREE.MathUtils.clamp(viewPitch, -STUMBLE_MAX_PITCH, STUMBLE_MAX_PITCH);
    this.camera.rotation.set(viewPitch, viewYaw, viewRoll);
    this.emergency.shake(this.camera); // a blast or a slap
    this.circuits.flinch(this.camera, hurtMotion(level)); // a capacitor bursting near
    this.emergency.stunned(device.domElement);
    // The close-inspection view: the field of view the player system has eased to.
    const fov = inspectFov(this.game.config.graphics.fov, this.game.player.inspectAmount);
    if (fov !== this.camera.fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.followSleep(dt, feet[0], feet[2]);
    this.followRoomReflections(dt, feet[0], feet[2]);
    this.captureStep();
    this.hands.update(dt);
    this.experiment.update(dt);
    this.reveals.update(dt, feet[0], feet[2]);
    this.slideLeaves(dt);
    for (const view of this.hingedViews) this.turnLeaves(view);
    this.water.update(dt);
    this.darkroomGlow.update(dt, this.roomVisible);
    this.life.update(dt);
    this.stationLight.update(dt, this.life);
    device.toneMappingExposure = this.eyes.update(
      dt,
      this.game.world.roomAt(feet[0], feet[2])?.dark === true,
    );
    for (const ambient of this.ambients) ambient.update(dt, this.life, this.roomVisible);
    const carry = p.carry;
    for (const view of this.dynamicViews) {
      const { group, entity } = view;
      const blended = physics.renderPose(entity.id, this.drawnPosition, this.drawnRotation);
      group.position.fromArray(blended ? this.drawnPosition : entity.pose.position);
      group.quaternion.fromArray(blended ? this.drawnRotation : entity.pose.rotation);
      // A heavy object just set down shivers on its table and settles (drawing only).
      if (carry.shakeId === entity.id) group.position.y += settleShake(carry.shakeT, carry.shakeKg);
      this.rest(view, this.game.interaction.heldId === entity.id);
    }
    // The body after what it holds is posed: its hands close on the held object where it is drawn.
    const heldId = this.game.interaction.heldId;
    // The phone, when it is out, is what the hand holds (it is never a world object).
    this.phone.update(this.camera);
    const held = heldId === null ? this.phone.held : (this.views.get(heldId) ?? null);
    // A held lab tablet's screen, on its face where it is drawn now.
    this.tablet.update(
      dt,
      this.camera,
      heldId === null ? null : (this.views.get(heldId)?.group ?? null),
    );
    this.body.foamy = this.hands.foamy;
    this.body.update(dt, feet, this.camera, this.hands.roots, this.hands.posing, held);
    this.placeGhost();
    // Resting, the body stays standing where the player was: not drawn from the seat or the bed.
    this.body.group.visible = p.rest === null;
    this.npcActors.update(dt);
    this.emergency.update(dt, this.canvas.height || 720, this.camera.fov);
    this.remotePlayers.update(dt);
    this.boardWriting.update();
    this.progressBoard.update(dt);
    this.wallScreen.update(dt);
    this.periodicBoard.update(dt);
    this.circuits.update(dt, this.canvas.height || 720, this.camera.fov, this.drawnAt);
    this.laptop.update(dt);
    this.fire.update(dt, this.canvas.height || 720, this.camera.fov);
    this.frameExplain(dt);
    // Phase N8a: the assembly view's close-up, the world cut away behind it onto a plain backdrop.
    const framed = this.assemblyStage.update(this.camera, dt);
    if (framed) {
      this.hands.group.visible = false;
      this.body.group.visible = false;
    }
    // The piece in hand hangs before the player's eye, between the close-up and the apparatus:
    // hidden while framed (its box shows on the socket it would go on instead).
    const inHand = framed && heldId !== null ? (this.views.get(heldId) ?? null) : null;
    if (inHand !== this.hiddenInHand) {
      if (this.hiddenInHand) this.showView(this.hiddenInHand, true);
      if (inHand) this.showView(inHand, false);
      this.hiddenInHand = inHand;
    }
    this.scene.background =
      this.assemblyStage.blend >= 1 ? this.studioBackground : this.worldBackground;
    const isolate =
      this.assemblyStage.blend >= 1 ? (this.game.state.session.assembly?.stationId ?? null) : null;
    if (isolate !== this.isolated) this.isolate(isolate, heldId);
    this.placeActed();
    this.containers.update(dt);
    this.outline(dt);
    // A run's lane (its tape) joins the experiment group after its view: its finish then. The
    // last child too: one lane removed and another added in a frame keep the count.
    const lanes = this.experiment.group.children;
    const last = lanes[lanes.length - 1] ?? null;
    if (lanes.length !== this.lanes || last !== this.lastLane) {
      this.lanes = lanes.length;
      this.lastLane = last;
      this.finishes.adopt(this.experiment.group);
      this.adoptHigh(this.experiment.group);
    }
    this.finishes.update(dt, this.camera.position);
    // The usual frame interval, learnt while nothing is being warmed (the warm-up's yardstick).
    if (!this.warming && !covered && dt > 0) this.frameDt += (dt - this.frameDt) * 0.05;
    // The rooms not drawn (asleep, or awake behind a shut door: roomSleep.ts) left out of three's
    // walk while the frame draws: their matrices, render lists and shadow passes (outOfWalk.ts,
    // N11 round 4, 2026-12-14). Not while a warm-up is under way: it draws what it warms wherever
    // it stands (a room of a scene being attached may be laid asleep or hidden meanwhile).
    if (!this.warming) this.walk.begin();
    try {
      this.drawFrame(device, dt);
    } finally {
      this.walk.end();
    }
    // Phase N8a: the inspect window's piece or the completed model, in its rectangle, over it all.
    if (this.studio.active) {
      withoutRoomShade(() => {
        device.toneMappingExposure = EXPOSURE; // it stands in no room, dark or lit
        this.studio.render(device, this.host.clientWidth, this.host.clientHeight);
      });
    }
  }

  /**
   * The rooms drawn this frame (roomSleep.ts), then what follows them: a mirror is drawn only in a
   * room drawn, judged by this frame's rooms — before (perf audit 2026-12-16, review), the mirrors
   * read the last frame's, a reflection a frame late in a room just drawn. The people (npcActors)
   * read the rooms later in the frame, after this, already this frame's.
   */
  private followSleep(dt: number, x: number, z: number): void {
    this.sleep.update(dt, x, z);
    this.mirrors.update(this.mirrorEye, this.roomVisible);
  }

  /** The frame's renders: a warm-up batch, then the world (and the city under a glass floor). */
  private drawFrame(device: THREE.WebGLRenderer, dt: number): void {
    if (this.renderer) this.warmStep(this.renderer, dt);
    this.syncCity(dt);
    const city = this.cityInView();
    // Its traffic stands with less motion asked for.
    if (city) {
      city.update(this.camera, this.game.state.world.clockS, this.ambientTools.still ? 0 : dt);
    }
    const background = this.scene.background;
    if (city) this.scene.background = null; // a colour background would clear the city away
    this.shadowArmed = true;
    try {
      if (this.post) {
        this.post.setUnder(city?.scene ?? null, city?.camera ?? null);
        // Coloured as the room the player stands in, by the time of day.
        const [px, , pz] = this.game.state.player.position;
        const grade = this.game.world.roomAt(px, pz)?.grade ?? 'neutral';
        this.post.render(dt, grade, daylight(this.game.state.world.clockS));
      } else if (city) {
        device.render(city.scene, city.camera);
        device.autoClear = false;
        device.clearDepth();
        device.render(this.scene, this.camera);
      } else device.render(this.scene, this.camera);
    } finally {
      this.shadowArmed = false;
      device.autoClear = true;
      this.scene.background = background;
    }
  }

  // ---- Phase N8a: the assembly view and the inspect window ------------------------------------

  /**
   * Phase N8c: framed, the close-up shows the apparatus alone on its backdrop — the rooms' shells
   * (floors, walls, ceilings: a pendulum's corner stood right behind it) and every entity's view
   * clear of the sphere round it (the neighbouring stations, stools, cabinets, the next bench) are
   * hidden, the bench under it kept (a table); closed, each is shown again as its states say
   * (`refresh`). On opening and closing only, never per frame.
   */
  private isolate(stationId: string | null, heldId: string | null): void {
    for (const id of this.isolatedViews) this.refresh(id);
    this.isolatedViews.length = 0;
    this.isolated = stationId;
    this.rooms.visible = stationId === null;
    if (stationId === null) return;
    const radius = this.assemblyStage.focus(this.focusAt) * ISOLATE_MARGIN;
    const [cx, cy, cz] = this.focusAt;
    for (const [id, view] of this.views) {
      if (id === stationId || id === heldId || !view.group.visible) continue;
      const { position } = view.entity.pose;
      const [w, h, d] = view.entity.item.visual.size;
      const reach = Math.hypot(w, h, d) / 2 + radius;
      const dx = position[0] - cx;
      const dy = position[1] - cy;
      const dz = position[2] - cz;
      if (dx * dx + dy * dy + dz * dz <= reach * reach) continue;
      this.showView(view, false);
      this.isolatedViews.push(id);
    }
  }

  /** The views' events: the close-up's sockets read again, the studio's model chosen again. */
  private followAssembly(s: Disposables): void {
    const { events } = this.game;
    const sockets = () => this.assemblyStage.refresh();
    for (const name of ['AssemblyOpened', 'ExperimentStationChanged', 'ObjectGrabbed'] as const) {
      s.add(events.subscribe(name, sockets));
    }
    s.add(events.subscribe('ObjectReleased', sockets));
    // Owner's feedback 2026-12-04: a piece set down by the apparatus changes the next action; a
    // piece fitted by a drop is outlined growing out (the snap).
    s.add(
      events.subscribe('ObjectSettled', () => {
        if (this.game.state.session.assembly) sockets();
      }),
    );
    s.add(
      events.subscribe('AssemblyDragChanged', ({ entityId }) => {
        this.assemblyStage.rememberPickup(entityId);
      }),
    );
    s.add(
      events.subscribe('AssemblyDropped', ({ stationId, entityId, result }) => {
        sockets();
        if (result === 'fitted' || result === 'wrong') {
          this.assemblyStage.snapAt(entityId);
          this.assemblyStage.playHandAction(
            entityId,
            this.game.assembly.attachKindOf(stationId, entityId),
            false,
          );
        }
      }),
    );
    s.add(
      events.subscribe('EntityStateChanged', ({ entityId, key, value }) => {
        const open = this.game.state.session.assembly;
        if (!open || open.completed) return;
        if (key === 'mount' && typeof value === 'string' && value !== '') {
          // Click/E fit in assembly view (drag-drop plays on AssemblyDropped).
          if (!this.game.assembly.dragging && this.assemblyStage.animatingEntity !== entityId) {
            this.assemblyStage.playHandAction(
              entityId,
              this.game.assembly.attachKindOf(open.stationId, entityId),
              false,
            );
          }
        } else if (key === 'finish' && typeof value === 'number' && value > 0) {
          const action = this.game.stations.fitState(entityId)?.fit.finish[value - 1];
          if (action) {
            this.assemblyStage.playHandAction(entityId, attachKindForFinish(action.kind), true);
          }
        }
      }),
    );
    const studio = () => this.syncStudio();
    for (const name of [
      'AssemblyOpened',
      'AssemblyChanged',
      'AssemblyClosed',
      'InspectOpened',
      'InspectClosed',
    ] as const) {
      s.add(events.subscribe(name, studio));
    }
  }

  /**
   * What the studio shows: the held piece while its inspect window is open, else the open assembly
   * view's completed model while it is asked for, else nothing; built when that changes.
   */
  private syncStudio(): void {
    const { session } = this.game.state;
    const examine = session.examine ?? null;
    const assembly = session.assembly ?? null;
    const subject = examine
      ? 'piece:' + examine
      : assembly?.completed
        ? 'done:' + assembly.stationId
        : null;
    if (subject !== this.studioSubject) {
      this.studioSubject = subject;
      this.studio.clear();
      const examineItem = examine ? this.game.inspect.item() : null;
      const model = examine
        ? (this.copyOfView(examine) ?? (examineItem ? this.storedPiece(examineItem) : null))
        : assembly?.completed
          ? this.completedModel(assembly.stationId)
          : null;
      if (model) this.studio.show(model, this.scene.environment);
    }
    this.studio.setRect(
      examine ? this.studioRects.inspect : assembly?.completed ? this.studioRects.completed : null,
    );
  }

  /** A copy of an entity's view (its geometry and materials shared) in its own frame, or null. */
  private copyOfView(entityId: string): THREE.Object3D | null {
    const view = this.views.get(entityId);
    if (!view) return null;
    const copy = view.group.clone(true);
    copy.position.set(0, 0, 0);
    copy.quaternion.identity();
    copy.visible = true;
    return copy;
  }

  /**
   * The open assembly view's apparatus as completed: a copy of its own view with, on each socket its
   * pieces go on, a copy of that piece's view (any of its placed pieces drawn in the world) or, for
   * one still in its store, its model (`storedPiece`) — square on the socket, as it is fitted
   * right. (The parts a circuit plugs in are not drawn.)
   */
  private completedModel(stationId: string): THREE.Object3D | null {
    const apparatus = this.copyOfView(stationId);
    if (!apparatus) return null;
    const model = new THREE.Group();
    model.add(apparatus);
    for (const socket of this.game.assembly.sockets()) {
      if (socket.piece === null || socket.holder.id !== stationId || !socket.placed) continue;
      const item = socket.placed.item;
      const piece =
        this.copyOfView(socket.placed.entityId) ?? (item ? this.storedPiece(item) : null);
      if (!piece) continue;
      piece.position.set(socket.mount.at[0], socket.mount.at[1], socket.mount.at[2]);
      model.add(piece);
    }
    return model;
  }

  /**
   * A piece still in its store, for the studio (Phase N8b): its prop, as the world draws it — the
   * prop cache's geometry and the palette's materials, shared and never freed by the studio — or,
   * for an item without one, a plain box of its size and colour, the studio's own (freed on close).
   */
  private storedPiece(item: ItemDefinition): THREE.Object3D {
    const { visual } = item;
    const parts = visual.prop ? this.props.get(visual.prop, visual.size) : null;
    const body = parts?.find((part) => part.finish === 'body' && !part.hinge);
    if (parts && body) {
      const mesh = new THREE.Mesh(
        body.geometry,
        this.palette.surface(visual.color, visual.material),
      );
      attachParts(mesh, parts, item, this.palette);
      return mesh;
    }
    const [w, h, d] = visual.size;
    const geometry = new THREE.BoxGeometry(w, h, d);
    const material = new THREE.MeshStandardMaterial({ color: visual.color, roughness: 0.7 });
    this.studio.own(geometry, material);
    return new THREE.Mesh(geometry, material);
  }

  /** Phase N8a: where a view wants the studio drawn (CSS px of the host), or nowhere. */
  studioRect(kind: 'inspect' | 'completed', rect: StudioRect | null): void {
    this.studioRects[kind] = rect;
    this.syncStudio();
  }

  /**
   * Phase N8a: the studio turned (a drag), nearer (a wheel), slid (a pan); owner's request
   * 2026-12-07, as Onshape: a press at (x, y) CSS px of the host picks what the drag turns round,
   * the wheel zooms towards the point under (x, y).
   */
  studioGrab(x: number, y: number): void {
    this.studio.grab(x, y);
  }

  studioOrbit(dx: number, dy: number): void {
    this.studio.orbit(dx, dy);
  }

  studioZoom(deltaY: number, x: number, y: number): void {
    this.studio.zoom(deltaY, x, y);
  }

  studioPan(dx: number, dy: number): void {
    this.studio.pan(dx, dy);
  }

  /** Phase N8a: the close-up turned, nearer, slid (as the studio), and drawn aside of the column. */
  assemblyGrab(x: number, y: number): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    this.assemblyStage.grab(x, y, w, h, this.camera, this.shownViews());
  }

  assemblyOrbit(dx: number, dy: number): void {
    this.assemblyStage.orbit(dx, dy);
  }

  assemblyZoom(deltaY: number, x: number, y: number): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    this.assemblyStage.zoom(deltaY, x, y, w, h, this.camera, this.shownViews());
  }

  assemblyPan(dx: number, dy: number): void {
    this.assemblyStage.pan(dx, dy, this.host.clientHeight);
  }

  /** The entity views drawn now (the close-up's apparatus and what is round it), for a pick. */
  private shownViews(): readonly THREE.Object3D[] {
    const roots = this.pickRoots;
    roots.length = 0;
    for (const view of this.views.values()) if (view.group.visible) roots.push(view.group);
    return roots;
  }

  assemblyShift(x: number, y: number): void {
    this.assemblyStage.shift(x, y);
  }

  /**
   * Owner's feedback 2026-12-04: where the next action points on the model (the piece to finish,
   * the socket to fill), CSS px of the host, into `out`; false when nothing is in view. Per frame.
   */
  assemblyAnchor(out: [number, number]): boolean {
    return this.assemblyStage.anchor(
      this.camera,
      this.host.clientWidth,
      this.host.clientHeight,
      out,
    );
  }

  /** Whether an entity's view is drawn now (the close-up hides the room clear of the apparatus). */
  viewShown(entityId: string): boolean {
    return this.views.get(entityId)?.group.visible === true;
  }

  /** Phase N8a: the pointer's ray at (x, y) CSS px of the host through the close-up's camera. */
  assemblyRay(x: number, y: number, origin: Vec3, dir: Vec3): boolean {
    return this.assemblyStage.ray(
      x,
      y,
      this.host.clientWidth,
      this.host.clientHeight,
      this.camera,
      origin,
      dir,
    );
  }

  /**
   * The city follows the player: loaded when they stand in a glass-floored room or within CITY_NEAR_M
   * of it, its scene attached for the door ahead (there when the door opens: loaded from the first
   * step inside, the glass was black for 0.7 s), freed CITY_LINGER seconds after they are farther.
   */
  private syncCity(dt: number): void {
    const [x, , z] = this.game.state.player.position;
    let sceneId: string | undefined;
    let glass: SceneRooms['glass'] = null;
    for (const id of this.glassRooms.values()) {
      const floor = this.sceneRooms.get(id)?.glass;
      if (!floor || planDistance(floor.room, x, z) > CITY_NEAR_M) continue;
      sceneId = id;
      glass = floor;
    }
    if (this.cityRetry > 0) this.cityRetry -= dt;
    if (glass && sceneId !== undefined) {
      this.cityAway = 0;
      if (this.cityRetry > 0) return;
      if (this.city?.sceneId !== sceneId || this.city.detail !== glass.detail) {
        this.loadCity(sceneId, glass.room, glass.detail);
      }
      return;
    }
    if (!this.city) return;
    this.cityAway += dt;
    if (this.cityAway > CITY_LINGER) this.dropCity();
  }

  /** The city, if loaded, its glass floor's room drawn and the glass in the camera's view. */
  private cityInView(): CityModule.CityView | null {
    const view = this.city?.view;
    const glass = this.city ? this.sceneRooms.get(this.city.sceneId)?.glass : null;
    if (!view || !glass || !this.roomVisible(glass.roomId)) return null;
    this.camera.updateMatrixWorld();
    this.cityMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    return this.cityFrustum.setFromProjectionMatrix(this.cityMatrix).intersectsBox(glass.box)
      ? view
      : null;
  }

  /**
   * Compiles the shaders of a neighbour scene just attached off the frame
   * (KHR_parallel_shader_compile), keeping everything it brought — its rooms, decor and entities —
   * out of the camera's and the lights' layer until then. Drawn at once, they compiled inside one
   * frame: ~130 ms on an RTX 5070, the stall at the start of a door's opening. All of it, not only
   * new materials: a material already drawn may still need a new program for an object (instanced
   * or not), and nothing of the scenes already there is touched.
   */
  private async precompile(sceneId: string): Promise<void> {
    const renderer = this.renderer;
    const { world } = this.game;
    const own = new Set(world.roomsOf(sceneId).map((room) => room.id));
    // What was held for its rooms besides views and decor (holdForAttach), compiled with them.
    const held: THREE.Object3D[] = [];
    try {
      await this.buildAttachedDecor(sceneId);
    } finally {
      for (const id of own) {
        held.push(...(this.heldForAttach.get(id) ?? []));
        this.heldForAttach.delete(id);
        this.settling.delete(id);
      }
    }
    if (!renderer) {
      this.release(held);
      return;
    }
    const roots: THREE.Object3D[] = [...this.decor.meshesOf(sceneId), ...held];
    const rooms = this.sceneRooms.get(sceneId);
    if (rooms && !held.includes(rooms.group)) roots.push(rooms.group); // held since its attach
    // Its entities where they are now (one carried away into a scene already there stays shown).
    for (const { group, entity } of this.views.values()) {
      const [x, , z] = entity.pose.position;
      if (own.has(world.roomAt(x, z)?.id ?? entity.roomId)) roots.push(group);
    }
    const pending: THREE.Object3D[] = [];
    const swapped: THREE.Object3D[] = [];
    for (const root of roots) {
      this.standIns(root, swapped);
      root.traverse((object) => {
        if (!(object as Partial<THREE.Mesh>).material) return;
        if (!object.layers.isEnabled(0) && !object.layers.isEnabled(PENDING_LAYER)) return;
        object.layers.set(PENDING_LAYER);
        pending.push(object);
      });
    }
    if (pending.length === 0) {
      this.release(held);
      return;
    }
    const start = performance.now();
    let detail: string;
    try {
      // Not in the attach's own task (its spawning is a long frame already): from the next frame.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (this.renderer !== renderer) return;
      // Only what is pending is compiled (and the materials it switches to), lit by the scene.
      const programs = renderer.info.programs?.length ?? 0;
      const begun = performance.now();
      // With it, whatever else of the scene has never been compiled (parts kept outside the
      // entities' views: the lab's glassware, its boards), so nothing of it links in a frame
      // once it is shown (2026-12-13, N11 loading: one 0.32–1.18 s frame after a door's attach,
      // RTX 5070 laptop, Medium).
      const unseen = meshesIn([this.scene]).filter((o) => !everCompiled(renderer, o));
      const all = [...pending, ...swapped, ...unseen];
      // With what High's see-through pass draws of it, on its own and unlit (effectsPass.ts
      // standIns), at the same time: the GPU process compiles them alongside.
      const through = this.post?.standIns(all) ?? [];
      const waits = await Promise.all([
        this.compileOnly(renderer, all, COMPILE_BATCH),
        through.length > 0 ? this.compileOnly(renderer, through, COMPILE_BATCH, this.lightless) : 0,
      ]);
      const waited = Math.max(...waits);
      const compiled = performance.now();
      const first = this.firstDraws(renderer, pending);
      const frames = await this.warmDraw(first);
      const screens = await this.paintScreensAhead(renderer);
      const added = (renderer.info.programs?.length ?? 0) - programs;
      detail =
        ` (compiled in ${Math.round(compiled - begun)} ms, ${waited} of them waiting for ` +
        `${added} new programs; ${first.length} first draws in ` +
        `${Math.round(performance.now() - compiled)} ms, ${frames} frames; ${screens} screens painted)`;
    } finally {
      // Shown, but for a room put to sleep meanwhile (roomSleep.ts): it stays asleep.
      for (const object of pending) {
        if (this.sleep.holds(object)) object.layers.set(ASLEEP_LAYER);
        else object.layers.set(0);
      }
      this.mirrors.remake(); // a mirror near reflects it once its door opens
    }
    const ms = Math.round(performance.now() - start);
    this.game.log.info(`Shaders of ${pending.length} new objects ready in ${ms} ms${detail}`);
  }

  /**
   * The wall screens of the resident scenes painted ahead (WallScreenView.paintAhead) while an
   * attached scene is still held out of sight: a screen a frame, its texture uploaded the next
   * (`initTexture`), so walking into its room paints and uploads nothing (N11 wing entry,
   * 2026-12-14: 57–77 ms of the first frame in Kinematics, RTX 5070 laptop). Resolves to how many.
   */
  private async paintScreensAhead(renderer: THREE.WebGLRenderer): Promise<number> {
    let n = 0;
    for (;;) {
      await nextFrame();
      if (this.renderer !== renderer) return n;
      const texture = this.wallScreen.paintAhead();
      if (!texture) return n;
      n++;
      await nextFrame();
      if (this.renderer !== renderer) return n;
      renderer.initTexture(texture);
    }
  }

  /**
   * `objects` made for a settling room (`settling`: from its scene's attach until precompile has
   * compiled it) held out of sight (PENDING_LAYER) until then, to be compiled with the rest. Shown
   * at once they compiled inside a frame: a coming-soon sign's lit, mapped program on the way to
   * the Physics wing's door, 0.23 s of one frame (RTX 5070 laptop, Medium; N11 round 4,
   * 2026-12-14). Anything else is left as it is.
   */
  private holdForAttach(roomId: string, objects: THREE.Object3D[]): void {
    if (!this.settling.has(roomId)) return;
    for (const root of objects) {
      root.traverse((object) => {
        if (object.layers.isEnabled(0)) object.layers.set(PENDING_LAYER);
      });
    }
    const held = this.heldForAttach.get(roomId);
    if (held) held.push(...objects);
    else this.heldForAttach.set(roomId, [...objects]);
  }

  /** Objects held for an attach shown with nothing compiled (no renderer, or nothing pending). */
  private release(objects: readonly THREE.Object3D[]): void {
    for (const root of objects) {
      root.traverse((object) => {
        if (!object.layers.isEnabled(PENDING_LAYER)) return;
        if (this.sleep.holds(object)) object.layers.set(ASLEEP_LAYER);
        else object.layers.set(0);
      });
    }
  }

  /**
   * An attached scene's decor, a room a step with frames between (a share of each, as its spawning:
   * ATTACH_SLICE_MS…ATTACH_SLICE_MAX_MS), each new batch held out of sight (holdDecor); then its
   * lights-on show readied. Nothing to do for a scene whose decor was built at once.
   */
  private async buildAttachedDecor(sceneId: string): Promise<void> {
    const steps = this.attachDecor.get(sceneId);
    if (!steps) return;
    this.attachDecor.delete(sceneId);
    const slices = new Slicer(ATTACH_SLICE_MS, nextFrame, {
      share: ATTACH_SHARE,
      maxMs: ATTACH_SLICE_MAX_MS,
    });
    try {
      for (const step of steps) {
        await slices.tick();
        if (!this.game.scenes.isResident(sceneId)) return; // released meanwhile: nothing more
        step();
      }
      this.decor.build(sceneId); // built whole: a copy added later is drawn at once
    } finally {
      for (const room of this.game.world.roomsOf(sceneId)) this.holdDecor.delete(room.id);
    }
    this.prepareShow(sceneId);
  }

  /**
   * Compiles `objects` alone (not their children), lit by the scene, and keeps the programs.
   * Resolves to the milliseconds it left the GPU process compiling (waits).
   */
  private async compileOnly(
    renderer: THREE.WebGLRenderer,
    all: THREE.Object3D[],
    batchOf = all.length,
    /** The scene whose lights they are drawn with: the world's, or an empty one (`lightless`). */
    lights: THREE.Scene = this.scene,
    /**
     * Every batch issued before any wait (a batch a task all the same): for what may be drawn any
     * moment (the lights-on show's copies), each program at least begun by then.
     */
    issueAll = false,
    /** A mirror's target, for what it reflects; none: where the frame draws. */
    mirror: THREE.WebGLRenderTarget | null = null,
    /** False once no one needs them any more: it stops at its next wait. */
    wanted: () => boolean = () => true,
  ): Promise<number> {
    const ended = () => this.renderer !== renderer || !wanted();
    // Under High the frame draws into the composer's target, whose programs are not the canvas's:
    // compiled for it. The target before is bound again whatever `compile` throws, or the frames
    // to come would draw into this one.
    const into = <T>(compile: () => T): T => {
      const before = renderer.getRenderTarget();
      if (mirror ?? this.post) renderer.setRenderTarget(mirror ?? this.post?.target ?? null);
      try {
        return compile();
      } finally {
        renderer.setRenderTarget(before);
      }
    };
    // One object per program (programKey.ts): the others compile nothing more. A hall's ~1400
    // objects (Phase N1) were each taken through three's program choice twice (compile, then
    // compileAsync on every batch issued), in tasks of their own while the door waited.
    const objects = distinctPrograms(all);
    let waited = 0;
    // In batches while the game is played (a neighbour scene): every program at once kept the GPU
    // process compiling for ~200 ms (ANGLE/D3D11), no frame shown meanwhile (Phase G profile).
    const step = Math.max(1, batchOf);
    // Batches issued since the last wait, and their new programs.
    let issued: THREE.Object3D[] = [];
    let added = 0;
    // When this task began: batches that link nothing new still cost three's program choice for
    // each material (a show's dark copies), so a task gives way past COMPILE_SLICE_MS anyway.
    let slice = performance.now();
    for (let from = 0; from < objects.length; from += step) {
      const some = objects.slice(from, from + step);
      const before = renderer.info.programs?.length ?? 0;
      into(() => renderer.compile(standInRoot(some), this.camera, lights)); // issued: the GPU process compiles them
      const now = (renderer.info.programs?.length ?? 0) - before;
      added += now;
      issued = issued.concat(some);
      // Fewer new programs than the GPU process compiles at once: the next batch joins them, so
      // a batch of one program does not wait as long as four (Phase K: 4.3 s of a lab's door).
      if ((issueAll || added < COMPILERS) && from + step < objects.length) {
        if (now > 0 || performance.now() - slice > COMPILE_SLICE_MS) {
          await new Promise((done) => setTimeout(done, 0)); // a batch per task
          slice = performance.now();
        }
        if (ended()) return waited;
        continue;
      }
      // Asked too soon whether a program is ready, Chromium waits for it to be (its program info
      // needs the link): ~200 ms a program under ANGLE/D3D11, the page stalled meanwhile (Phase G
      // trace). So first left alone as long as the new programs take, then asked (compileAsync).
      if (added > 0) {
        const wait = PROGRAM_MS * Math.ceil(added / COMPILERS);
        await new Promise((done) => setTimeout(done, wait));
        waited += wait;
      }
      if (ended()) return waited;
      await into(() => renderer.compileAsync(standInRoot(issued), this.camera, lights));
      if (ended()) return waited;
      slice = performance.now();
      issued = [];
      added = 0;
    }
    this.keepPrograms(renderer);
    return waited;
  }

  /**
   * A loaded scene's hidden parts and other materials, compiled during the load: a frame draws
   * only what is shown, so the pour stream, an empty vessel's liquid or a lamp's lit material
   * (swaps) linked at their first use instead, in a long frame (9.6–70 ms on an RTX 5070, labs
   * bench). What is shown compiles here too, in parallel, for the first frame.
   */
  private compileHidden(objects?: THREE.Object3D[]): void {
    const renderer = this.renderer;
    if (!renderer) return;
    if (!objects) {
      objects = meshesIn([this.scene]);
      this.standIns(this.scene, objects);
    }
    this.compileOnly(renderer, objects).catch((error: unknown) =>
      this.game.log.warn('Hidden parts did not compile', error),
    );
  }

  /**
   * A loaded scene's decor, its people and those of the scenes next door (hidden until seen), built
   * a slice a frame (ENTRY_SLICE_MS; 2026-12-13, N11 loading: with its spawning, one task of ~0.6 s
   * on the RTX 5070 laptop, ~2.3 s with the CPU slowed 4×), nothing drawn meanwhile (`building`);
   * the neighbours' props and labels in idle time; then its first frame readied (prepareEntry).
   * Without WebGL (tests) all at once, as before.
   */
  private async buildEntry(sceneId: string): Promise<void> {
    const entry = ++this.entries;
    const near = this.neighbours(sceneId).map((scene) => scene.id);
    const people = new Set([sceneId, ...near]);
    if (!this.device) {
      this.buildDecor(sceneId);
      this.prewarmNeighbours(sceneId, true);
      this.npcActors.prepare(people);
      this.compileHidden();
      return;
    }
    this.building = true;
    try {
      const slices = new Slicer(ENTRY_SLICE_MS, nextFrame);
      this.stockView.fill(sceneId); // the cabinets' stock is drawn as decor (Phase N2)
      // Its decor a room a step (DecorBatches.buildRoom), then the scene marked built whole (no room
      // left to draw; a copy added later is drawn at once).
      for (const room of this.decor.roomsOf(sceneId)) {
        await slices.tick();
        if (entry !== this.entries) return;
        this.decor.buildRoom(sceneId, room);
      }
      this.decor.build(sceneId);
      this.darknessDirty = true;
      this.prewarmNeighbours(sceneId); // in idle time, while the scene compiles
      await slices.tick();
      if (entry !== this.entries) return;
      this.body.prepare(); // the player's body, compiled and warmed with the rest
      do {
        await slices.tick();
        if (entry !== this.entries) return;
      } while (this.npcActors.prepareOne(people));
      // The displays that look for their entity once a second (the wall screen, the progress board,
      // the periodic table, the laptop): found now, their parts and textures compiled and warmed
      // with the scene; found in its first frames, they linked their programs there (in-frame
      // links of 0.2–0.4 s after the light cleared in the hub, RTX 5070 laptop, 2026-12-13).
      await slices.tick();
      if (entry !== this.entries) return;
      for (const display of [
        this.wallScreen,
        this.progressBoard,
        this.periodicBoard,
        this.laptop,
      ]) {
        display.update(DISPLAY_LOOK_S);
      }
    } finally {
      if (entry === this.entries) this.building = false;
    }
    await this.prepareEntry(entry);
  }

  /**
   * A loaded scene made ready for its first frame while the entering transition covers the screen
   * (2026-12-13, N11 loading). What would be drawn is held out of sight (PENDING_LAYER) while every
   * program of the scene (its hidden parts and swaps too, as compileHidden) compiles in parallel
   * (KHR_parallel_shader_compile, awaited without blocking), and its first draws then run a batch a
   * frame (warmDraw); then it is shown. Before, the first frames linked the programs themselves,
   * waiting on the GPU process (0.43–0.65 s of getProgramParameter on the RTX 5070 laptop, D3D11),
   * and uploaded everything at once. The entry waits for it (Game.addLoadSettle); a later load
   * supersedes it, and ENTRY_WAIT_MS bounds it.
   */
  private async prepareEntry(entry: number): Promise<void> {
    const renderer = this.renderer;
    if (!renderer) {
      this.compileHidden();
      return;
    }
    const start = performance.now();
    // The far rooms to sleep before anything is readied, not in the first moments of play: their
    // labels, uploads and first draws wait until someone comes near (#481).
    // Their places are worked out first: done as a room wakes, they took 30 ms of one frame.
    this.scene.updateMatrixWorld();
    const [x, y, z] = this.game.state.player.position;
    this.sleep.judge(x, z, false);
    // The mirrors' glass made now: compiled with the rest.
    renderer.getDrawingBufferSize(this.bufferSize);
    this.mirrors.setScale(this.mirrorScale, this.bufferSize.x, this.bufferSize.y);
    const all: THREE.Object3D[] = [];
    // The rooms asleep, seen by no one yet: their programs are made once the light has cleared.
    const asleep: THREE.Object3D[] = [];
    const pending: THREE.Object3D[] = [];
    const masks: number[] = [];
    this.scene.traverse((object) => {
      if (!(object as Partial<THREE.Mesh>).material) return;
      const list = object.layers.mask === 1 << ASLEEP_LAYER ? asleep : all;
      list.push(object);
      swapCopies(object, list);
      if (!object.layers.isEnabled(0)) return; // asleep, or drawn by another camera only
      pending.push(object);
      masks.push(object.layers.mask);
      object.layers.set(PENDING_LAYER);
    });
    try {
      const screen = this.compileReady(renderer, all);
      // Then, for its own target, what a mirror near reflects (compileReflected).
      this.mirrorEye.set(x, y + this.game.state.player.eyeHeight, z);
      this.entering = true;
      this.mirrors.update(this.mirrorEye, this.roomVisible);
      this.entering = false; // (compileReflected has read it: it asks in this same task)
      const compiling = withTimeout(
        Promise.all([screen, this.mirrors.ready()]).then(([programs]) => programs),
        ENTRY_WAIT_MS,
      );
      const compile = { done: false };
      compiling.then(
        () => (compile.done = true),
        () => (compile.done = true), // awaited below, after the labels
      );
      // The labels of the rooms awake painted meanwhile, a slice a frame (uploaded by the warm-up
      // below); a room asleep has its own painted as it wakes.
      const slices = new Slicer(ENTRY_SLICE_MS, nextFrame);
      this.hurried = false;
      await this.paintLabels(pending, slices);
      // The scenes next door's props, labels and dressings (prewarmNeighbours) while it still
      // compiles: the rest in the play's idle time (all of a hub's four neighbours took 7–12 s
      // with the CPU slowed 4×).
      while (!compile.done && this.idle.length > 0) {
        await slices.tick();
        this.idle.shift()?.();
      }
      this.runIdle();
      const programs = await compiling;
      const compiledAt = performance.now();
      if (entry !== this.entries || this.renderer !== renderer) return;
      const first = this.firstDraws(renderer, pending);
      const frames = await withTimeout(this.warmDraw(first, ENTRY_WARM_MS), ENTRY_WAIT_MS);
      const now = performance.now();
      this.game.log.info(
        `Scene ready for its first frame in ${Math.round(now - start)} ms ` +
          `(${programs ?? 'timed out:'} new programs in ${Math.round(compiledAt - start)} ms; ` +
          `${first.length} first draws in ${Math.round(now - compiledAt)} ms, ${frames ?? '?'} frames)`,
      );
    } finally {
      pending.forEach((object, i) => {
        if (this.sleep.holds(object)) object.layers.set(ASLEEP_LAYER);
        else object.layers.mask = masks[i] ?? 1;
      });
      this.shadowCache?.invalidate();
    }
    // Its first whole frames drawn under the light too (its shadow maps, and a shadow caster's
    // depth program a warm-up may have missed: 0.17–1.7 s on the Radeon 610M at Medium once the
    // light had cleared, 2026-12-14), and the GPU done with them and the warm-up's uploads: the
    // light's clearing waited behind them (0.27–0.43 s on the RTX 5070 laptop, 1.0–1.5 s on the
    // Radeon 610M, the Physics Lab at Low, with 13–25 ms of script in that frame).
    // Not on a software rasteriser (SwiftShader): there the GPU is the CPU, and the two frames and the
    // wait only added ~3 s under the light (2026-12-14).
    if (!this.game.softwareRenderer) {
      for (let i = 0; i < ENTRY_SHOWN_FRAMES && entry === this.entries; i++) await nextFrame();
      if (entry === this.entries && this.renderer === renderer) await gpuDrained(renderer);
    }
    if (entry === this.entries && this.renderer === renderer) this.compileHidden(asleep);
  }

  /**
   * `all`'s programs compiled at once and awaited without blocking the page (compileAsync polls
   * KHR_parallel_shader_compile's completion), then kept (keepPrograms). Resolves to how many
   * programs were new.
   */
  private async compileReady(
    renderer: THREE.WebGLRenderer,
    all: THREE.Object3D[],
  ): Promise<number> {
    const objects = standInRoot(distinctPrograms(all));
    const target = renderer.getRenderTarget();
    if (this.post) renderer.setRenderTarget(this.post.target);
    const before = renderer.info.programs?.length ?? 0;
    let compiled: Promise<unknown>;
    try {
      // With what High's see-through pass draws of it, on its own and unlit (effectsPass.ts).
      const through = this.post?.standIns(all) ?? [];
      compiled = Promise.all([
        renderer.compileAsync(objects, this.camera, this.scene),
        through.length > 0
          ? renderer.compileAsync(
              standInRoot(distinctPrograms(through)),
              this.camera,
              this.lightless,
            )
          : null,
      ]);
    } finally {
      renderer.setRenderTarget(target);
    }
    const added = (renderer.info.programs?.length ?? 0) - before;
    await compiled;
    if (this.renderer === renderer) this.keepPrograms(renderer);
    return added;
  }

  /**
   * What a mirror may reflect, compiled for its target (Mirrors `warm`): another colour space and no
   * tone mapping make other programs than the screen's, which its first reflection linked in one
   * frame (2026-12-29). Hidden parts too, and rooms asleep or behind a shut door: they are shown in
   * front of it later. At once under the entry's light, in batches while the game is played.
   * `wanted`: false once the mirror is gone, its target freed. Programs that could not be made are
   * told, and the mirror then reflects without them, as it did before 2026-12-29.
   */
  private async compileReflected(
    target: THREE.WebGLRenderTarget,
    wanted: () => boolean,
  ): Promise<void> {
    const renderer = this.renderer;
    if (!renderer) return;
    const all = meshesIn([this.scene]);
    const { entering } = this;
    try {
      if (entering) {
        renderer.setRenderTarget(target);
        try {
          renderer.compile(standInRoot(distinctPrograms(all)), this.camera, this.scene);
        } finally {
          renderer.setRenderTarget(null); // the canvas again, as between frames
        }
      } else
        await this.compileOnly(renderer, all, COMPILE_BATCH, this.scene, false, target, wanted);
      // Each frame drawn meanwhile puts its materials back on the screen's programs, the only ones
      // compileAsync asks about: every program is asked.
      while (
        this.renderer === renderer &&
        wanted() &&
        renderer.info.programs?.some((p) => !programReady(p))
      ) {
        await nextFrame();
      }
      if (this.renderer === renderer) this.keepPrograms(renderer);
      // Then what it shows drawn there once, a few a frame: the driver's work at a first draw with
      // these programs, 0.33 s of the first reflection's frame (RTX 5060 laptop, Medium, back from
      // the corridor, 2026-12-29). Under the entry's light its first frames do it. The player's
      // own head and arms too, which no other view draws; not the hands, nor another glass.
      while (this.warming) await nextFrame(); // never in place of a door's or a room's
      if (entering || this.renderer !== renderer || !wanted()) return;
      const apart = new Set(meshesIn([this.hands.group, this.mirrors.group]));
      const shown = all.filter(
        (o) => (o.layers.isEnabled(0) || o.layers.isEnabled(SELF_LAYER)) && !apart.has(o),
      );
      await this.warmDraw(this.firstDraws(renderer, shown), null, WARM_BYTES, wanted, target);
    } catch (error) {
      this.game.log.warn('What a mirror reflects did not compile', error);
    }
  }

  /** Copies of `root`'s parts in the materials they switch to later (swaps), to compile. */
  private standIns(root: THREE.Object3D, out: THREE.Object3D[]): void {
    root.traverse((object) => swapCopies(object, out));
  }

  /**
   * Every new program used once and kept for the session (a few dozen in all). A program's first
   * use (its uniforms, its link status) still blocks on the GPU process for ~60 ms on ANGLE/D3D11:
   * done here, out of sight, not in a door's first frames. And three frees a program with its last
   * material, so a scene attached again linked and stalled again.
   */
  private keepPrograms(renderer: THREE.WebGLRenderer): void {
    for (const program of renderer.info.programs ?? []) {
      if (this.warmPrograms.has(program)) continue;
      // Still linking (another compile under way issued it: a room waking, the neighbours' idle
      // compile, a show's copies): its first use here would wait for the GPU process inside this
      // task. Left for the compile that issued it, which keeps it once it is ready (2026-12-14, N11
      // wing entry: 0.19–0.49 s of one frame on the walk up to the Physics door, RTX 5070 laptop,
      // Medium). `isReady` asks without waiting (KHR_parallel_shader_compile).
      if (!programReady(program)) continue;
      this.warmPrograms.add(program);
      // A custom shader's key holds an id three forgets with its last material: a later copy gets
      // a new key and program, so a kept one would leak (one per visit). It lives as long as its
      // material instead (the water's last the session); its first use is still done here.
      const { type } = program as { type?: string }; // set by three, missing from its types
      if (type !== 'ShaderMaterial' && type !== 'RawShaderMaterial') program.usedTimes++;
      program.getUniforms();
      program.getAttributes();
    }
  }

  /**
   * The objects whose first draw does work of its own: one per geometry, program and textures
   * (the driver's vertex layout for a program, buffers, an upload); the rest draw like those.
   */
  private firstDraws(renderer: THREE.WebGLRenderer, objects: THREE.Object3D[]): THREE.Object3D[] {
    const seen = new Set<string>();
    return objects.filter((object) => {
      const { geometry, material } = object as THREE.Mesh;
      const one = Array.isArray(material) ? material[0] : material;
      const program = one
        ? (renderer.properties.get(one) as { currentProgram?: { id: number } }).currentProgram?.id
        : undefined;
      // Every texture it samples (a map, a finish's normal or roughness map…): each is uploaded
      // at its first draw, so two objects alike but for one of them are both drawn.
      let maps = '';
      if (one)
        for (const value of Object.values(one))
          if (value instanceof THREE.Texture) maps += value.uuid;
      const key = `${geometry.uuid}|${program}|${maps}|${drawKind(object)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Draws `objects` once, a batch a frame (warmStep): the driver's work at an object's first draw
   * (~65 ms of GPU-process time for a lab, in one frame) is spread out while the door is closed.
   */
  private warmDraw(
    objects: THREE.Object3D[],
    targetMs: number | null = null,
    bytes = WARM_BYTES,
    wanted: () => boolean = () => true,
    into: THREE.WebGLRenderTarget | null = null,
  ): Promise<number> {
    if (!this.renderer) return Promise.resolve(0); // gone meanwhile: no frame would ever end it
    const w = this.warming;
    w?.done(w.frames); // superseded (a second attach): its objects are shown unwarmed
    const pace = targetMs === null ? warmPace(this.frameDt) : ENTRY_WARM_PACE;
    return new Promise((done) => {
      this.warming = {
        objects,
        culled: objects.map((o) => o.frustumCulled),
        next: 0,
        tail: 0,
        batch: Math.round(WARM_START * pace),
        elapsed: 0,
        frames: 0,
        pace,
        targetMs,
        bytes,
        wanted,
        into,
        lastAt: null,
        done,
      };
    });
  }

  /**
   * The next batch of `warming`, drawn into one pixel of the canvas just before the frame clears
   * and draws it whole — the canvas's own programs (a render target would need others), its
   * frame's shadows drawn after as usual.
   */
  private warmStep(renderer: THREE.WebGLRenderer, dt: number): void {
    const w = this.warming;
    if (!w) return;
    if (!w.wanted()) {
      // Its room went back to sleep, or wakes anew: its objects are no longer this warm-up's.
      this.warming = null;
      w.done(w.frames);
      return;
    }
    // As many a frame as the frame time allows: fewer after a slow frame, more after fast ones.
    // A frame the warm-up made slow (well over the usual interval, whatever the display or cap):
    // fewer; one at the usual pace: more.
    w.elapsed += dt;
    w.frames++;
    if (w.targetMs === null) {
      w.batch = warmBatch(w.batch, dt, this.frameDt, w.elapsed, Math.round(WARM_BATCH * w.pace));
    }
    if (w.next >= w.objects.length) {
      // A few frames more before they are shown, for the GPU process to finish the batches.
      if (++w.tail < WARM_TAIL) return;
      this.warming = null;
      w.done(w.frames);
      return;
    }
    const end = warmEnd(
      w.objects,
      w.next,
      w.batch,
      (object) => newTextureBytes(renderer, object),
      w.bytes * w.pace,
    );
    let shadows = false; // a shadow program or caster of a kind not drawn yet
    const { warmMasks: masks } = this; // held out of sight, or shown already (what a mirror shows)
    for (let i = w.next; i < end; i++) {
      const object = w.objects[i];
      if (!object) continue;
      masks[i - w.next] = object.layers.mask;
      object.layers.set(WARM_LAYER);
      object.frustumCulled = false;
      if (object.castShadow) {
        const kind = shadowKind(object);
        if (!this.warmShadows.has(kind)) shadows = true;
        this.warmShadows.add(kind);
      }
    }
    this.camera.layers.set(WARM_LAYER);
    renderer.getSize(this.canvasSize);
    renderer.autoClear = false;
    // Its shadow programs too: the lights' shadow cameras see only the batch (the frame's own
    // shadows are drawn again just after, by the frame).
    for (const light of this.shadowLights) light.shadow.camera.layers.set(WARM_LAYER);
    renderer.shadowMap.autoUpdate = shadows; // else no shadow pass: its programs are there
    if (shadows) this.shadowCache?.invalidate(); // a cached map draws only when asked
    // Into the composer's target under High: the programs a target draws with are not the canvas's.
    const target = w.into ?? this.post?.target ?? null;
    if (target) renderer.setRenderTarget(target);
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
    renderer.setViewport(0, 0, 1, 1);
    const began = performance.now();
    try {
      renderer.render(this.scene, this.camera);
      if (w.targetMs !== null) {
        // The frame's own time since the last batch (the game's update, the page): the batch takes
        // its share of the whole (sliceAfter), so slow frames do not stretch the warm-up out.
        const done = performance.now();
        const slice = w.lastAt === null ? w.targetMs : sliceAfter(began - w.lastAt, w.targetMs);
        w.batch = entryWarmBatch(end - w.next, done - began, slice);
        w.lastAt = done;
      }
    } finally {
      // The renderer and the batch as they were, whatever the draw did (a throw ends the warm-up).
      renderer.setScissorTest(false);
      if (target) renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, this.canvasSize.x, this.canvasSize.y);
      for (const light of this.shadowLights) {
        light.shadow.camera.layers.set(0);
        light.shadow.camera.layers.enable(SHADOW_LAYER);
      }
      renderer.shadowMap.autoUpdate = true;
      if (shadows) this.shadowCache?.invalidate(); // the batch's maps: the frame's again
      renderer.autoClear = true;
      this.camera.layers.set(0);
      for (let i = w.next; i < end; i++) {
        const object = w.objects[i];
        if (!object) continue;
        object.layers.mask = masks[i - w.next] ?? 1;
        object.frustumCulled = w.culled[i] ?? true;
      }
      w.next = end;
    }
  }

  /**
   * Each door leaf drawn slid along its own +x by its opening fraction (every frame): a walk-through
   * door's by its pair's, a sliding door's (Phase U) by its own. A walk-through leaf kicked in
   * (Phú 2026-12-01) goes down on the floor beyond its doorway, and stands up again once mended.
   */
  private slideLeaves(dt: number): void {
    const { doors } = this.game;
    for (const view of this.leafViews) {
      const { mesh, entity } = view;
      const { door, slider } = entity.item;
      const x = door
        ? doors.fraction(entity.id) * door.travel
        : slider
          ? this.game.sliders.fraction(entity.id) * slider.travel
          : 0;
      const broken = door ? doors.broken(entity.id) : null;
      let down = this.downLeaves.get(view);
      if (!broken && !down) {
        mesh.position.x = x;
        continue;
      }
      if (!down) {
        down = { u: 0, side: 1, struck: false };
        this.downLeaves.set(view, down);
        mesh.rotation.order = 'YXZ'; // down first (about +x), then out of square (about +y)
      }
      if (broken) {
        down.side = broken.side;
        down.struck = broken.struck;
      }
      down.u = broken ? Math.min(1, down.u + dt / FALL_S) : Math.max(0, down.u - dt / MEND_S);
      if (down.u <= 0) {
        this.downLeaves.delete(view);
        mesh.position.set(x, 0, 0);
        mesh.rotation.set(0, 0, 0);
        continue;
      }
      // Down from where it stood shut; up again into where it now slides.
      const p = leafPose(
        down.u,
        broken ? 0 : x,
        entity.item.visual.size,
        down.side,
        down.struck,
        this.downPose,
      );
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.set(p.tilt, p.yaw, 0);
    }
  }

  dispose(): void {
    this.subscriptions.dispose();
    for (const parts of this.remains.values()) for (const part of parts) part.geometry.dispose();
    this.remains.clear();
    this.assemblyStage.dispose();
    this.studio.dispose();
    this.clearRooms();
    this.dropCity();
    this.dropRoomReflections(false);
    for (const id of [...this.views.keys()]) this.removeEntity(id);
    for (const ambient of this.ambients) ambient.dispose();
    this.skyGlass.dispose();
    for (const image of this.shellImages.values()) image?.texture.dispose();
    this.reveals.dispose();
    this.water.dispose();
    // The batches, then what they and the views shared: prop parts, then their materials.
    this.decor.dispose();
    this.props.dispose();
    this.palette.dispose();
    for (const geometry of this.geometries.values()) geometry.dispose();
    this.geometries.clear();
    for (const { geometry, material } of this.labels.values()) {
      geometry.dispose();
      material.map?.dispose();
      material.dispose();
    }
    this.labels.clear();
    for (const { body, trim } of this.controls.values()) {
      body.dispose();
      trim?.dispose();
    }
    this.controls.clear();
    this.trim.dispose();
    this.hands.dispose();
    this.experiment.dispose();
    this.environment?.dispose();
    this.environment = null;
    this.finishes.dispose();
    this.contact.dispose();
    this.containers.dispose();
    this.outlines.dispose();
    this.stockView.dispose();
    this.floorPath.dispose();
    this.guideSlot.dispose();
    this.roomLights.dispose();
    if (this.showDoor) {
      this.game.doors.holdOpen(this.showDoor.ids, false);
      this.showDoor = null;
    }
    this.show.dispose();
    for (const twin of this.showTwins.values()) twin.dispose();
    this.body.dispose();
    this.npcActors.dispose();
    this.emergency.dispose();
    this.remotePlayers.dispose();
    this.progressBoard.dispose();
    this.wallScreen.dispose();
    this.periodicBoard.dispose();
    this.circuits.dispose();
    this.fire.dispose();
    this.handleView.dispose();
    this.phone.dispose();
    this.laptop.dispose();
    this.tablet.dispose();
    this.boardWriting.dispose();
    this.dropGhost();
    GHOST.dispose();
    this.mirrors.dispose();
    this.readers.dispose();
    this.comingSoonSigns.dispose();
    this.shelfSigns.dispose();
    this.warming?.done(this.warming.frames);
    this.warming = null;
    if (this.idleHandle !== null) {
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(this.idleHandle);
      else window.clearTimeout(this.idleHandle);
    }
    this.idleHandle = null;
    this.idle.length = 0;
    this.post?.dispose();
    this.post = null;
    this.pmrem?.dispose();
    this.pmrem = null;
    this.renderer?.dispose(); // its GPU resources; the canvas stays with the page
    this.renderer = null;
    this.disposed = true;
  }

  /**
   * Room shells, decor and lighting follow the scenes: a load lights its scene and builds its
   * rooms and decor; a neighbour's come with it, in its own lighting, and go with it, the lights
   * refitted over what is resident; walking into a neighbour lights it (scenes joined by a door
   * share their lighting, checked at boot, so nothing changes there).
   */
  private followScenes(s: Disposables): void {
    const { events, world } = this.game;
    this.life.follow(s);
    s.add(
      events.subscribe('SceneLoaded', ({ sceneId }) => {
        this.bob.reset(); // nothing walked into the new scene
        if (this.resolution.scale !== 1) {
          this.resolution.reset(); // the full buffer for a new scene, adapted again from there
          this.resize();
        } else this.resolution.reset();
        this.setLighting(this.lightingOf(sceneId));
        this.buildRooms(sceneId, world.activeRooms, this.enhanced);
        // Its decor, its people and those next door's (hidden until seen: built in no door's
        // frame), then its first frame readied: over the next frames, under the entering transition.
        this.entryReady = this.buildEntry(sceneId).catch((error: unknown) =>
          this.game.log.warn('The scene could not be prepared for its first frame', error),
        );
      }),
    );
    s.add(
      events.subscribe('SceneUnloaded', ({ sceneId }) => {
        this.attachDecor.clear();
        this.holdDecor.clear();
        this.sleep.forgetAll();
        this.clearRooms();
        this.dresses.clear();
        this.decor.clear(sceneId);
        for (const id of this.stockView.forget(sceneId)) this.outlines.forget(id);
        this.outlinedGuide = -1;
        this.dropRoomReflections();
      }),
    );
    s.add(
      events.subscribe('SceneAttached', ({ sceneId }) => {
        const enhanced = this.lightingOf(sceneId) === 'enhanced';
        this.buildRooms(sceneId, world.roomsOf(sceneId), enhanced);
        this.placeLights();
        if (!this.device) {
          this.buildDecor(sceneId);
          this.prepareShow(sceneId);
          return;
        }
        // Its rooms' shells (floors, walls, ceilings, dressing) held out of sight with the rest until
        // compiled (precompile shows them): drawn from this frame, the floors of a lab's own finish
        // (High's terrazzo and concrete surfaces, a program the hub has no use for) linked inside the
        // frames before precompile hid them, 0.25–0.36 s of one frame on the walk up to the Physics
        // door (RTX 5070 laptop, High; ~50 ms at Medium; N11 wing entry, 2026-12-14). Behind its shut
        // door nothing of them is seen meanwhile.
        const shells = this.sceneRooms.get(sceneId)?.group;
        const first = world.roomsOf(sceneId)[0];
        if (shells && first) this.holdForAttach(first.id, [shells]);
        // Its decor a room a step in the frames of its settling (precompile), held out of sight
        // until compiled (2026-12-13, N11 loading: ~40–100 ms of a door's frame, RTX 5070 laptop).
        this.stockView.fill(sceneId);
        for (const room of world.roomsOf(sceneId)) this.holdDecor.add(room.id);
        this.attachDecor.set(
          sceneId,
          this.decor.roomsOf(sceneId).map((room) => () => this.decor.buildRoom(sceneId, room)),
        );
        this.darknessDirty = true;
      }),
    );
    s.add(
      events.subscribe('SceneDetached', ({ sceneId }) => {
        this.attachDecor.delete(sceneId);
        for (const room of this.game.world.roomsOf(sceneId)) {
          this.holdDecor.delete(room.id);
          this.settling.delete(room.id);
          this.heldForAttach.delete(room.id);
        }
        this.sleep.forget(this.game.world.roomsOf(sceneId).map((room) => room.id));
        this.clearRooms(sceneId);
        this.decor.clear(sceneId);
        for (const id of this.stockView.forget(sceneId)) this.outlines.forget(id);
        this.outlinedGuide = -1;
        this.placeLights(); // no longer resident: left out
      }),
    );
    s.add(
      events.subscribe('SceneEntered', ({ sceneId }) => {
        this.setLighting(this.lightingOf(sceneId));
        this.prewarmNeighbours(sceneId);
      }),
    );
    s.add(
      events.subscribe('RoomSleepChanged', () => {
        const [x, , z] = this.game.state.player.position;
        this.sleep.judge(x, z);
      }),
    );
    // The preset may change the lighting model (room lights or one light), the pixel ratio and
    // the finishes of materials and textures (applyQuality).
    s.add(
      events.subscribe('GraphicsQualityChanged', () => {
        // Its batches drawn again if it changed.
        this.decor.mode = decorMode(this.game.graphicsQuality, this.staticBatches);
        this.resolution.reset(); // the full buffer under the new preset (resized just below)
        this.setLighting(this.enhanced ? 'enhanced' : 'basic');
        this.resize();
        // The new finishes' programs (Low has no mirror).
        if (this.mirrorScale > 0) this.mirrors.remake();
      }),
    );
  }

  /**
   * Entities follow the world: each spawn, despawn, state change and focus from now on, and the
   * entities already there (spawned before the renderer), their scenes' decor built.
   */
  private followEntities(s: Disposables): void {
    const { events, world, scenes } = this.game;
    s.add(
      events.subscribe('SceneAttaching', ({ sceneId }) => {
        const rooms = world.roomsOf(sceneId);
        for (const room of rooms) {
          this.attaching.add(room.id);
          this.settling.add(room.id);
        }
        if (this.device) void this.dressAhead(rooms);
        else {
          // No WebGL (tests): in idle time, as before.
          for (const room of rooms) this.idle.push(() => void this.dressOf(room));
          this.runIdle();
        }
      }),
    );
    // Its entities are in (precompile hides them, then shows them compiled); or it was given up.
    const attached = ({ sceneId }: { sceneId: string }) => {
      for (const room of world.roomsOf(sceneId)) this.attaching.delete(room.id);
    };
    s.add(events.subscribe('SceneAttached', attached));
    s.add(events.subscribe('SceneDetached', attached));
    s.add(events.subscribe('EntitySpawned', ({ entity }) => this.addEntity(entity)));
    s.add(
      events.subscribe('EntityDespawned', ({ entityId }) => {
        this.mirrors.remove(entityId);
        this.readers.remove(entityId);
        this.comingSoonSigns.remove(entityId);
        this.shelfSigns.remove(entityId);
        this.decor.remove(entityId); // decor, or a viewed entity's batched part (a trim)
        this.removeEntity(entityId);
      }),
    );
    // Shelf signs re-paint onto their existing canvas textures on a language switch (N11, 2026-12-14).
    s.add(
      events.subscribe('LanguageChanged', ({ language }) => this.shelfSigns.setLanguage(language)),
    );
    s.add(events.subscribe('EntityStateChanged', ({ entityId }) => this.refresh(entityId)));
    s.add(
      events.subscribe('StockChanged', ({ slot, pieceId }) => {
        this.outlines.forget(pieceId);
        this.stockView.changed(slot);
        this.outlinedGuide = -1;
      }),
    );
    // Low's sun and fill follow the room the player stands in (applyAmbient).
    s.add(events.subscribe('PlayerEnteredRoom', () => this.applyAmbient()));
    // A lite light budget's one casting key follows the player's room (placeRoomLights).
    s.add(
      events.subscribe('PlayerEnteredRoom', () => {
        const { key, shadowed } = this.roomLights.budget;
        if (this.roomLit && shadowed < key) this.placeRoomLights();
      }),
    );
    // The lights-on show: a door opening onto a lab not lit this visit — a slider between two
    // rooms of a scene (the optics room) or a walk-through door to a neighbour scene (the hub's
    // doors to the labs; hinged doors lead to no lab); a room stood in is lit, and a scene that
    // leaves ends its rooms' visit (and their show). The show's door shutting is watched.
    s.add(
      events.subscribe('DoorSlid', ({ entityId, open, position }) => {
        if (open) {
          this.sleep.rejudge();
          this.doorOpened(position, [entityId], null);
        } else this.doorShut([entityId]);
      }),
    );
    s.add(
      events.subscribe('DoorChanged', ({ doorIds, state }) => {
        if (state === 'closing' || state === 'closed') this.doorShut(doorIds);
        if (state !== 'opening') return;
        this.sleep.rejudge();
        const here = this.game.state.player.roomId;
        for (const id of doorIds) {
          const leaf = world.entity(id);
          if (leaf && leaf.roomId !== here)
            this.doorOpened(leaf.pose.position, doorIds, leaf.roomId);
        }
      }),
    );
    s.add(events.subscribe('DoorBroken', () => this.sleep.rejudge()));
    // Pausing holds the show where it is rather than throwing it away (owner, N11 2026-12-14); its
    // hum is faded out at once so it does not keep running silently out of sync while paused.
    s.add(
      events.subscribe('PauseChanged', ({ paused }) => {
        if (paused && this.show.roomId !== null) {
          this.game.events.publish('LightShowSound', { sound: 'over', position: [0, 0, 0] });
        }
      }),
    );
    s.add(events.subscribe('PlayerEnteredRoom', ({ roomId }) => this.shownRooms.add(roomId)));
    s.add(
      events.subscribe('SceneDetached', ({ sceneId }) => {
        for (const room of world.roomsOf(sceneId)) {
          this.shownRooms.delete(room.id);
          if (this.show.roomId === room.id) this.endShow();
        }
      }),
    );
    s.add(
      events.subscribe('SceneUnloaded', () => {
        this.endShow();
        this.shownRooms.clear();
      }),
    );
    s.add(events.subscribe('GraphicsQualityChanged', () => this.endShow()));
    s.add(
      events.subscribe('InteractionFocusChanged', ({ entityId }) => {
        const previous = this.focusedId;
        this.focusedId = entityId;
        if (previous !== null) this.refresh(previous);
        if (entityId !== null) this.refresh(entityId);
      }),
    );
    for (const entity of world.allEntities()) this.addEntity(entity);
    for (const sceneId of scenes.residentIds) this.buildDecor(sceneId);
  }

  /** A scene's decor batches (each in the preset's finishes as it is drawn). */
  private buildDecor(sceneId: string): void {
    this.stockView.fill(sceneId); // the cabinets' stock is drawn as decor (Phase N2)
    this.decor.build(sceneId);
    this.darknessDirty = true;
  }

  /**
   * Decor in the wall between two rooms (a doorway's frame) drawn while either room is (N11 Tier 2,
   * 2026-12-13: from inside Kinematics with its door shut, the doorway's inner trim had vanished
   * with the gallery it is placed in), and so the leaves between them. On a change of the rooms
   * drawn, never per frame.
   */
  private showWalls(): void {
    for (const sceneId of this.game.scenes.residentIds) {
      for (const mesh of this.decor.meshesOf(sceneId)) {
        const rooms = this.decor.sharedOf(mesh);
        if (rooms) mesh.visible = wallShown(rooms, this.roomVisible);
      }
    }
    for (const view of this.leafViews) this.showLeaf(view);
  }

  /** A leaf sliding in the wall between two rooms (one of a door between scenes sleeps with its room). */
  private showLeaf({ entity, mesh }: EntityView): void {
    if (entity.item.slider) mesh.visible = this.sleep.leafShown(entity.id);
  }

  private lightingOf(sceneId: string): Lighting {
    const scene = this.game.content.scenes.tryGet(sceneId);
    return scene?.kind === 'world' ? scene.lighting : 'basic';
  }

  /**
   * The canvas sized to the page, at the preset's pixel ratio (quality.ts `maxPixelRatio`). Where
   * the browser reports the canvas's device pixels, the drawing buffer is exactly that many (times
   * the preset's ratio over the screen's) and the canvas fills its host by CSS: three alone sizes
   * the buffer floor(clientWidth × ratio), half a device pixel short of the box at 150 % on an
   * odd width, and the browser then resamples the whole frame (render-quality audit F8).
   */
  private resize(): void {
    const renderer = this.device;
    if (!renderer) return; // nothing drawn before init
    const width = this.host.clientWidth || window.innerWidth;
    const height = this.host.clientHeight || window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    // A step smaller while the GPU cannot hold the frame (dynamic resolution, Medium and up), and
    // capped at 1 device pixel per CSS pixel at Medium on integrated GPUs (N11, 2026-12-14).
    const ratio =
      Math.min(
        dpr,
        this.game.config.graphics.maxPixelRatio,
        presetPixelRatioCap(this.game.graphicsQuality, this.game.gpuName),
      ) * this.resolution.scale;
    const box = this.deviceBox;
    this.camera.aspect = box ? box.width / box.height : width / height;
    this.camera.updateProjectionMatrix();
    if (box) {
      // The buffer in device pixels, at one pixel per unit; the CSS size stays the host's.
      if (renderer.getPixelRatio() !== 1) renderer.setPixelRatio(1);
      const scale = ratio / dpr;
      renderer.setSize(
        Math.max(1, Math.round(box.width * scale)),
        Math.max(1, Math.round(box.height * scale)),
        false,
      );
      this.sizePost();
      return;
    }
    // Only a change: setPixelRatio resizes the drawing buffer.
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    if (this.observed)
      renderer.setSize(width, height, false); // until the first device box
    else renderer.setSize(width, height);
    this.sizePost();
  }

  /** High's surfaces and model detail on what is attached; under any other preset, its own parts. */
  private adoptHigh(root: THREE.Object3D): void {
    this.surfaces.adopt(root);
    if (QUALITY[this.game.graphicsQuality].modelDetail) this.detail.adoptLater(root);
    else this.detail.restore(root); // a part kept aside while High was on
  }

  /**
   * High's surfaces on or off with the preset: fetched once (all sets in parallel, a few seconds
   * the first time), laid on everything drawn and compiled for, then on what comes later as it is
   * adopted; taken off and freed when the player leaves High.
   */
  private syncSurfaces(on: boolean): void {
    if (!on) {
      if (this.surfaces.ready) this.surfaces.drop();
      return;
    }
    if (this.surfaces.ready) return;
    this.surfaces
      .load((message, error) => this.game.log.warn(message, error))
      .then(() => {
        if (this.disposed || !QUALITY[this.game.graphicsQuality].surfaces) return;
        this.surfaces.adopt(this.scene);
        this.compileHidden(); // the surfaces' programs, before they are first drawn
      })
      .catch((error: unknown) => this.game.log.warn('High surfaces did not load', error));
  }

  /**
   * Under High, its chunk and its surfaces here before a world scene is built (awaited with the
   * load, RendererHost): what the scene shows is then compiled during the load, not in its first
   * frames. Never fails the load (a part that does not come is warned of and drawn without), and
   * waits HIGH_WAIT_MS at most.
   */
  highReady(): Promise<void> {
    const q = QUALITY[this.game.graphicsQuality];
    const steps: Promise<unknown>[] = [];
    if (q.post) {
      this.fetchPost();
      if (this.postFetch) steps.push(this.postFetch);
    }
    if (q.surfaces) {
      steps.push(
        this.surfaces
          .load((message, error) => this.game.log.warn(message, error))
          .then(() => {
            // Uploaded now, behind the loading screen: ~40 maps of 1–2 K, a long first frame else.
            for (const texture of this.surfaces.textures()) this.device?.initTexture(texture);
          })
          .catch(() => undefined),
      );
    }
    if (steps.length === 0) return Promise.resolve();
    return Promise.race([
      Promise.all(steps).then(() => undefined),
      new Promise<void>((done) => window.setTimeout(done, HIGH_WAIT_MS)),
    ]);
  }

  /** The composer at the drawing buffer's size (device pixels). */
  private sizePost(): void {
    if (!this.post || !this.renderer) return;
    this.renderer.getDrawingBufferSize(this.postSize);
    this.post.setSize(this.postSize.x, this.postSize.y);
  }

  /**
   * High's post-processing on or off with the preset: its chunk imported the first time High is
   * chosen (never by another preset), the chain freed when the player leaves it. Basic scenes
   * (one light) are drawn without it.
   */
  private syncPost(on: boolean): void {
    const renderer = this.renderer;
    if (!on || !renderer) {
      this.post?.dispose();
      this.post = null;
      return;
    }
    // The chain's options (grade, AO samples, see-through pass): made again on a change.
    const q = QUALITY[this.game.graphicsQuality];
    const options: PostOptions = {
      grade: q.grade,
      aoSamples: q.aoSamples,
      seeThrough: q.effects ? this.seeThrough : null,
    };
    const same = (a: PostOptions | null) =>
      a !== null &&
      a.grade === options.grade &&
      a.aoSamples === options.aoSamples &&
      a.seeThrough === options.seeThrough;
    if (this.post && same(this.postOptions)) return;
    this.post?.dispose();
    this.post = null;
    if (this.postModule) {
      // Here already (fetched at start): made at once, so a load compiles for it (compileOnly).
      renderer.getDrawingBufferSize(this.postSize);
      this.post = this.postModule.createPost(
        renderer,
        this.scene,
        this.camera,
        this.postSize.x,
        this.postSize.y,
        options,
      );
      this.postOptions = options;
      return;
    }
    this.fetchPost(() => {
      if (this.renderer !== renderer || !QUALITY[this.game.graphicsQuality].post) return;
      this.syncPost(true);
      this.compileHidden(); // the target's programs, before they are first drawn
    });
  }

  /** Imports the post-processing chunk once; `then` runs when it is here. */
  private fetchPost(then?: () => void): void {
    if (this.postModule) {
      then?.();
      return;
    }
    // One import; every caller waits on it (a load asking while the start's fetch is on its way
    // was dropped, and High drew without its post-processing).
    this.postFetch ??= import('./post').then(
      (module) => {
        this.postModule = module;
      },
      (error: unknown) => {
        this.postFetch = null;
        this.game.log.warn('High post-processing did not load; drawing without it', error);
      },
    );
    if (then) void this.postFetch.then(() => (this.postModule ? then() : undefined));
  }

  /**
   * Follows the canvas's size in device pixels where the browser reports it (Chromium, Firefox;
   * not Safari, which keeps three's sizing): the canvas then fills its host by CSS.
   */
  private observeDevicePixels(): void {
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      // Missing where the browser lacks it (typed as always there).
      if (!entry || !('devicePixelContentBoxSize' in entry)) return;
      const box = entry.devicePixelContentBoxSize[0];
      if (!box || box.inlineSize === 0 || box.blockSize === 0) return;
      this.deviceBox = { width: box.inlineSize, height: box.blockSize };
      this.resize();
    });
    try {
      observer.observe(this.canvas, { box: 'device-pixel-content-box' });
    } catch {
      observer.disconnect(); // that box is not supported here
      return;
    }
    this.observed = true;
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.subscriptions.add(() => observer.disconnect());
  }

  /**
   * basic: the look every scene had (hemisphere + sun, no shadows). enhanced, by the preset:
   * - room lights (Medium, High; phase UX2): each room lit by its own fixtures (world/lighting.ts)
   *   — a key spot with shadows under one fixture, fills under others — over a soft hemisphere,
   *   and no sun: a closed room is not lit from outside;
   * - one light (Low, and by default on a software renderer): the sun and a fill fitted over every
   *   resident scene, as before UX2, without shadows at Low.
   * Both with filmic tone mapping. Walls and ceilings cast only under room lights (they keep each
   * key in its room); under the sun they would put every room in their shade.
   */
  private setLighting(mode: 'basic' | 'enhanced'): void {
    this.enhanced = mode === 'enhanced';
    this.roomLit = this.enhanced && QUALITY[this.game.graphicsQuality].roomLights;
    // Low is drawn without the sun and the floors' sheen: its cards would pay for every pixel.
    drawSun(this.roomLit);
    for (const { shiny } of this.sceneRooms.values())
      for (const [floor, room] of shiny) this.shineFloor(floor, room);
    this.hemisphere.color.set(this.enhanced ? '#f2f6ff' : '#ffffff');
    this.hemisphere.groundColor.set(this.enhanced ? '#a9a8a4' : '#56606b');
    // Hidden lights are left out of the shaders; only a change of preset or model changes them.
    this.sun.visible = !this.roomLit;
    this.fill.visible = this.enhanced && !this.roomLit;
    this.roomLights.visible = this.roomLit;
    this.applyQuality();
    const device = this.device;
    if (device) {
      // Filmic tone mapping keeps lit walls from clipping to white (enhanced scenes only).
      device.toneMapping = this.enhanced ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
      device.toneMappingExposure = EXPOSURE;
    }
    for (const { group } of this.sceneRooms.values()) this.shadeShells(group);
    this.placeLights();
  }

  /** Which shell surfaces cast and receive, for the lighting model now in use. */
  private shadeShells(group: THREE.Group): void {
    for (const child of group.children) {
      const part = child.userData.part as 'floor' | 'ceiling' | 'wall' | 'skirting' | undefined;
      if (!(child instanceof THREE.Mesh) || !part) continue;
      child.castShadow = this.roomLit && (part === 'wall' || part === 'ceiling');
      child.receiveShadow = this.roomLit ? part !== 'ceiling' : this.enhanced && part === 'floor';
    }
  }

  /** The lights that follow the resident scenes: the room lights, or the fitted sun. */
  private placeLights(): void {
    this.placeRoomLights();
    this.fitSun();
  }

  /**
   * One-light model: the sun, its shadow box and the fill fitted to the rooms of every resident
   * scene — so what is seen through an open door is lit and shadowed with the rest (phase UX1).
   */
  private fitSun(): void {
    this.sun.position.set(3, 6, 2);
    this.sun.target.position.set(0, 0, 0);
    if (!this.enhanced || this.roomLit) return;
    const { world, scenes } = this.game;
    let min = [Infinity, Infinity];
    let max = [-Infinity, -Infinity];
    const add = (rooms: readonly RoomDefinition[]) => {
      for (const room of rooms) {
        min = [
          Math.min(min[0] ?? 0, room.bounds.min[0]),
          Math.min(min[1] ?? 0, room.bounds.min[2]),
        ];
        max = [
          Math.max(max[0] ?? 0, room.bounds.max[0]),
          Math.max(max[1] ?? 0, room.bounds.max[2]),
        ];
      }
    };
    add(world.activeRooms);
    for (const id of scenes.residentIds) {
      if (id !== scenes.currentSceneId) add(world.roomsOf(id));
    }
    const cx = ((min[0] ?? 0) + (max[0] ?? 0)) / 2;
    const cz = ((min[1] ?? 0) + (max[1] ?? 0)) / 2;
    const half = Math.max((max[0] ?? 0) - (min[0] ?? 0), (max[1] ?? 0) - (min[1] ?? 0)) / 2 + 2;
    this.sun.position.set(cx + 9, 22, cz + 6);
    this.sun.target.position.set(cx, 0, cz);
    this.fill.position.set(cx - 10, 6, cz - 8);
    this.fill.target.position.set(cx, 1, cz);
    const camera = this.sun.shadow.camera;
    camera.left = -half;
    camera.right = half;
    camera.top = half;
    camera.bottom = -half;
    camera.near = 1;
    camera.far = 60;
    camera.updateProjectionMatrix();
  }

  /**
   * The room lights of every resident scene, the current one's first (they keep their slots if a
   * third scene is left open), in the pool. Called whenever a scene comes, goes or is walked into.
   */
  private placeRoomLights(): void {
    const { world, scenes, content } = this.game;
    const itemOf = (id: string) => content.items.tryGet(id);
    const rooms = [...world.activeRooms];
    for (const id of scenes.residentIds) {
      if (id !== scenes.currentSceneId) rooms.push(...world.roomsOf(id));
    }
    // The show's room keeps its slots (no shadow map redrawn as it lights): dimmed by the show.
    // The player's room first: a lite budget's casting key (N11 Tier 2), and the last left out.
    const here = this.game.state.player.roomId;
    const lit = rooms
      .filter((room) => !this.darkRooms.has(room.id) && this.sleep.isVisible(room.id))
      .sort((a, b) => Number(b.id === here) - Number(a.id === here));
    this.roomLights.assign(this.roomLit ? lit.flatMap((room) => roomLights(room, itemOf)) : []);
    const show = this.show.roomId;
    if (show !== null) {
      this.showRows.clear(); // a slot may hold another light now
      this.roomLights.dim(show, this.showShare);
    }
    this.applyAmbient(); // the player may have walked into, or out of, a dark room
    this.darknessDirty = true; // and their body with them
    if (this.roomLights.dropped > 0 && this.roomLights.budget === FULL_LIGHTS) {
      this.game.log.warn(
        `${this.roomLights.dropped} room lights left out: more scenes open than lit`,
      );
    }
  }

  /**
   * The graphics quality preset (render/quality.ts), in enhanced scenes: the sun's shadows and the
   * room light, the key lights' shadow map size, contact shadows, and the finishes of materials
   * and textures (finishes.ts: the whole scene walked again, only when they change). Applied on
   * every scene load and at once when the setting changes; three recompiles what changed.
   */
  private applyQuality(): void {
    const q = QUALITY[this.game.graphicsQuality];
    this.sun.castShadow = this.enhanced && !this.roomLit && q.shadows;
    this.roomLights.shadows = this.roomLit && q.shadows;
    // Lite at Medium on processor graphics (quality.ts lightBudget, N11 Tier 2).
    this.roomLights.budget = lightBudget(
      this.game.graphicsQuality,
      this.game.gpuName,
      devPreference('simlab.dev.lightBudget'),
    );
    // Integrated GPUs at Medium allow one deeper dynamic-resolution step (N11, 2026-12-14).
    this.resolution.setSteps(resolutionStepsFor(this.game.graphicsQuality, this.game.gpuName));
    this.roomLights.mapSize = q.shadowMapSize;
    this.roomLights.softness = q.shadowRadius;
    if (this.shadowCache) this.shadowCache.minInterval = 1 / q.shadowRateHz;
    this.syncPost(this.enhanced && q.post);
    this.syncSurfaces(q.surfaces); // by the preset alone: a scene change passes through basic lighting
    this.containers.setDetail(q.liquids); // High: the meniscus and the ripples
    if (!q.modelDetail) this.detail.drop(this.scene);
    this.syncFittings(q.modelDetail);
    for (const [sceneId, { rooms, enhanced, glass }] of [...this.sceneRooms]) {
      const wanted = q.city === 'none' ? null : q.city;
      if (rooms.some((r) => r.glassFloor) && (glass?.detail ?? null) !== wanted) {
        this.buildRooms(sceneId, rooms, enhanced);
      }
    }
    this.contact.visible = this.enhanced;
    if (this.enhanced) setRoomShadeStrength(q.roomShade, q.roomBounce, 1);
    else setRoomShadeStrength(0, 0, 0);
    // High: the room the player stands in, captured upright; otherwise the generated room, tilted.
    const captured =
      q.roomReflections && this.reflectedRoom !== null
        ? (this.roomEnvironments.get(this.reflectedRoom) ?? null)
        : null;
    const tilt = captured ? 0 : ROOM_LIGHT_TILT;
    if (!q.roomReflections && this.roomEnvironments.size > 0) this.dropRoomReflections(false);
    const reflected = this.enhanced && q.reflections > 0 ? this.reflectionOf(captured) : null;
    if (this.finishes.set(q, reflected, tilt)) {
      this.finishes.adopt(this.scene);
      this.adoptHigh(this.scene);
      for (const [mesh, original] of this.twinned) mesh.material = original;
      this.twinned.clear();
      for (const twin of this.darkTwins.values()) twin.dispose();
      this.darkTwins.clear(); // copies of the old finishes
      this.darknessDirty = true;
    }
    this.body.castShadow = this.enhanced && q.shadows;
    this.mirrorScale = this.enhanced ? q.mirrorScale : 0;
    const environment = this.enhanced ? q.environment : 0;
    this.scene.environment = environment > 0 ? this.reflectionOf(captured) : null;
    this.scene.environmentIntensity = environment;
    this.scene.environmentRotation.x = tilt;
    this.applyAmbient();
  }

  /**
   * The ambient lights. Low's sun and fill (direct lights, of no room) at SWITCHED_OFF_AMBIENT of
   * themselves where the room the player stands in is dark (between rooms: where all the scene's
   * are); the indirect light is darkened per room (applyDarkness), so a lit room seen through a
   * door keeps its own, and a dark one its dark.
   */
  private applyAmbient(): void {
    const [px, , pz] = this.game.state.player.position;
    const here = this.game.world.roomAt(px, pz);
    const rooms = this.game.world.activeRooms;
    let light = rooms.length > 0 ? 0 : 1;
    for (const room of rooms) light = Math.max(light, this.lightOf(room.id));
    if (here) light = this.lightOf(here.id);
    const share = light >= 1 ? 1 : SWITCHED_OFF_AMBIENT + (1 - SWITCHED_OFF_AMBIENT) * light;
    const environment = this.enhanced ? QUALITY[this.game.graphicsQuality].environment : 0;
    this.sun.intensity = (this.enhanced ? 2.2 : 1.4) * share;
    this.fill.intensity = 0.7 * share;
    this.hemisphere.intensity =
      this.roomLit && here?.dark === true
        ? DARK_ROOM_AMBIENT
        : (this.roomLit ? INDOOR_AMBIENT : UNLIT_AMBIENT[this.enhanced ? 'enhanced' : 'basic']) -
          HEMISPHERE_GIVES_WAY * environment;
    this.scene.environmentIntensity = environment;
  }

  /**
   * Each mesh of a dark room takes its indirect light (ambient, environment, reflections; not the
   * lamps) at SWITCHED_OFF_AMBIENT through an ambient-occlusion map: in place where its material is
   * drawn only in dark rooms, on a dark twin where a lit room draws it too. On events only
   * (darknessDirty), never per frame.
   */
  private applyDarkness(): void {
    this.darknessDirty = false;
    this.swapShow(false); // the switched rooms judged on the materials' own
    this.darken();
    this.swapShow(true);
  }

  /** A room's own light now: 0 switched off, the show's ramp in its room, else 1. */
  private lightOf(roomId: string): number {
    if (this.darkRooms.has(roomId)) return 0;
    return roomId === this.show.roomId ? this.showLight : 1;
  }

  private darken(): void {
    const none = this.darkRooms.size === 0;
    if (none && this.darkened.size === 0 && this.twinned.size === 0) return;
    for (const [mesh, original] of this.twinned) mesh.material = original;
    this.twinned.clear();
    const uses = new Map<RoomLitMaterial, { dark: THREE.Mesh[]; lit: boolean }>();
    const visit = (root: THREE.Object3D, roomId: string | undefined) =>
      root.traverse((object) => {
        if (!(object as Partial<THREE.Mesh>).isMesh) return;
        const mesh = object as THREE.Mesh;
        if (!roomLit(mesh.material)) return;
        const room = (mesh.userData.roomId as string | undefined) ?? roomId;
        const use = uses.get(mesh.material) ?? { dark: [], lit: false };
        if (room !== undefined && this.darkRooms.has(room)) use.dark.push(mesh);
        else use.lit = true;
        uses.set(mesh.material, use);
      });
    for (const { group } of this.sceneRooms.values()) visit(group, undefined);
    for (const { group, entity } of this.views.values()) visit(group, entity.roomId);
    // The player's body and first-person hands: in the room the player stands in.
    const [px, , pz] = this.game.state.player.position;
    const here = this.game.world.roomAt(px, pz)?.id;
    visit(this.body.group, here);
    visit(this.hands.group, here);
    // Decor is batched per room.
    for (const sceneId of this.game.scenes.residentIds) {
      for (const mesh of this.decor.meshesOf(sceneId)) visit(mesh, this.decor.roomOf(mesh));
    }
    for (const m of this.darkened) {
      const use = uses.get(m);
      if (use && use.dark.length > 0 && !use.lit) continue;
      this.shade(m, false);
      this.darkened.delete(m);
    }
    for (const [m, use] of uses) {
      if (use.dark.length === 0) continue;
      if (!use.lit) {
        if (!this.darkened.has(m)) this.shade(m, true);
        this.darkened.add(m);
        continue;
      }
      let twin = this.darkTwins.get(m);
      if (!twin) {
        twin = m.clone();
        this.shade(twin, true);
        this.darkTwins.set(m, twin);
      }
      for (const mesh of use.dark) {
        this.twinned.set(mesh, m);
        mesh.material = twin;
      }
    }
    this.surfaces.adopt(this.scene); // the dark twins, copies without the surface's patch
  }

  /**
   * The held object's see-through copy (Phú 2026-11-30: the extinguisher shows where it will go):
   * at `interaction.setDownGhost`, made from the held object's view the first time (its geometry
   * shared, its lit materials one see-through white), hidden while there is no spot.
   */
  private placeGhost(): void {
    const pose = this.game.interaction.setDownGhost;
    const heldId = this.game.interaction.heldId;
    // Let go: gone (its view may be rebuilt or freed); held but no spot: hidden.
    if (heldId === null) {
      if (this.ghost) this.dropGhost();
      return;
    }
    if (!pose) {
      if (this.ghost) this.ghost.visible = false;
      return;
    }
    if (this.ghostOf !== heldId) {
      this.dropGhost();
      const view = this.views.get(heldId);
      if (!view) return;
      const copy = view.group.clone(true);
      copy.traverse((object) => {
        const mesh = object as Partial<THREE.Mesh> & THREE.Object3D;
        if (mesh.isMesh !== true) {
          if (object !== copy && (object as Partial<THREE.Line>).material) object.visible = false;
          return;
        }
        const lit = mesh.material as Partial<THREE.MeshStandardMaterial & THREE.MeshToonMaterial>;
        const drawn =
          !mesh.name.startsWith('outline') &&
          (lit.isMeshStandardMaterial || lit.isMeshToonMaterial);
        mesh.material = GHOST;
        mesh.visible = drawn === true && mesh.visible;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      });
      copy.name = 'set-down-ghost';
      this.scene.add(copy);
      this.ghost = copy;
      this.ghostOf = heldId;
    }
    if (!this.ghost) return;
    this.ghost.position.fromArray(pose.position);
    this.ghost.quaternion.fromArray(pose.rotation);
    this.ghost.visible = true;
  }

  /** The see-through copy gone (its geometry is the held object's view's). */
  private dropGhost(): void {
    this.ghost?.removeFromParent();
    this.ghost = null;
    this.ghostOf = null;
  }

  private shade(m: RoomLitMaterial, dark: boolean): void {
    m.aoMap = dark ? this.unlit : null;
    m.aoMapIntensity = dark ? 1 - SWITCHED_OFF_AMBIENT : 1;
    m.needsUpdate = true;
  }

  /**
   * A light switch's room went dark or lit again: its spots leave or rejoin the pool, its ceiling's
   * glow and its fixtures follow, and the ambient where the player stands.
   */
  private switched(roomId: string, off: boolean): void {
    if (off === this.darkRooms.has(roomId)) return;
    if (off) this.darkRooms.add(roomId);
    else this.darkRooms.delete(roomId);
    this.relight(roomId);
  }

  /** Dark by its switch, or held dark by the lights-on show. */
  private isDark(roomId: string): boolean {
    return this.darkRooms.has(roomId) || this.showDark === roomId;
  }

  /** Room `roomId` drawn as dark or lit as isDark now says. */
  private relight(roomId: string): void {
    const ceiling = this.ceilings.get(roomId);
    if (ceiling) ceiling.emissiveIntensity = this.isDark(roomId) ? 0 : CEILING_GLOW;
    this.placeRoomLights();
    for (const view of this.views.values()) {
      const { entity } = view;
      if (entity.roomId === roomId && entity.item.visual.material === 'light')
        this.refresh(entity.id);
    }
    this.darknessDirty = true;
  }

  /**
   * Whether the show can be drawn now: a preset with it (High: quality.ts `lightShow`,
   * their bloom the same) on WebGL, with the room lights.
   */
  private showSupported(): boolean {
    return this.roomLit && QUALITY[this.game.graphicsQuality].lightShow;
  }

  /**
   * Whether a door's opening plays the show: supported, the player's setting on, and not under
   * automation (navigator.webdriver: e2e, probes, benches) unless a developer forces it.
   */
  private showWanted(): boolean {
    return this.showSupported() && this.game.lightShow && (!navigator.webdriver || showForced());
  }

  /**
   * A door opened at `door` (`ids`: its leaves) onto room `beyond` (a walk-through door's), or onto
   * the room on the far side of its doorway (a slider): that lab room — not the player's, not lit
   * yet this visit, not switched off, no other player in it — is held dark and the lights-on show
   * begins. Otherwise it is simply lit, as before.
   */
  private doorOpened(door: Readonly<Vec3>, ids: readonly string[], beyond: string | null): void {
    const { world, content } = this.game;
    const [px, , pz] = this.game.state.player.position;
    const here = world.roomAt(px, pz);
    if (here) this.shownRooms.add(here.id);
    if (this.show.roomId !== null || !this.showWanted()) return;
    let room = beyond === null ? undefined : this.residentRoom(beyond);
    if (beyond === null) {
      const m = 0.6; // the doorway's middle is in the wall between the two rooms
      room = this.residentRooms().find(({ id, bounds: { min, max } }) => {
        if (id === here?.id) return false;
        return (
          door[0] > min[0] - m &&
          door[0] < max[0] + m &&
          door[2] > min[2] - m &&
          door[2] < max[2] + m
        );
      });
    }
    if (!room || room.id === here?.id || this.shownRooms.has(room.id)) return;
    if (this.darkRooms.has(room.id)) return;
    const id = room.id;
    if (!content.laboratories.all().some((lab) => lab.rooms.includes(id))) return;
    this.shownRooms.add(id);
    if (this.peerIn(id)) return; // another player's in it: it is theirs, lit
    this.startShow(room, door, ids);
  }

  /** The show in `room`, from its doorway at `door` (`ids`: the door's leaves, watched shutting). */
  private startShow(room: RoomDefinition, door: Readonly<Vec3>, ids: readonly string[]): void {
    const id = room.id;
    const furnishings: THREE.Box3[] = [];
    const fixtures: THREE.Box3[] = [];
    const matrix = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const held = this.game.interaction.heldId;
    // What is drawn in the room now: not a door's leaves, nothing hidden or held.
    for (const view of this.views.values()) {
      const { entity, group } = view;
      const { item, pose } = entity;
      if (entity.roomId !== id || item.door || item.slider || entity.id === held) continue;
      if (!group.visible || this.roomOfView(view) !== id) continue;
      const [sx, sy, sz] = item.visual.size;
      const light = item.visual.material === 'light';
      // Furnishings: what stands in the room, not glassware, signs or panels on a wall.
      if (!light && (Math.max(sx, sy, sz) < 0.35 || Math.min(sx, sy, sz) < 0.04)) continue;
      matrix.compose(at.fromArray(pose.position), turn.fromArray(pose.rotation), one);
      const half = new THREE.Vector3(sx / 2, sy / 2, sz / 2);
      const box = new THREE.Box3(half.clone().negate(), half).applyMatrix4(matrix);
      (light ? fixtures : furnishings).push(box);
    }
    this.show.start({ room, door, furnishings, fixtures });
    const device = this.device;
    if (device) {
      device.getDrawingBufferSize(this.bufferSize);
      this.show.viewport(this.bufferSize.x, this.bufferSize.y, device.getPixelRatio());
    }
    this.showDark = id;
    this.showLight = 0;
    this.showDoor = { ids, shut: false };
    this.game.doors.holdOpen(ids, true);
    this.showRows.clear();
    this.relight(id); // its lights dimmed to the show's (none yet), its fixtures and ceiling dark
  }

  /**
   * The show one frame on: the room's lights row by row, then its own light ramped up (spots,
   * ceiling glow, indirect light, the ambient there) — uniforms and intensities only. Paused or
   * with the tab hidden (`showHold`), it holds where it is without advancing or firing sounds
   * (owner, N11 2026-12-14). At its end, or cut short (`showCut`), the room is simply lit.
   */
  private followShow(dt: number): void {
    const id = this.show.roomId;
    if (id === null) return;
    const watch = this.watchShow(id);
    if (showCut(watch)) {
      this.endShow();
      return;
    }
    if (showHold(watch)) return;
    const stage = this.show.update(dt);
    if (!stage || stage.done) {
      this.endShow();
      return;
    }
    if (stage.lit && this.showDark !== null) {
      this.showDark = null; // its fixtures glow again
      this.relight(id);
    }
    this.showLight = stage.light;
    this.roomLights.dim(id, this.showShare);
    const ceiling = this.ceilings.get(id);
    if (ceiling) {
      ceiling.emissiveIntensity = CEILING_GLOW * stage.light;
      const twin = this.showTwins.get(ceiling);
      if (twin) twin.emissiveIntensity = ceiling.emissiveIntensity;
    }
    const strength = (1 - SWITCHED_OFF_AMBIENT) * (1 - stage.light);
    for (const twin of this.showTwins.values()) twin.aoMapIntensity = strength;
    this.applyAmbient();
  }

  /** What may hold or cut the show in room `id`, now (filled in place). */
  private watchShow(id: string): ShowWatch {
    const { state, world } = this.game;
    const w = this.watch;
    w.playing = state.session.phase === 'playing';
    w.paused = state.session.paused;
    w.hidden = typeof document !== 'undefined' && document.hidden;
    w.peerInRoom = this.peerIn(id);
    w.switchedOff = this.darkRooms.has(id);
    w.doorShut = this.showDoor?.shut === true;
    const [px, , pz] = state.player.position;
    w.playerInRoom = world.roomAt(px, pz)?.id === id;
    w.supported = this.showSupported();
    return w;
  }

  /** Whether another player of the LAN room stands in room `id`. */
  private peerIn(id: string): boolean {
    const { peers, scenes, world } = this.game;
    for (const player of peers.players) {
      const offset = player.sceneId ? scenes.offsetOf(player.sceneId) : null;
      if (offset && world.roomAt(player.x + offset[0], player.z + offset[2])?.id === id)
        return true;
    }
    return false;
  }

  /** A door with leaves `ids` shuts: the show opened through it is watched for that. */
  private doorShut(ids: readonly string[]): void {
    const door = this.showDoor;
    if (door && ids.some((id) => door.ids.includes(id))) door.shut = true;
  }

  /**
   * The show over (ended or cut short): its drawing gone, its door hold released, every material
   * given back, the room lit exactly as one never darkened (its lights' own intensities, the
   * ceiling's glow).
   */
  private endShow(): void {
    const id = this.show.roomId;
    if (id === null) return;
    this.show.clear();
    if (this.showDoor) this.game.doors.holdOpen(this.showDoor.ids, false);
    this.game.events.publish('LightShowSound', { sound: 'over', position: [0, 0, 0] });
    this.swapShow(false);
    for (const twin of this.showTwins.values()) twin.dispose();
    this.showTwins.clear();
    this.showRows.clear();
    this.showDark = null;
    this.showDoor = null;
    this.showLight = 1;
    this.relight(id);
  }

  /**
   * The show room's lit materials swapped for their darkened copies (on), or given back. A copy
   * takes its original's glow at each swap (a fixture lit again, the focus): swaps come on events.
   */
  private swapShow(on: boolean): void {
    for (const [mesh, original] of this.showSwapped) mesh.material = original;
    this.showSwapped.clear();
    const id = this.show.roomId;
    if (!on || id === null) return;
    const strength = (1 - SWITCHED_OFF_AMBIENT) * (1 - this.showLight);
    for (const root of this.objectsOf(id)) {
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!(object as Partial<THREE.Mesh>).isMesh || !roomLit(mesh.material)) return;
        const m = mesh.material;
        let twin = this.showTwins.get(m);
        if (!twin) {
          twin = this.darkCopy(m);
          this.showTwins.set(m, twin);
        }
        twin.emissive.copy(m.emissive);
        twin.emissiveIntensity = m.emissiveIntensity;
        twin.aoMapIntensity = strength;
        this.showSwapped.set(mesh, m);
        mesh.material = twin;
      });
    }
    this.surfaces.adopt(this.scene); // the copies, without the surface's patch
  }

  /** `m` as a dark room draws it (shade): its indirect light through the black AO map. */
  private darkCopy(m: RoomLitMaterial): RoomLitMaterial {
    const twin = m.clone();
    twin.aoMap = this.unlit;
    twin.aoMapIntensity = 1 - SWITCHED_OFF_AMBIENT;
    showMirror(twin, m.defines?.FLOOR_MIRROR !== undefined); // a floor's sheen goes out with its lamps
    return twin;
  }

  /**
   * A lab's scene attached where a show may play: its rooms' darkened copies and the show's own
   * materials compiled in idle time and kept (compileOnly), so the room going dark and lighting
   * again links no program in a frame. The copies themselves are freed; a show makes its own.
   */
  private prepareShow(sceneId: string): void {
    const renderer = this.renderer;
    if (!renderer || !this.showWanted()) return;
    const labs = this.game.content.laboratories.all();
    const rooms = this.game.world
      .roomsOf(sceneId)
      .filter((room) => labs.some((lab) => lab.rooms.includes(room.id)));
    if (rooms.length === 0) return;
    // A room's copies an idle task, then compiled in batches with the frames between (all of a
    // lab's rooms and every copy in one call took a task of ~0.12 s on the walk up to the Physics
    // door: RTX 5070 laptop, High; N11 wing entry, 2026-12-14). Every batch is issued before any
    // wait, as the one call did: the show may begin as soon as a door opens, and a program not yet
    // begun then is linked whole inside that frame (0.14–0.28 s each, the same laptop, when the
    // batches waited their turn).
    const copies = this.show.standIns();
    const twins = new Map<RoomLitMaterial, RoomLitMaterial>();
    for (const room of rooms) {
      this.idle.push(() => {
        if (this.renderer !== renderer) return;
        for (const root of this.objectsOf(room.id)) {
          root.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (!(object as Partial<THREE.Mesh>).isMesh || !roomLit(mesh.material)) return;
            let twin = twins.get(mesh.material);
            if (!twin) {
              twin = this.darkCopy(mesh.material);
              twins.set(mesh.material, twin);
            }
            const copy = mesh.clone(false); // an instanced part stays instanced
            copy.material = twin;
            this.surfaces.adopt(copy);
            copies.push(copy);
          });
        }
      });
    }
    this.idle.push(() => {
      if (this.renderer !== renderer) {
        for (const twin of twins.values()) twin.dispose();
        return;
      }
      this.compileOnly(renderer, copies, SHOW_COMPILE_BATCH, this.scene, true)
        .catch((error: unknown) => this.game.log.warn('Lights-on show did not compile', error))
        .finally(() => {
          for (const twin of twins.values()) twin.dispose();
        });
    });
    this.runIdle();
  }

  /**
   * Developer stills of the show (dev builds: the debug panel's `window.simlabLightShow`): starts
   * it in the room the player stands in, else the first one ahead of them, from its doorway
   * nearest the player — whatever its lab, its visit, the setting or automation. Returns the
   * room's id, or why it cannot be drawn here.
   */
  devShowStart(): string {
    if (!this.showSupported()) return 'not drawn here: High with room lights only';
    this.endShow();
    const { world, state } = this.game;
    const p = state.player;
    let room: RoomDefinition | undefined;
    for (let d = 0; d <= 20 && !room; d += 0.5) {
      const x = p.position[0] - Math.sin(p.yaw) * d;
      const z = p.position[2] - Math.cos(p.yaw) * d;
      room = world.roomAt(x, z) ?? undefined;
    }
    if (!room) return 'no room here or ahead';
    const door = doorwayNear(room, p.position) ?? p.position;
    this.startShow(room, door, []);
    return room.id;
  }

  /** The developer's show held at `t` s (its stills are the same each time), or let run (null). */
  devShowFreeze(t: number | null): void {
    this.show.freeze(t);
  }

  /** Seconds into the running show, or null (the developer's hook). */
  get devShowTime(): number | null {
    return this.show.time;
  }

  /** The room light, prefiltered (PMREM) once; never per frame. Null before WebGL exists. */
  /**
   * High: four times a second, the room under the player; on entering one, its captured
   * reflections (captured the first time, once nothing is being warmed) become the scene's. A room
   * within CAPTURE_AHEAD_M is captured ahead (Phú, 2026-11-14: a lab's first visit came in with the
   * hall's reflections and changed a moment later): walked into, its own show at once.
   */
  private followRoomReflections(dt: number, x: number, z: number): void {
    this.reflectionClock += dt;
    if (this.reflectionClock < 0.25) return;
    this.reflectionClock = 0;
    if (!this.enhanced || !QUALITY[this.game.graphicsQuality].roomReflections) return;
    const room = this.game.world.roomAt(x, z)?.id ?? null;
    if (room === null || this.warming) return;
    if (room === this.reflectedRoom) {
      if (!this.capture) this.captureAhead(x, z);
      return;
    }
    if (!this.roomEnvironments.has(room)) {
      if (this.capture?.roomId !== room) this.startCapture(room);
      return; // taken over the next frames (captureStep), then applied
    }
    this.reflectedRoom = room;
    this.applyQuality();
  }

  /**
   * The first room of a neighbour scene (through a door: the lab beyond the hall's) near the player
   * whose reflections are not taken. Not the current scene's other rooms: they are captured on
   * entering as before (ahead, High under software WebGL fell to 1 frame a second, settings.spec).
   */
  private captureAhead(x: number, z: number): void {
    const { scenes, world } = this.game;
    for (const id of scenes.residentIds) {
      if (id === scenes.currentSceneId) continue;
      for (const room of world.roomsOf(id)) {
        if (this.roomEnvironments.has(room.id) || !this.sleep.isVisible(room.id)) continue;
        const { min, max } = room.bounds;
        const dx = Math.max(min[0] - x, 0, x - max[0]);
        const dz = Math.max(min[2] - z, 0, z - max[2]);
        if (Math.hypot(dx, dz) > CAPTURE_AHEAD_M) continue;
        this.startCapture(room.id);
        return;
      }
    }
  }

  /** A resident room by id: the current scene's or a neighbour's. */
  private residentRoom(roomId: string) {
    const { scenes, world } = this.game;
    for (const id of scenes.residentIds) {
      const room = world.roomsOf(id).find((r) => r.id === roomId);
      if (room) return room;
    }
    return world.activeRooms.find((r) => r.id === roomId);
  }

  /**
   * A room's reflections: six views from its middle at eye height into a small cube (the hands and
   * body hidden), prefiltered for rough and smooth surfaces alike. Once per room per visit. Taken a
   * face a frame, with the frame's shadows as they are: all six at once, each drawing every light's
   * shadows again, stalled the frame a door opened on (~200 ms on the RTX 5070, Phase G profile).
   */
  private startCapture(roomId: string): void {
    this.dropCapture();
    const room = this.residentRoom(roomId);
    const device = this.device;
    if (!device || !room) return;
    const { min, max } = room.bounds;
    const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    const cube = new THREE.CubeCamera(0.1, 60, target);
    cube.position.set(
      (min[0] + max[0]) / 2,
      Math.min(min[1] + 1.6, max[1] - 0.2),
      (min[2] + max[2]) / 2,
    );
    cube.coordinateSystem = device.coordinateSystem;
    cube.updateCoordinateSystem();
    cube.updateMatrixWorld(true);
    this.capture = { roomId, target, cube, face: 0 };
  }

  /** One face of the capture under way; after the sixth, its reflections prefiltered and applied. */
  private captureStep(): void {
    const job = this.capture;
    const { renderer } = this;
    if (!job || !renderer) return;
    // Not while the lights-on show darkens a room: its reflections would keep the dark (or the LEDs).
    if (this.show.roomId !== null) return;
    const here = this.game.world.roomAt(this.eyeAt.x, this.eyeAt.z)?.id;
    if (!this.game.world.hasRoom(job.roomId)) {
      this.dropCapture();
      return;
    } // its scene gone before it was done
    const shown = { hands: this.hands.group.visible, body: this.body.group.visible };
    this.hands.group.visible = false;
    this.body.group.visible = false;
    // A room reflecting its own old reflection would brighten: none, by its strength — not by
    // taking the map away, which changes every lit material's program (all compiled again, in
    // one frame: 2.4–3.3 s in the pendulum bay at High, G-2).
    const strength = this.scene.environmentIntensity;
    this.scene.environmentIntensity = 0;
    // The frame's own shadows serve.
    const autoShadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    const before = renderer.getRenderTarget();
    try {
      const camera = job.cube.children[job.face] as THREE.Camera;
      renderer.setRenderTarget(job.target, job.face);
      renderer.render(this.scene, camera);
      job.face++;
    } finally {
      renderer.setRenderTarget(before);
      renderer.shadowMap.autoUpdate = autoShadows;
      this.scene.environmentIntensity = strength;
      this.hands.group.visible = shown.hands;
      this.body.group.visible = shown.body;
    }
    if (job.face < 6) return;
    try {
      const cube = job.target.texture;
      this.roomEnvironments.set(job.roomId, this.pmremOf(renderer).fromCubemap(cube).texture);
    } finally {
      this.dropCapture();
    }
    if (here !== job.roomId) return; // taken ahead: applied when walked into
    this.reflectedRoom = job.roomId;
    this.applyQuality();
  }

  private dropCapture(): void {
    this.capture?.target.dispose();
    this.capture = null;
  }

  /** Frees the captured rooms (a scene unloaded, or High left); the generated room comes back. */
  private dropRoomReflections(apply = true): void {
    this.dropCapture();
    for (const texture of this.roomEnvironments.values()) texture.dispose();
    this.roomEnvironments.clear();
    this.reflectedRoom = null;
    if (apply) this.applyQuality();
  }

  /** What reflects: the room captured, or else the generated one. */
  private reflectionOf(captured: THREE.Texture | null): THREE.Texture | null {
    return captured ?? this.environmentMap();
  }

  private environmentMap(): THREE.Texture | null {
    if (!this.renderer) return null;
    if (!this.environment) {
      const pmrem = this.pmremOf(this.renderer);
      const room = new RoomEnvironment();
      this.environment = pmrem.fromScene(room, 0.04).texture;
      room.dispose();
    }
    return this.environment;
  }

  /**
   * The one prefilter (three keeps its programs with it), its cubemap program compiled with it:
   * one made and freed per room capture compiled and linked again each time, in the frame a room
   * was walked into (~130 ms on the RTX 5070 at High, 2026-11-14).
   */
  private pmremOf(renderer: THREE.WebGLRenderer): THREE.PMREMGenerator {
    if (!this.pmrem) {
      this.pmrem = new THREE.PMREMGenerator(renderer);
      this.pmrem.compileCubemapShader();
    }
    return this.pmrem;
  }

  /** Room `roomId`'s ceiling box as drawn now (an emergency blows a hole in it), or null. */
  private ceilingOf(roomId: string): THREE.Mesh | null {
    for (const { group } of this.sceneRooms.values()) {
      for (const child of group.children) {
        if (
          child instanceof THREE.Mesh &&
          child.userData.part === 'ceiling' &&
          child.userData.roomId === roomId &&
          child.geometry instanceof THREE.BoxGeometry
        ) {
          return child;
        }
      }
    }
    return null;
  }

  /** The picture a floor or the ceilings are laid with, made on first use. */
  private shellImage(look: FloorLook | 'ceiling'): ShellImage | null {
    let image = this.shellImages.get(look);
    if (image === undefined) {
      image = look === 'ceiling' ? ceilingImage() : floorImage(look);
      this.shellImages.set(look, image);
    }
    return image;
  }

  /**
   * Floors show their sheen: not on Low, nor on a software renderer (drawn without the shade its
   * shader is part of).
   */
  private get floorsShine(): boolean {
    return this.roomLit && !this.game.softwareRenderer;
  }

  /**
   * The sheen of a room's floor: its walls and lamps, seen in it (floorMirror.ts). Where floors
   * show none, not even the walls' map is made.
   */
  private shineFloor(floor: THREE.MeshStandardMaterial, room: RoomDefinition): void {
    if (!this.floorsShine || floor.userData.floorMirror !== undefined) {
      showMirror(floor, this.floorsShine);
      return;
    }
    const lamps = room.placements.flatMap((p): Lamp[] => {
      const visual = this.game.content.items.tryGet(p.item)?.visual;
      if (visual?.material !== 'light' || p.position[1] < room.bounds.max[1] - 0.3) return [];
      const [w, , d] = visual.size;
      const turned = Math.abs(Math.sin(p.rotationY)) > 0.5;
      return [[p.position[0], p.position[2], (turned ? d : w) / 2, (turned ? w : d) / 2]];
    });
    mirrorFloor(floor, room, this.wallsOf(room), lamps, this.skyGlass.low);
  }

  /** The sun through the windows of the rooms there are, by the hour. */
  private followSun(clockS: number, dt: number): void {
    const { roomId } = this.game.state.player;
    if (roomId !== this.sunRoom) {
      this.sunRoom = roomId;
      const windows = [...this.sceneRooms.values()].map((scene) => scene.windows);
      const roof = windows.find((w) => w.roof)?.roof ?? null;
      this.sunlight.look(
        windows.flatMap((w) => w.panes),
        roof,
        roomId,
      );
    }
    this.sunlight.update(clockS, dt, this.roomLit, this.life.quiet);
  }

  /**
   * Floor, ceiling and wall boxes per room of scene `sceneId` from `roomSlabs`, the shapes physics
   * collides with, in that scene's lighting (`enhanced`).
   */
  private buildRooms(sceneId: string, rooms: readonly RoomDefinition[], enhanced: boolean): void {
    this.clearRooms(sceneId);
    const group = new THREE.Group();
    const { city } = QUALITY[this.game.graphicsQuality];
    let glass: SceneRooms['glass'] = null;
    let glassScene: RoomDefinition | null = null;
    const panes: SunPane[] = [];
    let roof: SunRoof | null = null;
    const all: THREE.Material[] = [];
    const shiny: [THREE.MeshStandardMaterial, RoomDefinition][] = [];
    for (const room of rooms) {
      // Enhanced: matte paint on walls and ceiling, a sealed floor with a little sheen under the
      // sun, the ceiling's glow; basic keeps the look every room had (fully rough, no glow).
      const materials = {
        wall: new THREE.MeshStandardMaterial({
          color: room.wallColor,
          roughness: enhanced ? WALL_ROUGHNESS : 1,
        }),
        floor: new THREE.MeshStandardMaterial({
          color: enhanced ? floorColorOf(room) : room.floorColor,
          roughness: enhanced ? FLOOR_ROUGHNESS : 1,
        }),
        // A darkened room's ceiling is matte black and never glows (Phú 2026-12-11: the optics
        // darkroom); its emissive stays black, so relight's intensity changes nothing there.
        ceiling: new THREE.MeshStandardMaterial(
          room.dark
            ? { color: DARK_CEILING, roughness: 1 }
            : {
                color: CEILING,
                ...(enhanced ? { emissive: CEILING, emissiveIntensity: CEILING_GLOW } : {}),
              },
        ),
      };
      all.push(materials.wall, materials.floor, materials.ceiling);
      materials.floor.userData.surface = FLOOR_SURFACES[room.floor]; // High (surfaces.ts)
      materials.wall.userData.surface = SHELL_SURFACES.wall;
      materials.ceiling.userData.surface = SHELL_SURFACES.ceiling;
      this.ceilings.set(room.id, materials.ceiling);
      if (enhanced && this.isDark(room.id)) materials.ceiling.emissiveIntensity = 0;
      // Half thickness: the two rooms either side of a doorway each draw their half of the
      // shared wall, so their faces never coincide (no z-fighting). Inner faces are unchanged.
      const slabs = roomSlabs(room, WALL_THICKNESS / 2);
      const hole = enhanced && room.glassFloor && city !== 'none' ? glassRect(room) : null;
      for (const { part, center, halfExtents: h } of slabs) {
        if (part === 'floor' && hole) {
          this.layGlassFloor(group, room, materials.floor, center, h, hole);
          glass = {
            box: glassBox(hole, room.bounds.min[1]),
            detail: city === 'full' ? 'full' : 'simple',
            roomId: room.id,
            room,
          };
          glassScene = room;
          continue;
        }
        const geometry = new THREE.BoxGeometry(2 * h[0], 2 * h[1], 2 * h[2]);
        // Enhanced: the floor as it is laid, the ceiling in 0.6 m panels.
        if (enhanced && part !== 'wall') {
          const image = this.shellImage(part === 'floor' ? floorLook(room) : 'ceiling');
          if (image) {
            layImage(geometry, image, 2 * h[0], 2 * h[2]);
            materials[part].map = image.texture;
          }
        }
        const mesh = new THREE.Mesh(geometry, materials[part]);
        mesh.position.fromArray(center);
        mesh.userData.part = part; // what casts and receives follows the model (shadeShells)
        mesh.userData.roomId = room.id; // its light goes with the room's (applyDarkness)
        group.add(mesh);
      }
      // Enhanced: a skirting where the walls meet the floor (a room's one more draw).
      const skirting = enhanced ? baseboards(room, slabs) : null;
      if (skirting) {
        const trim = new THREE.MeshStandardMaterial({
          color: skirtingOf(room),
          roughness: SKIRTING_ROUGHNESS,
        });
        trim.userData.surface = SHELL_SURFACES.skirting;
        all.push(trim);
        const mesh = new THREE.Mesh(skirting, trim);
        mesh.userData.part = 'skirting';
        mesh.userData.roomId = room.id;
        group.add(mesh);
      }
      // Its style's cladding and decoration (Phase U): a draw per finish, in the shared palette.
      for (const { finish, geometry } of this.dressOf(room)) {
        const material =
          finish === 'outside-sky' ? this.skyGlass.material : this.palette.finish(finish);
        if (finish === 'outside-sky') {
          panes.push(...panesOf(room, geometry));
          roof ??= roofOf(room, geometry);
        }
        const mesh = new THREE.Mesh(geometry, material);
        mesh.userData.part = 'skirting'; // receives shadows, casts none
        mesh.userData.roomId = room.id;
        group.add(mesh);
      }
      if (enhanced && shinyFloor(room)) {
        shiny.push([materials.floor, room]);
        this.shineFloor(materials.floor, room);
      }
      if (room.style === 'optics-darkroom')
        this.darkroomGlow.add(room.id, group, laserPath(room), all);
      for (const ambient of this.ambients) ambient.add(room, group, all, this.ambientTools);
      if (enhanced && QUALITY[this.game.graphicsQuality].modelDetail)
        this.addFittings(group, room, rooms);
    }
    this.shadeShells(group);
    this.finishes.adopt(group); // the tiles' filtering
    this.adoptHigh(group);
    makeStillTree(group); // walls, floors and their dressing stand still (stillMatrices.ts)
    this.rooms.add(group);
    this.darknessDirty = true;
    this.shadeSoon();
    const windows = { panes, roof };
    this.sceneRooms.set(sceneId, { group, materials: all, rooms, enhanced, shiny, glass, windows });
    this.sunRoom = undefined;
    // Its city is loaded when the player comes to the glass's room (`syncCity`), not with the
    // scene: a neighbour scene attached while the player is elsewhere brings no city.
    if (glass && glassScene) this.glassRooms.set(glass.roomId, sceneId);
  }

  private shadeSoon(): void {
    if (!this.game.softwareRenderer) this.shadeAt = performance.now() + SHADE_WAIT_MS;
  }

  /** The soft shade of the rooms here and what stands on their floors (roomShade.ts). */
  private shadeRooms(): void {
    this.shadeAt = Infinity;
    const things: Footprint[] = [];
    const pools: Pool[] = [];
    const rooms = [...this.sceneRooms.values()].flatMap((scene) => scene.rooms);
    // The topic rooms' apparatus in a pool of light each.
    const lit = new Map(rooms.filter((r) => r.zone && !r.dark).map((r) => [r.id, r]));
    for (const entity of this.game.world.allEntities()) {
      const f = footprint(entity);
      if (f) things.push(f);
      const room = lit.get(entity.roomId);
      if (room && entity.item.tags.includes('apparatus')) pools.push({ at: boxOf(entity), room });
    }
    setRoomShade(shadeMap(rooms, things, pools));
  }

  /** High's fittings in a room (dress/fittings.ts): a draw per finish, like its dressing. */
  private addFittings(
    group: THREE.Group,
    room: RoomDefinition,
    scene: readonly RoomDefinition[],
  ): THREE.Mesh[] {
    const sizeOf = (id: string) => this.game.content.items.tryGet(id)?.visual.size;
    return fittings(room, sizeOf, scene).map(({ finish, geometry }) => {
      const mesh = new THREE.Mesh(geometry, this.palette.finish(finish));
      mesh.userData.part = 'skirting'; // receives shadows, casts none
      mesh.userData.roomId = room.id;
      mesh.userData.fitting = true;
      group.add(mesh);
      return mesh;
    });
  }

  /** High's fittings added to every enhanced scene's rooms, or taken away and freed. */
  private syncFittings(on: boolean): void {
    for (const { group, rooms, enhanced } of this.sceneRooms.values()) {
      const had = group.children.filter((child) => child.userData.fitting === true);
      if (on === had.length > 0 || !enhanced) continue;
      if (!on) {
        for (const mesh of had) {
          mesh.removeFromParent();
          (mesh as THREE.Mesh).geometry.dispose();
        }
        continue;
      }
      for (const room of rooms) {
        for (const mesh of this.addFittings(group, room, rooms)) {
          this.adoptHigh(mesh);
          this.sleep.adopt(room.id, mesh);
        }
      }
      this.shadeShells(group);
    }
    this.darknessDirty = true;
  }

  /**
   * A floor slab with a glass area (Phase V-2): the slab laid round it in its tiles (their joints
   * where the whole slab's are), the glass, and its steel grid.
   */
  private layGlassFloor(
    group: THREE.Group,
    room: RoomDefinition,
    floor: THREE.MeshStandardMaterial,
    center: readonly number[],
    h: readonly number[],
    hole: Rect,
  ): void {
    const [cx = 0, cy = 0, cz = 0] = center;
    const [hx = 0, hy = 0, hz = 0] = h;
    const slab: Rect = [cx - hx, cx + hx, cz - hz, cz + hz];
    const image = this.shellImage(floorLook(room));
    if (image) floor.map = image.texture;
    for (const [x0, x1, z0, z1] of around(slab, hole)) {
      const geometry = new THREE.BoxGeometry(x1 - x0, 2 * hy, z1 - z0).translate(
        (x0 + x1) / 2,
        cy,
        (z0 + z1) / 2,
      );
      // The whole slab's texture coordinates (BoxGeometry's top face: u east, v north).
      const p = geometry.getAttribute('position');
      const uv = geometry.getAttribute('uv');
      for (let i = 0; i < p.count; i++) {
        uv.setXY(i, (p.getX(i) - slab[0]) / (2 * hx), 1 - (p.getZ(i) - slab[2]) / (2 * hz));
      }
      if (image) layImage(geometry, image, 2 * hx, 2 * hz);
      const mesh = new THREE.Mesh(geometry, floor);
      mesh.userData.part = 'floor';
      mesh.userData.roomId = room.id;
      group.add(mesh);
    }
    const top = room.bounds.min[1];
    const glassMaterial = this.palette.finish('floor-glass');
    // Looked down through, clear glass shows what is under it: the room's reflection only faint.
    glassMaterial.envMapIntensity = 0.3;
    // Nor a ceiling light as a point: High's bloom made a spark of it, over the hands before the glass.
    glassMaterial.roughness = 0.3;
    const pane = new THREE.Mesh(glassPane(hole, top), glassMaterial);
    pane.userData.roomId = room.id; // no part: it neither casts nor receives a shadow
    const grid = new THREE.Mesh(glassGrid(hole, top), this.palette.finish('frame-dark'));
    grid.userData.part = 'skirting';
    grid.userData.roomId = room.id;
    group.add(pane, grid);
  }

  /** Loads the city under scene `sceneId`'s glass floor (its chunk and models), once. */
  private loadCity(sceneId: string, room: RoomDefinition, detail: CityModule.CityDetail): void {
    if (this.city?.sceneId === sceneId && this.city.detail === detail) return;
    this.dropCity();
    const city: {
      view: CityModule.CityView | null;
      sceneId: string;
      detail: CityModule.CityDetail;
    } = {
      view: null,
      sceneId,
      detail,
    };
    this.city = city;
    const renderer = this.renderer;
    const device = this.device;
    void import('./city/CityView')
      .then(async ({ CityView, CITY_DEPTH }) => {
        const view = await CityView.load(import.meta.env.BASE_URL, detail);
        try {
          // Left, or another preset or device.
          if (this.city !== city || !device || this.device !== device) return;
          const [x0, x1, z0, z1] = glassRect(room);
          view.place((x0 + x1) / 2, room.bounds.min[1] - CITY_DEPTH, (z0 + z1) / 2);
          view.update(this.camera, this.game.state.world.clockS, 0);
          // Its programs, for where it is drawn (under High the composer's target, not the canvas):
          // no stall at the first look down. A few at a time: all eight at once held a frame on the
          // walk to the hub's door for up to 0.3 s (RTX 5060, empty shader cache, 2026-12-29).
          if (renderer) await this.compileOnly(renderer, meshesIn([view.scene]), 1, view.scene);
          // Its textures one a frame, so the first look down does not stall on them: all at once
          // they took one frame of 180–260 ms on an RTX 5070 (High; 2026-11-14).
          for (const texture of view.textures) {
            if (this.city !== city || this.device !== device) break;
            device.initTexture(texture);
            await new Promise((next) => requestAnimationFrame(next));
          }
          if (this.city === city) city.view = view;
        } finally {
          if (city.view !== view) view.dispose(); // left meanwhile, or a step of it failed
        }
      })
      .catch((error: unknown) => {
        this.game.log.warn('The city under the glass could not be loaded', error);
        // Not kept as loaded-without-a-view (it was then never asked for again): the next frame in
        // its room asks again, after a pause.
        if (this.city === city) {
          this.city = null;
          this.cityRetry = CITY_RETRY_S;
        }
      });
  }

  /** Frees the city (its models, textures and programs' uses): loaded again on the next visit. */
  private dropCity(): void {
    this.city?.view?.dispose();
    this.city = null;
    this.cityAway = 0;
    this.post?.setUnder(null, null);
  }

  /** Frees scene `sceneId`'s room shells, or every scene's without it. */
  private clearRooms(sceneId?: string): void {
    this.shadeSoon();
    if (sceneId === undefined) setRoomShade(null); // another scene's, or none at all
    for (const [id, { group, materials }] of [...this.sceneRooms]) {
      if (sceneId !== undefined && id !== sceneId) continue;
      if (this.city?.sceneId === id) this.dropCity();
      for (const [room, scene] of [...this.glassRooms])
        if (scene === id) this.glassRooms.delete(room);
      for (const child of group.children) {
        if (child instanceof THREE.Mesh) (child.geometry as THREE.BufferGeometry).dispose();
      }
      this.darkroomGlow.drop(group);
      for (const ambient of this.ambients) ambient.drop(group);
      group.removeFromParent();
      for (const material of materials) material.dispose();
      for (const [room, ceiling] of [...this.ceilings]) {
        if (materials.includes(ceiling)) this.ceilings.delete(room);
      }
      this.sceneRooms.delete(id);
      this.sunRoom = undefined;
    }
  }

  /** The rooms asleep and waking (the debug panel's line). */
  /**
   * The Explain view's camera (after the body, which poses from the player's eye): framed on the
   * open view's apparatus, gliding there and back; the player's hands and body hidden meanwhile.
   */
  private frameExplain(dt: number): void {
    const station = this.game.state.session.explain?.stationId ?? null;
    // Or the board the teacher works an example on (Phase Y-3): framed the same way.
    const board = station === null ? this.game.npcs.boardFramed : null;
    const open = station ?? board;
    if (open !== this.explainFramed) {
      // The station's desk display stands between the player and the apparatus: hidden meanwhile.
      const shown = this.explainFramed && this.views.get(`${this.explainFramed}-display`);
      if (shown) this.showView(shown, true);
      const hidden = open && this.views.get(`${open}-display`);
      if (hidden) this.showView(hidden, false);
      this.explainFramed = open;
      const view =
        open === null
          ? undefined
          : board !== null
            ? { group: this.boardWriting.holder }
            : this.views.get(open);
      const entity = open === null ? undefined : this.game.world.entity(open);
      let yaw = 0;
      if (entity) {
        this.explainQuat.fromArray(entity.pose.rotation);
        yaw = this.explainTurn.setFromQuaternion(this.explainQuat, 'YXZ').y;
      }
      const room = entity
        ? this.game.world.roomAt(entity.pose.position[0], entity.pose.position[2])
        : undefined;
      const explain = this.game.explain.explain;
      this.explainFraming.frame(
        view?.group ?? null,
        yaw,
        this.camera,
        board !== null ? [] : (explain?.parts ?? []),
        room?.bounds,
        board !== null ? BOARD_VIEW : explain?.view,
        board !== null ? 0 : undefined,
      );
    }
    this.explainFraming.apply(this.camera, dt);
    if (this.explainFraming.blend > 0) {
      this.hands.group.visible = false;
      this.body.group.visible = false;
    }
  }

  /** Where the open Explain view's part `partId` is in the world (the teacher points at it). */
  private explainPart(partId: string, out: THREE.Vector3): boolean {
    const parts = this.game.explain.explain?.parts ?? [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part?.id === partId) return this.explainFraming.pointAt(part.anchor, out);
    }
    return false;
  }

  /** The open Explain view's labels on the screen (`width` × `height` CSS px), in its parts' order. */
  explainAnchors(width: number, height: number): readonly ExplainAnchor[] {
    const parts = this.game.explain.explain?.parts ?? [];
    return this.explainFraming.place(parts, this.camera, width, height);
  }

  /** Shadow maps drawn since the renderer began (the debug panel). */
  get shadowMapsDrawn(): number {
    return this.shadowCache?.mapsDrawn ?? 0;
  }

  /** What made the last shadow map draw: its name and its parents' (the debug panel). */
  get shadowCause(): string {
    const names: string[] = [];
    for (let o = this.shadowCache?.lastCause ?? null; o && names.length < 4; o = o.parent)
      names.push(o.name || o.type);
    return names.join(' < ') || '—';
  }

  get sleepingRooms(): { asleep: string[]; waking: string[] } {
    return this.sleep.rooms;
  }

  /** Awake rooms hidden behind a shut door (door-gated visibility), for the debug panel. */
  get hiddenRooms(): string[] {
    return this.sleep.hiddenRooms;
  }

  /** Every room of the resident scenes, the current one's first. */
  private residentRooms(): RoomDefinition[] {
    const { world, scenes } = this.game;
    const rooms = [...world.activeRooms];
    for (const id of scenes.residentIds) {
      if (id !== scenes.currentSceneId) rooms.push(...world.roomsOf(id));
    }
    return rooms;
  }

  /** The room a view stands in now (an object moved keeps none of its placement's). */
  private roomOfView({ entity }: EntityView): string {
    const [x, , z] = entity.pose.position;
    return this.game.world.roomAt(x, z)?.id ?? entity.roomId;
  }

  /** What is drawn of a room: its shells and dressing, its decor, its entities but the held one. */
  private objectsOf(roomId: string): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const { group } of this.sceneRooms.values()) {
      for (const child of group.children) if (child.userData.roomId === roomId) out.push(child);
    }
    for (const sceneId of this.game.scenes.residentIds) {
      for (const mesh of this.decor.meshesOf(sceneId)) {
        // Decor in a shared wall follows both its rooms (showWalls), not this one's sleep.
        if (this.decor.roomOf(mesh) === roomId && !this.decor.sharedOf(mesh)) out.push(mesh);
      }
    }
    const held = this.game.interaction.heldId;
    for (const view of this.views.values()) {
      // Sliding leaves sit in the shared wall between two rooms and belong to only one placement list:
      // they follow both rooms (showLeaf), so the shut door does not vanish seen from its far side.
      if (view.entity.id !== held && !view.entity.item.slider && this.roomOfView(view) === roomId) {
        out.push(view.group);
      }
    }
    out.push(...this.shelfSigns.objectsOf(roomId));
    return out;
  }

  /**
   * A room waking: its objects compiled and drawn into one pixel a few a frame (warmDraw), out of
   * the camera's layer until then, as a neighbour scene's are.
   */
  private async warmRoom(objects: THREE.Object3D[], wanted: () => boolean): Promise<void> {
    const renderer = this.renderer;
    for (const object of objects) object.layers.set(PENDING_LAYER);
    if (!renderer) return;
    this.hurried = false;
    await this.compileOnly(renderer, objects);
    // One label a frame: the warm-up's batches painted three or four in one (60 ms, #481).
    const slices = new Slicer(WAKE_SLICE_MS, nextFrame, { share: 0.2 });
    // A door opened meanwhile: shown now, a slow frame rather than an empty room.
    if (!wanted() || !(await this.paintLabels(objects, slices, wanted))) return;
    await this.warmDraw(this.firstDraws(renderer, objects), null, WAKE_BYTES, wanted);
  }

  /**
   * The labels among `objects` painted ahead of their upload; false if a door opened on their room,
   * or it is no longer `wanted`.
   */
  private async paintLabels(
    objects: readonly THREE.Object3D[],
    slices: Slicer,
    wanted: () => boolean = () => true,
  ): Promise<boolean> {
    for (const object of objects) {
      const { map } = (object as THREE.Mesh).material as Partial<THREE.MeshStandardMaterial>;
      if (!(map instanceof PaintedTexture)) continue;
      await slices.tick();
      if (this.hurried || !wanted()) return false;
      map.prepare();
    }
    return !this.hurried && wanted();
  }

  private addEntity(entity: WorldEntity): void {
    if (this.views.has(entity.id)) return;
    this.mirrors.add(entity); // a mirror's reflection, beside its view or decor
    this.readers.add(entity, this.game.world); // a door's card reader, on the wall beside it
    this.comingSoonSigns.add(entity, this.game.content.topics, (roomId, mesh) => {
      this.sleep.adopt(roomId, mesh);
      this.holdForAttach(roomId, [mesh]);
    });
    // Station parts-shelf signs and tier chips are drawn by ShelfSigns (N11, 2026-12-14): return
    // early so no plain box EntityView or generic sticker label plane is created behind them.
    if (
      this.shelfSigns.add(entity, this.game.language, (roomId, root, texture) => {
        if (texture) this.finishes.texture(texture);
        this.sleep.adopt(roomId, root);
        this.holdForAttach(roomId, [root]);
      })
    ) {
      return;
    }
    // Decor has no view: its scene's batches draw it (built and freed with the scene).
    const decorScene = DecorBatches.accepts(entity.item) ? this.sceneOf(entity.roomId) : undefined;
    if (decorScene !== undefined) {
      const { position, rotation } = entity.pose;
      const footprint = footprintOf(position, rotation, entity.item.visual.size);
      this.decor.add(
        decorScene,
        entity,
        sharedWall(footprint, this.game.world.roomsOf(decorScene)),
      );
      return;
    }
    const { visual } = entity.item;
    // Glass (finishes filter it), a light (dark with its room) and a reveal change their own.
    const shared =
      visual.material === 'glass' || visual.material === 'light' || visual.reveal
        ? null
        : this.paints.take(paintKey(visual), () => paintOf(visual));
    const material = shared ?? paintOf(visual);
    const baseEmissive = new THREE.Color(visual.material === 'light' ? visual.color : '#000000');
    // A launcher is drawn as its apparatus; its pedestal is the entity's mesh (focus shows on it
    // and on every painted part, which share its material). The collider stays the item's box.
    const launcher = entity.item.launcher
      ? buildLauncher(entity.item, entity.item.launcher, material)
      : null;
    const pendulum = entity.item.pendulum
      ? buildPendulumFrame(entity.item, entity.item.pendulum, material)
      : null;
    const spring = entity.item.springStand
      ? buildSpringFrame(entity.item, entity.item.springStand, material)
      : null;
    const tower = entity.item.dropTower
      ? buildTowerFrame(entity.item, entity.item.dropTower, material)
      : null;
    const bench = entity.item.bench ? this.benchFrame(entity.item, material) : null;
    // Their fixed parts drawn as few times as they have materials (mergeStill.ts).
    const merged = [launcher, pendulum, spring, tower, bench].flatMap((frame) =>
      frame ? mergeStill(frame.parts) : [],
    );
    // A prop's body is the entity's mesh (focus and glow show on it); its other parts are the
    // mesh's children, so a physics pose moves them too; a leaf's parts turn about its hinge.
    const parts = visual.prop
      ? (this.remainsOf(entity) ?? this.props.get(visual.prop, visual.size))
      : null;
    const mesh = new THREE.Mesh(
      launcher?.body ??
        pendulum?.body ??
        spring?.body ??
        tower?.body ??
        bench?.body ??
        parts?.find((part) => part.finish === 'body' && !part.hinge)?.geometry ??
        this.geometryFor(entity.item),
      material,
    );
    mesh.castShadow = visual.material !== 'light' && visual.material !== 'glass' && !visual.joined;
    mesh.receiveShadow = true;
    // A joined body (a ring bench under the O-desk) shows only while focused or outlined: a hair
    // larger than its box, so it lies over the desk drawn flush with that box, never in its depth.
    if (visual.joined) {
      const [w, h, d] = visual.size;
      mesh.scale.set(1 + JOINED_PROUD / w, 1 + JOINED_PROUD / h, 1 + JOINED_PROUD / d);
    }
    const leaves = parts ? attachParts(mesh, parts, entity.item, this.palette) : [];
    const group = new THREE.Group();
    group.name = entity.id; // (named for three's tools and frame breakdowns)
    group.position.fromArray(entity.pose.position);
    group.quaternion.fromArray(entity.pose.rotation);
    group.add(mesh);
    // A control's trim shares the cached geometry and material: nothing of its own to free. The
    // same on every desk, button and display and never lit on its own, it is drawn with the others
    // of its room (decorBatches.ts addPart: ~110 draws fewer in the Physics Lab); a moving one, or
    // one of no world scene, with its view.
    const trim = visual.model ? this.controlFor(visual.model, visual.size).trim : null;
    const trimScene = trim ? this.sceneOf(entity.roomId) : undefined;
    if (trim && trimScene !== undefined && entity.item.physical.body !== 'dynamic') {
      this.decor.addPart(trimScene, entity, `trim:${trim.uuid}`, {
        geometry: trim,
        material: this.trim,
        casts: false,
      });
    } else if (trim) {
      const part = new THREE.Mesh(trim, this.trim);
      part.receiveShadow = true;
      group.add(part);
    }
    // A body of a shared shape and look, the same on many (a knob, a button, a desk, a bench, a
    // monitor: ~400 draws in the Physics Lab), is drawn with the others of its room too; its own
    // mesh draws it only while it looks otherwise (focused, lit, charred) or is outlined, the
    // copy in the batch then at no size (placeBody). The batch takes the shape as made: High's
    // detail is laid on the batch as on the mesh.
    const bodyScene = this.sceneOf(entity.roomId);
    const bodyKey =
      shared && bodyScene !== undefined && this.batchable(entity, mesh)
        ? `body:${mesh.geometry.uuid}:${shared.uuid}:${mesh.castShadow}`
        : null;
    if (bodyKey && bodyScene !== undefined && shared) {
      this.decor.addPart(bodyScene, entity, bodyKey, {
        geometry: mesh.geometry,
        material: shared,
        casts: mesh.castShadow,
      });
    }
    const running = this.game.entityStates.get(entity.id, 'running') === true;
    this.water.add(entity.id, entity.item, group, running);
    const label = this.labelFor(entity.item);
    if (label) group.add(label);
    if (launcher) group.add(launcher.parts, launcher.pivot);
    if (launcher?.knob) group.add(launcher.knob);
    if (pendulum) group.add(pendulum.parts);
    if (spring) group.add(spring.parts);
    if (tower) group.add(tower.parts);
    if (bench) group.add(bench.parts);
    if (visual.screen) this.experiment.addScreen(entity, group);
    const { dropTower, springStand } = entity.item;
    if (entity.item.pendulum || dropTower || springStand || entity.item.bench) {
      this.experiment.addRig(entity, group);
    }
    this.containers.mount(entity, group, mesh); // after the rig: a bench readout is found by name
    this.reveals.add(entity, group, material);
    this.finishes.adopt(group);
    this.adoptHigh(group);
    // What never moves keeps its matrices until something changes them (stillMatrices.ts: a move
    // by any path is still drawn the same frame). Not what moves as a rule: a door, a hinged leaf,
    // an apparatus or a screen. A body physics moves is kept so too (N11 Tier 2, 2026-12-13): it
    // stands asleep nearly always (all 52 of the Physics wing's in a still view, 331 objects
    // whose matrices three composed and multiplied every frame), and a move is drawn as ever.
    const item = entity.item;
    const moves =
      item.door !== undefined ||
      item.slider !== undefined ||
      item.hinged !== undefined ||
      item.launcher !== undefined ||
      item.pendulum !== undefined ||
      item.springStand !== undefined ||
      item.dropTower !== undefined ||
      item.bench !== undefined ||
      visual.screen !== undefined;
    if (!moves) makeStillTree(group);
    this.scene.add(group);
    const view: EntityView = {
      group,
      leaves,
      mesh,
      entity,
      barrel: launcher?.pivot ?? null,
      launcher,
      pendulum,
      spring,
      tower,
      bench,
      merged,
      bodyKey,
      baseEmissive,
      shared,
      // A loose vessel: a physical lab's container, or (shortcut: no better sign of one) a glass
      // item with no prop. Bench glass is merged per rig and not grounded (audit §12).
      grounded:
        entity.item.physical.body === 'dynamic' &&
        (entity.item.container !== undefined || (visual.material === 'glass' && !visual.prop)),
      rested: {
        at: new THREE.Vector3(Infinity),
        turn: new THREE.Quaternion(),
        looked: false,
        shown: false,
      },
    };
    this.views.set(entity.id, view);
    if (!entity.item.slider) this.sleep.adopt(this.roomOfView(view), group); // spawned in a room asleep/hidden
    // A neighbour coming in a few placements a frame: kept out of every draw until its shaders
    // are compiled (precompile), or the frames between would compile them, stalling each.
    if (this.attaching.has(entity.roomId)) {
      group.traverse((object) => {
        if (object.layers.isEnabled(0)) object.layers.set(PENDING_LAYER);
      });
    }
    if (this.darkRooms.size > 0 || this.show.roomId !== null) this.darknessDirty = true;
    if (footprint(entity)) this.shadeSoon();
    if (entity.item.physical.body === 'dynamic') this.dynamicViews.add(view);
    if (entity.item.door || entity.item.slider) this.leafViews.add(view);
    this.showLeaf(view);
    if (leaves.length > 0 && entity.item.hinged) this.hingedViews.add(view);
    this.turnLeaves(view);
    this.refresh(entity.id);
  }

  /**
   * Outlines follow what the held object can act on and the guided task step's objects; the floor
   * path follows the task's way. New lists only when one changed.
   */
  private outline(dt: number): void {
    const { heldTargets, taskGuide, state } = this.game;
    if (heldTargets.version !== this.outlinedHeld || taskGuide.version !== this.outlinedGuide) {
      this.outlinedHeld = heldTargets.version;
      this.outlinedGuide = taskGuide.version;
      const ids = this.outlineIds;
      const before = [...ids];
      ids.length = 0;
      ids.push(...heldTargets.ids);
      for (const id of taskGuide.objects) if (!ids.includes(id)) ids.push(id);
      // An outlined body is its own mesh's (the outline is drawn by it): out of its batch first.
      for (const id of [...before, ...ids]) {
        const view = this.views.get(id);
        if (view && before.includes(id) !== ids.includes(id)) this.placeBody(view);
      }
      this.outlines.sync(ids, this.outlineMesh, taskGuide.objects);
      this.stockView.pruneOutlines(ids);
    }
    if (taskGuide.version !== this.guided) {
      this.guided = taskGuide.version;
      this.floorPath.set(taskGuide.path, state.player.position[1]);
      this.guideSlot.set(taskGuide.slot);
    }
    this.outlines.update(dt, this.camera.position);
    this.handleView.update(dt, this.camera.position, this.canvas.height || 720, this.camera.fov);
    this.floorPath.update(dt);
    this.guideSlot.update(dt, this.assemblyStage.blend > 0.5);
  }

  /**
   * The dynamic resolution while playing at Medium and up on a GPU (dynamicResolution.ts; the
   * developer preference `simlab.dev.dynamicResolution` = `off` turns it off): its budget the frame
   * rate held (the cap, 60 at most), and the buffer resized on the frame after it changed its step.
   */
  private followResolution(): void {
    const { session } = this.game.state;
    const cap = this.game.frameCap;
    this.resolution.budgetMs = 1000 / (cap > 0 && cap < 60 ? cap : 60);
    if (
      this.resolution.setSteps(resolutionStepsFor(this.game.graphicsQuality, this.game.gpuName))
    ) {
      this.resolutionChanged = true;
    }
    // Not on a software renderer (the e2e suite's: its pictures stay as drawn; it starts at Low).
    const eligible =
      !this.game.softwareRenderer &&
      QUALITY[this.game.graphicsQuality].roomLights &&
      this.resolutionAllowed;
    // Fed while playing (a pause, a panel over it, a warm-up keep the step it has); none where not
    // eligible.
    this.resolutionOn =
      eligible &&
      !session.paused &&
      session.phase === 'playing' &&
      !this.warming &&
      !this.building &&
      !this.coversWorld();
    if (!eligible && this.resolution.scale !== 1) {
      this.resolution.reset();
      this.resolutionChanged = true;
    }
    if (!this.resolutionChanged) return;
    this.resolutionChanged = false;
    this.resize();
    this.game.log.info(`Drawing buffer at ${Math.round(this.resolution.scale * 100)} % a side`);
  }

  /**
   * Whether decor may be drawn in static batches (decorMode): unless the developer preference
   * `simlab.dev.staticBatches` is `off`, where the browser has WEBGL_multi_draw (without it three
   * draws a batch's copies one by one).
   */
  private staticBatches = devPreference('simlab.dev.staticBatches') !== 'off';

  /** The developer preference against the dynamic resolution, read once. */
  private readonly resolutionAllowed = devPreference('simlab.dev.dynamicResolution') !== 'off';

  /**
   * Frames stayed under SLOW_FPS while playing (the median, or one in twenty: QualityWatch): one
   * preset lower (unless the player picked one, or capped the frame rate under it themselves); the
   * HUD says so.
   */
  private tooSlow(): void {
    this.qualityWatch.reset();
    const cap = this.game.frameCap;
    if (cap !== 0 && cap < SLOW_FPS) return;
    const lower = lowerQuality(this.game.graphicsQuality);
    if (lower) {
      this.game.preferGraphicsQuality(lower, this.qualityWatch.why, true);
    }
  }

  /** The mesh an entity is outlined by: its drawn glass (a vessel), else its own mesh or stock anchor. */
  private readonly outlineMesh = (entityId: string): THREE.Mesh | null => {
    const view = this.views.get(entityId);
    if (!view) return this.stockView.outlineMesh(entityId);
    const glass = view.group.getObjectByName('glass');
    if (glass instanceof THREE.Mesh) return glass;
    if (view.mesh.visible) return view.mesh;
    // A prop is drawn by its parts (its box is hidden): the largest one shown, its body.
    let best: THREE.Mesh | null = null;
    let size = 0;
    view.group.traverseVisible((object) => {
      if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh) return;
      const mesh = object as THREE.Mesh;
      const geometry: THREE.BufferGeometry = mesh.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const radius = geometry.boundingSphere?.radius ?? 0;
      if (radius > size) {
        best = mesh;
        size = radius;
      }
    });
    return best;
  };

  private removeEntity(entityId: string): void {
    const view = this.views.get(entityId);
    if (!view) return;
    this.scene.remove(view.group);
    this.finishes.release(view.group);
    this.contact.remove(entityId);
    if (footprint(view.entity)) this.shadeSoon();
    this.outlines.forget(entityId);
    this.containers.unmount(entityId);
    if (view.mesh.material !== view.shared) view.mesh.material.dispose(); // its own, or its copy
    if (view.shared) this.paints.release(paintKey(view.entity.item.visual));
    view.launcher?.dispose();
    view.pendulum?.dispose();
    view.spring?.dispose();
    view.tower?.dispose();
    view.bench?.dispose();
    for (const geometry of view.merged) geometry.dispose();
    this.water.remove(entityId);
    this.reveals.remove(entityId);
    this.experiment.removeScreen(entityId);
    this.experiment.removeRig(entityId);
    this.views.delete(entityId);
    this.dynamicViews.delete(view);
    this.leafViews.delete(view);
    this.downLeaves.delete(view);
    this.hingedViews.delete(view);
  }

  /** A bench's frame by its registered model; without one, null (its plain box), warned once. */
  private benchFrame(item: ItemDefinition, painted: THREE.MeshStandardMaterial): BenchFrame | null {
    const key = item.bench?.model ?? '';
    const model = benchModel(key);
    if (model) return model.frame(item, painted, this.game.texts);
    if (!this.unknownBenches.has(key)) {
      this.unknownBenches.add(key);
      this.game.log.warn(`No bench model "${key}" (item "${item.id}"): drawn as its box`);
    }
    return null;
  }

  /**
   * A loose thing's contact shadow under its lowest point, only where it truly stands:
   * put there once it has kept its place and something is right under it, gone as it is picked up,
   * moves or leaves the picture with its room. What hangs, is clamped, flies or floats on its track
   * has none. Called every frame: a look at its place, one ray when it settles.
   */
  private rest(view: EntityView, held: boolean): void {
    const { group, mesh, entity, rested } = view;
    const p = group.position;
    const still =
      !held &&
      group.visible &&
      (mesh.layers.mask & 1) !== 0 && // drawn: its room neither asleep nor behind a shut door
      p.distanceToSquared(rested.at) < 1e-7 &&
      Math.abs(rested.turn.dot(group.quaternion)) > 1 - 1e-6 &&
      this.game.physics.loose(entity.id);
    if (!still) {
      rested.at.copy(p);
      rested.turn.copy(group.quaternion);
      if (rested.shown) this.contact.remove(entity.id);
      rested.shown = false;
      rested.looked = false;
      return;
    }
    if (rested.looked) return;
    rested.looked = true;
    const { shape, size } = entity.item.visual;
    const [w, h, d] = size;
    const { x, y, z, w: s } = group.quaternion;
    const up = 1 - 2 * (x * x + z * z);
    // From its centre down to its foot: a ball's, a cylinder's, a box's axes' vertical parts.
    const reach =
      shape === 'sphere'
        ? w / 2
        : shape === 'cylinder'
          ? (Math.abs(up) * h + Math.sqrt(Math.max(0, 1 - up * up)) * w) / 2
          : (Math.abs(2 * (x * y + s * z)) * w +
              Math.abs(up) * h +
              Math.abs(2 * (y * z - s * x)) * d) /
            2;
    if (this.game.physics.groundBelow(entity.id) - reach > RESTS_M) return;
    rested.shown = true;
    const wide = (Math.max(w, d) / 2) * CONTACT_SPREAD;
    const round = view.grounded || shape === 'sphere' || up < 0.98; // glass, a ball, or lying down
    const [rx, rz] = round ? [wide, wide] : [w / 2 + REST_SPREAD_M, d / 2 + REST_SPREAD_M];
    this.contact.place(entity.id, p.x, p.y - reach, p.z, rx, rz, 2 * Math.atan2(y, s));
  }

  /**
   * Whether an entity's body can be drawn among its room's (addEntity): still (never moved,
   * turned or opened), a body of a shape it shares (no prop's parts on it, no apparatus frame of
   * its own), nothing that reads or changes its mesh (a vessel, a circuit part, a reveal).
   */
  private batchable(entity: WorldEntity, mesh: THREE.Mesh): boolean {
    const { item } = entity;
    return (
      item.physical.body !== 'dynamic' &&
      mesh.children.length === 0 &&
      !item.visual.prop &&
      !item.visual.reveal &&
      !item.container &&
      !item.circuit &&
      !item.hinged &&
      !item.door &&
      !item.slider &&
      !item.launcher &&
      !item.pendulum &&
      !item.springStand &&
      !item.dropTower &&
      !item.bench &&
      !item.visual.joined
    );
  }

  /**
   * A batched body drawn where it is to be: by its own mesh while it looks otherwise than its
   * shared look (focused, lit, charred: repaint) or is outlined (the outline is drawn by the mesh),
   * else by its room's batch. On those events only. A joined body (`visual.joined`: drawn by the
   * furniture over it) the same, with no batch: nothing at all while it looks as it is.
   */
  private placeBody(view: EntityView): void {
    const joined = view.entity.item.visual.joined;
    if (view.bodyKey === null && !joined) return;
    const own = view.mesh.material !== view.shared || this.outlineIds.includes(view.entity.id);
    view.mesh.visible = own;
    if (view.bodyKey !== null) this.decor.hidePart(view.entity.id, view.bodyKey, own);
  }

  /** A view shown or hidden, its part drawn among its room's with it (a control's trim). */
  private showView(view: EntityView, shown: boolean): void {
    if (view.group.visible === shown) return;
    view.group.visible = shown;
    this.decor.hide(view.entity.id, !shown);
  }

  /** Its leaves turned to the hinge system's fraction, eased as physics turns their bodies. */
  private turnLeaves(view: EntityView): void {
    const hinged = view.entity.item.hinged;
    if (!hinged) return;
    const f = this.game.hinges.fraction(view.entity.id);
    const angle = swingAngle(f, hinged.angleDeg * DEG);
    for (const leaf of view.leaves) leaf.pivot.rotation.y = leaf.opens * angle;
  }

  /**
   * Until the playing action's `place` moment, its target keeps the look it had before the
   * action (a coat taken from the wardrobe still hangs there while the hand reaches for it, one
   * put back appears on its hook once hung); then its own state's look again.
   */
  private placeActed(): void {
    const action = this.game.actions.current;
    const place = action?.sequence.place;
    const id = action && place !== undefined && action.t < place ? action.target.id : null;
    if (id !== this.placing) {
      const was = this.placing;
      this.placing = id;
      if (was !== null) this.refresh(was);
    }
    const view = id === null ? undefined : this.views.get(id);
    if (view && id !== null) this.showView(view, this.game.entityStates.get(id, 'taken') === true);
  }

  /**
   * Applies entity state (active → glow, open → its leaves swing (turnLeaves, every frame), running → water, taken → hidden while
   * the player wears it) and focus highlight to the mesh.
   */
  private refresh(entityId: string): void {
    const view = this.views.get(entityId);
    if (!view) return;
    const states = this.game.entityStates;
    // Hidden while worn (taken), or while its apparatus draws it (Phase N: a hung bob, `drawn`).
    this.showView(
      view,
      states.get(entityId, 'taken') !== true && states.get(entityId, 'drawn') !== true,
    );
    this.water.refresh(entityId, states.get(entityId, 'running') === true);
    const angle = states.get(entityId, 'param.angle');
    if (view.barrel && typeof angle === 'number') view.barrel.rotation.z = angle * DEG;
    // A by-hand launcher's speed knob (Phase N3): `knob` m along its slot, as the station says.
    const knob = view.launcher?.knob;
    const slot = view.entity.item.launcher?.controls?.knob;
    const along = states.get(entityId, 'knob');
    if (knob && slot && typeof along === 'number') {
      knob.position.set(
        slot.at[0] + slot.axis[0] * along,
        slot.at[1] + slot.axis[1] * along,
        slot.at[2] + slot.axis[2] * along,
      );
    }
    if (view.entity.item.interactions.includes(ROOM_LIGHTS)) {
      this.switched(view.entity.roomId, states.get(entityId, LIGHTS_OFF) === true);
    }
    const active = states.get(entityId, 'active') === true;
    const { color } = view.entity.item.visual;
    // Blackened by a fire, or a circuit part ruined by heat (Phase E-2); its own colour again once
    // cleaned or swapped. Only an entity that was ever so is touched.
    const charred =
      states.get(entityId, 'charred') === true || states.get(entityId, 'broken') === true;
    this.repaint(view, active || charred || entityId === this.focusedId);
    this.placeBody(view);
    const material = view.mesh.material;
    if (charred || material.userData.charred === true) {
      material.color.set(color);
      if (charred) material.color.multiplyScalar(0.2);
      material.userData.charred = charred;
    }
    if (active) {
      material.emissive.set(color);
      material.emissiveIntensity = 0.9;
    } else {
      // A light fixture glows only while its room's lights are on.
      const off = this.isDark(view.entity.roomId) && view.entity.item.visual.material === 'light';
      material.emissive.copy(off ? BLACK : view.baseEmissive);
      if (entityId === this.focusedId) material.emissive.add(FOCUS_EMISSIVE);
      material.emissiveIntensity = 1;
    }
  }

  /**
   * A shared view in a copy of its own while it differs from its look (`changed`: focused, active,
   * charred), in the shared material again after. Every part painted with the one (a rig's parts
   * share the body's) takes the other; the copy is made as the shared one was, so it draws with
   * the same program.
   */
  private repaint(view: EntityView, changed: boolean): void {
    const { shared } = view;
    const from = view.mesh.material;
    if (!shared || changed === (from !== shared)) return;
    const to = changed ? paintOf(view.entity.item.visual) : shared;
    // An instanced part draws `from`'s twin (finishes.ts): it takes `to`, then its twin as adopted.
    const isFrom = (m: THREE.Material | undefined) =>
      m === from || (!!m && this.finishes.sourceOf(m) === from);
    view.group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (isFrom(this.twinned.get(mesh)))
        this.twinned.delete(mesh); // its dark copy: redone
      else if (Array.isArray(mesh.material) || !isFrom(mesh.material)) return;
      mesh.material = to;
    });
    this.finishes.adopt(view.group);
    this.surfaces.adopt(view.group);
    const shown = view.entity.roomId === this.show.roomId; // the show's copies follow it
    if (
      this.isDark(view.entity.roomId) ||
      shown ||
      this.darkened.has(from) ||
      this.darkened.has(to)
    )
      this.darknessDirty = true;
    if (changed) return;
    this.darkened.delete(from);
    from.dispose();
  }

  /**
   * A sign's text on a plane over the front (+z) face, drawn once per item, in the language
   * of that moment (it is only chosen in the main menu, before any world scene).
   */
  private labelFor(item: ItemDefinition): THREE.Mesh | null {
    const label = item.visual.label;
    if (!label || isShelfSignItem(item.id)) return null;
    const shared = this.labelPlane(item, label);
    const mesh = new THREE.Mesh(shared.geometry, shared.material);
    mesh.position.z = item.visual.size[2] / 2 + 0.002;
    mesh.receiveShadow = !item.visual.reveal;
    mesh.userData.sharedMaterial = true; // a reveal clones it to fade it on its own
    return mesh;
  }

  /**
   * The label's plane, drawn once per item and language (~27 ms of a door's first
   * attach before), shared by every view of it — or ahead of it (prewarmNeighbours).
   */
  private labelPlane(
    item: ItemDefinition,
    label: NonNullable<ItemDefinition['visual']['label']>,
  ): { geometry: THREE.PlaneGeometry; material: THREE.MeshStandardMaterial } {
    const key = `${item.id}|${this.game.language}`;
    let shared = this.labels.get(key);
    if (!shared) {
      const [w, h] = item.visual.size;
      shared = this.drawLabel(
        this.game.texts.of(label, 'text'),
        item.visual.reveal ? GLASS_LABEL : label,
        w,
        h,
      );
      this.labels.set(key, shared);
      // Its anisotropy set before its first upload. Uploaded when its scene is first drawn (a
      // door's attach warm-up, out of sight: warmDraw), never here: an idle upload made GL
      // textures for scenes not attached, seconds after a door, so a scene never settled.
      const { map } = shared.material;
      if (map) this.finishes.texture(map);
    }
    return shared;
  }

  /**
   * The scenes a door joins to `sceneId`: their props' geometry and their labels built in idle
   * time, a little at a time, before a door attaches them (else built in that attach's frame:
   * ~30 ms of a lab's first open). Bounded by those scenes (2–4); nothing else is preloaded.
   */
  private prewarmNeighbours(sceneId: string, now = false): void {
    const { content } = this.game;
    const done = new Set<string>();
    for (const scene of this.neighbours(sceneId)) {
      // Its rooms' dressings where a door would attach them (2026-12-13, N11 loading: else built
      // in the door's frames, ~25–50 ms a room of the Physics Lab on the RTX 5070 laptop).
      const offset = this.game.scenes.frameOffsetOf(scene.id);
      if (offset) {
        for (const roomId of scene.rooms) {
          const room = content.rooms.tryGet(roomId);
          if (room) this.idle.push(() => void this.dressOf(translateRoom(room, offset)));
        }
      }
      for (const roomId of scene.rooms) {
        for (const p of content.rooms.get(roomId).placements) {
          const item = content.items.tryGet(p.item);
          if (!item || done.has(item.id)) continue;
          done.add(item.id);
          const { prop, label } = item.visual;
          if (prop) this.idle.push(() => this.props.get(prop, item.visual.size));
          if (label && !isShelfSignItem(item.id))
            this.idle.push(() => this.labelPlane(item, label));
        }
      }
    }
    if (now) {
      while (this.idle.length > 0) this.idle.shift()?.();
      return;
    }
    this.runIdle();
  }

  /** The world scenes a door joins to `sceneId`, each once. */
  private neighbours(sceneId: string): Extract<SceneDefinition, { kind: 'world' }>[] {
    const out: Extract<SceneDefinition, { kind: 'world' }>[] = [];
    for (const { a, b } of this.game.scenes.doorPairs) {
      const other = a.sceneId === sceneId ? b.sceneId : b.sceneId === sceneId ? a.sceneId : null;
      const scene = other ? this.game.content.scenes.tryGet(other) : undefined;
      if (scene?.kind === 'world' && !out.includes(scene)) out.push(scene);
    }
    return out;
  }

  /**
   * An attaching scene's rooms' dressings built a room a frame while its entities spawn, not in
   * SceneAttached's frame. In idle time (before 2026-12-13) they could wait behind the neighbours'
   * props and labels and be built in that frame anyway: ~37 ms of a door's 195 ms task (RTX 5070
   * laptop, profiled; N11 loading). Then their walls as the floors show them, a room a frame too
   * (~4 ms each; not where they show none).
   */
  private async dressAhead(rooms: readonly RoomDefinition[]): Promise<void> {
    for (const room of rooms) {
      await nextFrame();
      if (!this.attaching.has(room.id)) return; // attached already, or given up
      this.dressOf(room);
    }
    for (const room of this.floorsShine ? rooms.filter(shinyFloor) : []) {
      await nextFrame();
      if (!this.attaching.has(room.id)) return;
      this.wallsOf(room);
    }
  }

  /** `room`'s walls as its floor shows them, read off its dressing the first time. */
  private wallsOf(room: RoomDefinition): Uint8Array {
    const dress = this.dressOf(room);
    let walls = this.wallMaps.get(dress);
    if (!walls) {
      walls = wallMap(room, dress, (finish) => this.palette.finish(finish).color);
      this.wallMaps.set(dress, walls);
    }
    return walls;
  }

  /** `room`'s dressing where it is in the session frame, built the first time (dresses). */
  private dressOf(room: RoomDefinition): DressPart[] {
    const key = `${room.id}@${room.bounds.min.join(',')}`;
    let dress = this.dresses.get(key);
    if (!dress) {
      dress = dressRoom(room, (id) => this.game.content.items.tryGet(id)?.visual.size);
      this.dresses.set(key, dress);
    }
    return dress;
  }

  /**
   * The queued work, a task when the browser is idle (a few ms each: at 300 Hz the spare time of
   * a frame is shorter than one, so one a callback, never more than the spare time allows).
   */
  private runIdle(): void {
    if (this.idleHandle !== null || this.idle.length === 0) return;
    const run = (deadline?: IdleDeadline) => {
      this.idleHandle = null;
      do this.idle.shift()?.();
      while (this.idle.length > 0 && (deadline?.timeRemaining() ?? 0) > IDLE_MIN_MS);
      this.runIdle();
    };
    this.idleHandle =
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS })
        : window.setTimeout(run, IDLE_TIMEOUT_MS);
  }

  private drawLabel(
    text: string,
    label: { background: string; color: string; frame?: string; lit?: boolean },
    w: number,
    h: number,
  ): { geometry: THREE.PlaneGeometry; material: THREE.MeshStandardMaterial } {
    const width = Math.min(LABEL_MAX_PX, Math.round(w * LABEL_PX_PER_M));
    const height = Math.max(16, Math.round((width * h) / w));
    const texture = new PaintedTexture(width, height, (canvas) => {
      this.paintLabel(canvas, text, label);
    });
    return {
      geometry: new THREE.PlaneGeometry(w * 0.98, h * 0.96),
      material: new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.7,
        // Glass: the text lit by itself, the tint see-through.
        ...(label.frame && { transparent: true, emissive: '#ffffff', emissiveMap: texture }),
        // A lit sign: its face glows as drawn, a little under full so its colours stay.
        ...(label.lit && {
          emissive: '#ffffff',
          emissiveMap: texture,
          emissiveIntensity: LIT_SIGN,
        }),
      }),
    };
  }

  /** A label's text drawn on its canvas (drawLabel). */
  private paintLabel(
    canvas: HTMLCanvasElement,
    text: string,
    label: { background: string; color: string; frame?: string; lit?: boolean },
  ): void {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = label.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (label.frame) {
        // A glass panel's lit edge, and a brighter line along its top.
        const line = Math.max(2, Math.round(canvas.width / 220));
        ctx.strokeStyle = label.frame;
        ctx.lineWidth = line;
        ctx.strokeRect(line / 2, line / 2, canvas.width - line, canvas.height - line);
        ctx.fillStyle = label.frame;
        ctx.fillRect(0, 0, canvas.width, line * 2);
      }
      // Formulas as a teacher writes them (subscripts, exponents, fractions; 0,5 in Vietnamese).
      const vi = this.game.language === 'vi';
      const lines = text.split('\n').map((l) => layoutFormula(vi ? decimalComma(l) : l));
      const bold = (px: number) => `700 ${px.toFixed(1)}px system-ui, sans-serif`;
      const widthOf = (items: (typeof lines)[number], px: number) =>
        drawFormula(ctx, items, bold, px, 0, 0, Infinity, false, LABEL_WIDTHS);
      // The largest font that fits both the longest line and all lines.
      let size = canvas.height / (lines.length * 1.3);
      const widest = Math.max(...lines.map((l) => widthOf(l, size)));
      if (widest > canvas.width * 0.9) size *= (canvas.width * 0.9) / widest;
      ctx.fillStyle = label.color;
      ctx.strokeStyle = label.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      lines.forEach((line, i) => {
        const y = canvas.height / 2 + (i - (lines.length - 1) / 2) * size * 1.25;
        const width = widthOf(line, size);
        drawFormula(
          ctx,
          line,
          bold,
          size,
          (canvas.width - width) / 2,
          y,
          Infinity,
          true,
          LABEL_WIDTHS,
        );
      });
    }
  }

  /** The world scene listing room `roomId` (content puts a room in one at most). */
  private sceneOf(roomId: string): string | undefined {
    return this.game.content.scenes
      .all()
      .find((scene) => scene.kind === 'world' && scene.rooms.includes(roomId))?.id;
  }

  /**
   * What is left of a burst electrolytic capacitor (owner's request 2026-12-11), drawn for one taken
   * off its board in that state: built once per prop and size, freed with the renderer; null for
   * anything else.
   */
  private remainsOf(entity: WorldEntity): readonly PropPart[] | null {
    const { prop, size } = entity.item.visual;
    if (!prop || this.game.entityStates.get(entity.id, RUPTURED_KEY) !== true) return null;
    const key = prop + ':' + size.join();
    let parts = this.remains.get(key);
    if (!parts) {
      const built = capacitorRemainsParts(prop, size);
      if (!built) return null;
      this.remains.set(key, (parts = built));
    }
    return parts;
  }

  /** A decor item's parts: its prop's, or (no prop, or none built yet) its primitive as the body. */
  private partsOf(item: ItemDefinition): readonly PropPart[] {
    const { prop, size } = item.visual;
    return (
      (prop && this.props.get(prop, size)) || [
        { finish: 'body', geometry: this.geometryFor(item), casts: true },
      ]
    );
  }

  private geometryFor(item: ItemDefinition): THREE.BufferGeometry {
    const { shape, size, model } = item.visual;
    if (model) return this.controlFor(model, size).body;
    const key = `${shape}:${size.join(',')}`;
    let geometry = this.geometries.get(key);
    if (!geometry) {
      const [w, h, d] = size;
      geometry =
        shape === 'sphere'
          ? new THREE.SphereGeometry(w / 2, 24, 16)
          : shape === 'cylinder'
            ? new THREE.CylinderGeometry(w / 2, w / 2, h, 24)
            : new THREE.BoxGeometry(w, h, d);
      this.geometries.set(key, geometry);
    }
    return geometry;
  }

  private controlFor(model: ControlModel, size: readonly number[]): ControlShapes {
    const key = `${model}:${size.join(',')}`;
    let shapes = this.controls.get(key);
    if (!shapes) {
      shapes = controlShapes(model, size);
      this.controls.set(key, shapes);
    }
    return shapes;
  }
}

/**
 * The preset's pixel-ratio cap on `gpuName` (N11, 2026-12-14): Medium caps at 1 device pixel per
 * CSS pixel on graphics built into the processor (as Low does; qualityWatch.ts `INTEGRATED_GPU`),
 * matching `lightBudget()` in quality.ts so a maximized HiDPI laptop window does not leave an
 * integrated GPU fill-bound even at 70 % dynamic resolution. Software renderers and discrete GPUs
 * keep the preset's own cap.
 */
export function presetPixelRatioCap(
  quality: GraphicsQuality,
  gpuName: string,
  presetCap = QUALITY[quality].maxPixelRatio,
): number {
  if (quality === 'medium' && INTEGRATED_GPU.test(gpuName) && !SOFTWARE_RENDERER.test(gpuName)) {
    return Math.min(presetCap, 1);
  }
  return presetCap;
}

/**
 * How many 60 Hz frames the usual frame interval `frameDt` (s) lasts, 1…WARM_PACE_MAX: what the
 * warm-up's budgets are multiplied by.
 */
export function warmPace(frameDt: number): number {
  return Math.min(WARM_PACE_MAX, Math.max(1, frameDt * 60));
}

/**
 * The warm-up's next batch: halved after a frame well over the usual interval `frameDt`, doubled
 * after a quick one; past WARM_MAX_S of it, doubled whatever the frame time, so it ends in a few;
 * never more than `most` (WARM_BATCH, times warmPace).
 */
export function warmBatch(
  batch: number,
  dt: number,
  frameDt: number,
  elapsed: number,
  most = WARM_BATCH,
): number {
  if (elapsed > WARM_MAX_S || dt < frameDt * WARM_FAST) return Math.min(most, batch * 2);
  if (dt > frameDt * WARM_SLOW + WARM_SLACK_S) return Math.max(1, batch >> 1);
  return batch;
}

/**
 * A world entry's next warm-up batch (2026-12-13, N11 loading): as many objects as its last batch
 * of `drawn` objects would draw in `targetMs`, taking `ms`; at most four times as many, at least one.
 */
export function entryWarmBatch(drawn: number, ms: number, targetMs: number): number {
  const n = Math.max(1, drawn);
  return Math.max(1, Math.min(n * 4, Math.round((n * targetMs) / Math.max(ms, 0.5))));
}

/**
 * Where the warm-up's batch from `next` ends: at most `batch` objects, and no more new texture data
 * than `budget` (WARM_BYTES, times warmPace; `bytes` of an object), but always one.
 */
export function warmEnd(
  objects: readonly THREE.Object3D[],
  next: number,
  batch: number,
  bytes: (object: THREE.Object3D) => number,
  budget = WARM_BYTES,
): number {
  const last = Math.min(next + batch, objects.length);
  let end = next;
  let total = 0;
  while (end < last) {
    const object = objects[end];
    const b = object ? bytes(object) : 0;
    if (end > next && total + b > budget) break;
    total += b;
    end++;
  }
  return end;
}

/** How far (m) a place on the plan is from a room (0: in it). */
function planDistance({ bounds: { min, max } }: RoomDefinition, x: number, z: number): number {
  return Math.hypot(Math.max(min[0] - x, 0, x - max[0]), Math.max(min[2] - z, 0, z - max[2]));
}

/** Bytes of `object`'s textures not on the GPU yet: its first draw uploads them. */
/** What is drawn under `roots` (each object with a material, the roots too). */
function meshesIn(roots: readonly THREE.Object3D[]): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  for (const root of roots) {
    root.traverse((object) => {
      if ((object as Partial<THREE.Mesh>).material) out.push(object);
    });
  }
  return out;
}

/** Adds copies of `object` in the materials it switches to later (swaps), to compile. */
function swapCopies(object: THREE.Object3D, out: THREE.Object3D[]): void {
  for (const material of swapsOf(object)) {
    const copy = (object as THREE.Mesh).clone(false); // an instanced part stays instanced
    copy.material = material;
    out.push(copy);
  }
}

/**
 * A root whose traverse walks `objects` alone (not their children), for renderer.compile.
 * shortcut: three r186's compile() calls only traverse and traverseVisible on it; recheck on a
 * three.js upgrade.
 */
/**
 * A developer's stills of the lights-on show under Playwright (which sets navigator.webdriver, so
 * no show plays): localStorage 'simlab.dev.lightShow' = 'force' lets doors start it as for a player.
 */
function showForced(): boolean {
  try {
    return localStorage.getItem('simlab.dev.lightShow') === 'force';
  } catch {
    return false; // no storage (a test, a locked-down browser)
  }
}

/**
 * Label text widths, measured once per text (formulaCanvas.ts): their font, system-ui, is always
 * there. Kept for the session, as the labels are.
 */
const LABEL_WIDTHS = new TextWidths();

/**
 * What picks a shadow caster's depth program in three's shadow pass (WebGLShadowMap r186
 * getDepthMaterial): instanced or batched (with colours or not), skinned, cut out (a map or alpha map with an
 * alpha test, alpha to coverage, its own clipping planes), and the side drawn. Instanced or not
 * alone (before 2026-12-13) left a cut-out or coloured caster's depth program to be linked in the
 * first frame after a world entry was shown: 0.19–1.22 s on the Radeon 610M at Medium (N11
 * loading). recheck on a three.js upgrade.
 */
export function shadowKind(object: THREE.Object3D): string {
  const mesh = object as THREE.Mesh & { isSkinnedMesh?: boolean; instanceColor?: unknown };
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const m = material as (THREE.Material & { map?: unknown; alphaMap?: unknown }) | undefined;
  const cut =
    !!m &&
    ((!!m.map && m.alphaTest > 0) ||
      (!!m.alphaMap && m.alphaTest > 0) ||
      m.alphaToCoverage ||
      (m.clipShadows && (m.clippingPlanes?.length ?? 0) > 0));
  const instanced = object instanceof THREE.InstancedMesh;
  const batched = object as Partial<THREE.BatchedMesh> & { _colorsTexture?: unknown };
  return [
    instanced
      ? mesh.instanceColor
        ? 'ic'
        : 'i'
      : object instanceof THREE.BatchedMesh
        ? batched._colorsTexture
          ? 'bc'
          : 'b'
        : 'm',
    mesh.isSkinnedMesh ? 's' : '',
    cut ? 'c' : '',
    m ? `${m.shadowSide ?? ''}/${m.side}` : '',
  ].join('|');
}

/**
 * Whether a program's link is done, asked without waiting for it (three's `isReady`: the
 * KHR_parallel_shader_compile completion status; true where the extension is missing, as three
 * then links at once). (N11 wing entry, 2026-12-14.)
 */
export function programReady(program: THREE.WebGLProgram): boolean {
  const ready = (program as { isReady?: () => boolean }).isReady;
  return ready ? ready.call(program) : true;
}

/** Whether every material of `object` has been given a program by `renderer` (compiled or drawn). */
function everCompiled(renderer: THREE.WebGLRenderer, object: THREE.Object3D): boolean {
  const material = (object as THREE.Mesh).material;
  const all = Array.isArray(material) ? material : [material];
  return all.every(
    (m) =>
      (renderer.properties.get(m) as { currentProgram?: unknown }).currentProgram !== undefined,
  );
}

/**
 * Resolves once the GPU has done what was asked of it so far (a fence, polled a frame at a time:
 * never a blocking wait), or after GPU_DRAIN_MAX_MS.
 */
async function gpuDrained(renderer: THREE.WebGLRenderer): Promise<void> {
  const gl = renderer.getContext();
  if (!(gl instanceof WebGL2RenderingContext)) return;
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) return;
  gl.flush();
  const until = performance.now() + GPU_DRAIN_MAX_MS;
  try {
    while (performance.now() < until) {
      if (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) return;
      await nextFrame();
    }
  } finally {
    gl.deleteSync(sync);
  }
}

/** Resolves at the next frame (a slice's pause). */
function nextFrame(): Promise<void> {
  if (typeof requestAnimationFrame !== 'function') {
    return new Promise((resolve) => setTimeout(resolve, 16)); // no page (tests)
  }
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function standInRoot(objects: readonly THREE.Object3D[]): THREE.Object3D {
  const root = new THREE.Object3D();
  root.traverse = (visit) => {
    for (const object of objects) visit(object);
  };
  root.traverseVisible = () => undefined;
  return root;
}

function newTextureBytes(renderer: THREE.WebGLRenderer, object: THREE.Object3D): number {
  let bytes = 0;
  for (const material of [(object as Partial<THREE.Mesh>).material ?? []].flat()) {
    for (const value of Object.values(material)) {
      if (!(value instanceof THREE.Texture)) continue;
      // three's own record: the version it last uploaded.
      if ((renderer.properties.get(value) as { __version?: number }).__version === value.version)
        continue;
      const image = value.image as { width?: number; height?: number } | null;
      bytes += (image?.width ?? 0) * (image?.height ?? 0) * 4;
    }
  }
  return bytes;
}

/** An entity's paint: its colour in its look. */
function paintOf(visual: ItemDefinition['visual']): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: visual.color,
    ...LOOKS[visual.material],
  });
  material.userData.look = visual.material; // its High surface (surfaces.ts)
  return material;
}

/** Which entities share a paint. */
const paintKey = (visual: ItemDefinition['visual']) => visual.material + ' ' + visual.color;

/** A room's glass floor as a rectangle [x0, x1, z0, z1]. */
function glassRect(room: RoomDefinition): Rect {
  const g = room.glassFloor;
  return g ? [g.x[0], g.x[1], g.z[0], g.z[1]] : [0, 0, 0, 0];
}

/** The glass floor's box (its top the floor's), for the city's view test. */
function glassBox([x0, x1, z0, z1]: Rect, floor: number): THREE.Box3 {
  return new THREE.Box3(new THREE.Vector3(x0, floor - 0.1, z0), new THREE.Vector3(x1, floor, z1));
}

/**
 * How decor is drawn at `quality` (decorBatches.ts, N11 Tier 2, 2026-12-13), static batches allowed
 * (`on`: WEBGL_multi_draw, and not turned off by `simlab.dev.staticBatches`): in static batches
 * where the GPU shades cheaply (Low: no room lights). A batch
 * draws its copies in its own order, not front to back as three sorts separate meshes, so a
 * fill-bound GPU shading the room lights pays for the overdraw (Medium on the Radeon 610M: +6.6 ms
 * of GPU a frame in the Biology hall, +6.7 ms in the hall): at Medium only the small items
 * (`small`: a shelf's parts, a bench's instruments, too small to shade much twice; Dynamics from
 * its door 425 → ~230 draws, N11 wing entry, 2026-12-14), and the rest instanced; at High all
 * instanced, as High needs (its model detail lays its own geometry on each mesh).
 */
export function decorMode(quality: GraphicsQuality, on: boolean): DecorMode {
  if (!on || QUALITY[quality].modelDetail) return 'instanced';
  return QUALITY[quality].roomLights ? 'small' : 'batched';
}

/** A lit room's sealed floor; the darkrooms' and the closed subjects' keep the look they have. */
const shinyFloor = ({ dark, style }: RoomDefinition): boolean =>
  !dark && style !== 'orbital-module' && style !== 'greenhouse';

/** What `entity` covers of its floor: a still thing standing on it, no door. */
function footprint({ item, pose }: WorldEntity): Footprint | null {
  const h = item.visual.size[1];
  const y = pose.position[1];
  if (item.physical.body !== 'static' || item.door || item.slider) return null;
  if (h < 0.25 || y - h / 2 > 0.15) return null;
  return boxOf({ item, pose });
}

/** An entity's box seen from above. */
function boxOf({ item, pose }: Pick<WorldEntity, 'item' | 'pose'>): Footprint {
  const [w, , d] = item.visual.size;
  const [x, , z] = pose.position;
  const [, qy, , qw] = pose.rotation;
  return { x, z, hx: w / 2, hz: d / 2, yaw: 2 * Math.atan2(qy, qw) };
}

/** The kind of draw an object is, as three keys a program by it: instanced, batched or plain. */
function drawKind(object: THREE.Object3D): 'i' | 'b' | 'm' {
  if (object instanceof THREE.InstancedMesh) return 'i';
  return object instanceof THREE.BatchedMesh ? 'b' : 'm';
}

/** A developer preference in the browser's storage (null: none, or storage blocked). */
function devPreference(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
