import * as THREE from 'three';
import type { Disposables } from '../../core/EventBus';
import { decimal, type Texts } from '../../core/i18n';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import {
  type BenchPose,
  dropHeight,
  type LauncherView,
  releaseHeight,
  springExtension,
  type SpringHung,
  type StationView,
  swingLength,
} from '../../gameplay/experiment/StationSystem';
import { type ExperimentDefinition, shownInputs, theoryShown } from '../../simulation/experiment';
import type { SessionState } from '../../simulation/ExperimentSession';
import type { Landing } from '../../simulation/landing';
import type { WorldEntity } from '../../world/World';
import { formatQuantity } from '../ui/dom';
import { setNodeLook } from './nodeLooks';
import { extent, niceAxis, scale, tickLabel } from '../ui/plot';
import {
  changedSettings,
  graphFor,
  parameterValue,
  resultsColumn,
  resultSummary,
} from '../ui/results';
import { benchModel, type BenchRig } from './bench/registry';
import { buildSpringHanger, type SpringHanger, springLayout } from './hookeModel';
import { buildPendulumSwing, type PendulumSwing, scaleLayout } from './pendulumModel';
import { QUALITY } from './quality';
import { buildTowerCarriage, type TowerCarriage, towerLayout } from './towerModel';

/** Live repaint rate while a run is in progress (screens and trail), per second. */
const LIVE_HZ = 10;
/**
 * Texels per metre, one value for every graphics preset (render-quality audit F2, sharp from about
 * 1 m at native resolution): the pendulum/tower ruler (was 914), drawn once. Live screens take the
 * preset's (quality.ts `screenPxPerM`). A canvas is at most MAX_PX a side.
 */
const RULER_PX_PER_M = 2000;
const MAX_PX = 4096;
const INK = '#e8eef4';
const DIM = '#8fa3b5';
const ACCENT = '#4fb3d9';
const AMBER = '#f0b54a';
const GREEN = '#7bd88f';
/** A launcher's landing label (D2): its red notes, its canvas (px) and its size in the world (m). */
const RED = '#ff5a52';
const LABEL_PX: readonly [number, number] = [512, 192];
const LABEL_M: readonly [number, number] = [0.8, 0.3];
/** The landing line and marker sit this far (m) over what the ball landed on, clear of it. */
const ON_GROUND = 0.004;
// The desk display, in layout units (1/100 of its width): first results row and their spacing;
// the footer's line height, its first line FOOTER_UP above the bottom edge.
const ROWS_TOP = 22;
const ROW_PITCH = 5.5;
const FOOTER_LINE = 4.2;
const FOOTER_UP = 9;

/** Graph series colours (as on the results panel); a legend names them too. */
const SERIES = [ACCENT, '#f0a35a', GREEN];
const DEG = Math.PI / 180;

interface Screen {
  readonly kind: 'status' | 'graph';
  /** Its face's width and height (m). */
  readonly size: readonly [number, number];
  readonly stationId: string;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
}

/** A launcher station's visuals: its trail, and its landing (D2) — marker, line and label. */
interface StationVisuals {
  readonly trail: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  readonly positions: Float32Array;
  readonly marker: THREE.Group;
  /** From the launcher's foot to where the ball first touched the ground (two points, reused). */
  readonly line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  readonly ends: Float32Array;
  /** The distance, the model's range and the red notes, painted on its canvas when it lands. */
  readonly label: THREE.Sprite;
  readonly labelCanvas: HTMLCanvasElement;
  readonly labelTexture: THREE.CanvasTexture;
  /** Run whose samples the trail holds, and how many of them. */
  runId: string | null;
  drawn: number;
  /** The landing drawn (the station's own object, compared by identity), or null. */
  landing: Landing | null;
}

/**
 * A pendulum stand's scales and its swinging parts, posed from the session every frame. (Its frame
 * is the entity's own apparatus: WorldRenderer draws it, pendulumModel builds both.)
 */
interface PendulumRig {
  readonly kind: 'pendulum';
  readonly stationId: string;
  /** Hub, rod and bob about the pivot; it frees its own resources. */
  readonly model: PendulumSwing;
  /** The protractor and the length scale. */
  readonly parts: readonly THREE.Object3D[];
  /**
   * Assembled by hand (Phase N): the protractor turned about the pivot as its piece is (its zero),
   * hidden while none is fitted on the frame's mount `mount` (null: part of the frame).
   */
  readonly protractor: THREE.Object3D;
  readonly mount: string | null;
}

/**
 * A free-fall tower's scale, carriage and ball, posed from the session every frame. (Its frame is
 * the entity's own apparatus: WorldRenderer draws it, towerModel builds both.)
 */
interface TowerRig {
  readonly kind: 'drop';
  readonly stationId: string;
  /** The carriage with the release clamp, and the ball; it frees its own resources. */
  readonly model: TowerCarriage;
  /** The scale. */
  readonly parts: readonly THREE.Object3D[];
  /**
   * By hand (Phase N3): the tower's mount whose piece it draws as the carriage, only once fitted;
   * the ball is then a piece of its own (drawn by the world). Null: both part of the tower.
   */
  readonly release: string | null;
}

/**
 * A spring stand's ruler and what hangs from its hook, posed from the session every frame. (Its
 * frame is the entity's own apparatus: WorldRenderer draws it, hookeModel builds both.)
 */
interface SpringRig {
  readonly kind: 'spring';
  readonly stationId: string;
  /** The spring, the mass hanger and its pointer; it frees its own resources. */
  readonly model: SpringHanger;
  readonly naturalLength: number;
  /** The ruler. */
  readonly parts: readonly THREE.Object3D[];
  /** Its extension (m) while the mass is held before RUN: at y₀ from rest (the station's view). */
  held: number;
  /** The ruler and its height (frame y) at its zero, where a desk stand draws it. */
  readonly ruler: THREE.Object3D;
  readonly rulerY: number;
}

/**
 * A bench's moving parts, built by its registered model (none for a model without a rig, or an
 * unknown one) and posed every frame from its station. (Its frame: WorldRenderer.)
 */
interface BenchRigView {
  readonly kind: 'bench';
  readonly stationId: string;
  readonly model: BenchRig | null;
  readonly parts: readonly THREE.Object3D[];
  /** The station's own live pose; null until the station is attached. */
  pose: BenchPose | null;
}

type Rig = PendulumRig | TowerRig | SpringRig | BenchRigView;

/**
 * What a station shows in the world, all read from its session through the StationSystem view:
 * the screens (desk status, results monitor graph); for a launcher the trajectory trail — the
 * run's own samples while the ball followed it, put in the world by the same mapping that places
 * the ball — and its landing (D2): a marker where the ball first touched the ground, a straight
 * line to it from the launcher's foot and a label with its distance, the model's range and the
 * red notes (it met something first; another height); for a pendulum the stand, rod and bob, posed
 * every frame from the session (the model's angle while a run exists, the release angle
 * otherwise); for a free-fall tower the clamp and the ball, posed the same way (the model's height
 * while a run exists, the release height otherwise). Screens repaint on station events, and at
 * most LIVE_HZ times a second while a run is in progress; nothing is allocated per frame.
 */
export class ExperimentView {
  readonly group = new THREE.Group();
  private readonly screens = new Map<string, Screen>();
  private readonly stations = new Map<string, StationVisuals>();
  private readonly rigs = new Map<string, Rig>();
  private readonly point: Vec3 = [0, 0, 0];
  private clock = 0;
  private nextLive = 0;

  /**
   * Told of what is made for a station (a launcher's trail and landing marks), with the station's
   * id: the renderer holds what is made for a scene being attached until it is compiled.
   */
  made: ((stationId: string, objects: THREE.Object3D[]) => void) | null = null;

  constructor(private readonly game: Game) {}

  attach(subscriptions: Disposables): void {
    const { events } = this.game;
    subscriptions.add(
      events.subscribe('ExperimentStationChanged', ({ stationId }) => this.refresh(stationId)),
    );
    subscriptions.add(events.subscribe('SceneUnloaded', () => this.clearStations()));
    // A launcher's trail and landing go with its apparatus (a neighbour scene released).
    subscriptions.add(
      events.subscribe('EntityDespawned', ({ entityId }) => this.removeStation(entityId)),
    );
    // Every screen shows its texts again in the new language.
    subscriptions.add(
      events.subscribe('LanguageChanged', () => {
        for (const screen of this.screens.values()) {
          const view = this.game.stations.view(screen.stationId);
          if (view) this.paint(screen, view);
        }
        for (const [id, visuals] of this.stations) {
          const view = this.game.stations.view(id);
          if (view?.kind === 'launcher' && visuals.landing) this.paintLabel(view, visuals);
        }
      }),
    );
    // A screen at the new preset's density: its canvas resized, uploaded anew at that size.
    subscriptions.add(
      events.subscribe('GraphicsQualityChanged', () => {
        for (const screen of this.screens.values()) {
          if (!this.fit(screen.canvas, screen.kind, ...screen.size)) continue;
          screen.texture.dispose(); // its GPU copy at the old size; three uploads it again
          const view = this.game.stations.view(screen.stationId);
          if (view) this.paint(screen, view);
          else this.blank(screen);
        }
      }),
    );
  }

  /** A screen's canvas sized to the preset's density (quality.ts); true when it changed. */
  private fit(canvas: HTMLCanvasElement, kind: Screen['kind'], w: number, h: number): boolean {
    const density = QUALITY[this.game.graphicsQuality].screenPxPerM * (kind === 'graph' ? 1 : 1.2);
    const width = Math.min(MAX_PX, Math.round(w * density));
    const height = Math.round((width * h) / w);
    if (canvas.width === width && canvas.height === height) return false;
    canvas.width = width; // clears it: the caller paints it again
    canvas.height = height;
    return true;
  }

  update(dt: number): void {
    for (const rig of this.rigs.values()) this.pose(rig, dt);
    this.clock += dt;
    if (this.clock < this.nextLive) return;
    this.nextLive = this.clock + 1 / LIVE_HZ;
    // Launcher stations (trail and screens) and rigs (screens) are disjoint.
    for (const id of this.stations.keys()) this.refreshRunning(id);
    for (const id of this.rigs.keys()) this.refreshRunning(id);
  }

  private refreshRunning(stationId: string): void {
    if (this.game.experiments.find(stationId)?.state === 'running') this.refresh(stationId);
  }

  /** A live display on the front face of a `visual.screen` item, added to its view group. */
  addScreen(entity: WorldEntity, group: THREE.Group): void {
    const kind = entity.item.visual.screen;
    const station = entity.params.station;
    if (!kind || typeof station !== 'string') return;
    const [w, h, d] = entity.item.visual.size;
    const canvas = document.createElement('canvas');
    this.fit(canvas, kind, w, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Uploaded as plain RGBA8 and decoded from sRGB in the shader, as three does for video:
    // Chrome/ANGLE copies a canvas into an sRGB texture through the CPU, ~35 ms a repaint at
    // 1600 px/m on an RTX 5070 (render-quality audit §12). The define is three's own (map_fragment).
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
    material.defines = { DECODE_VIDEO_TEXTURE: '' };
    setNodeLook(material, { kind: 'decoded-map', map: texture }); // the same under WebGPU
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, h * 0.9), material);
    mesh.position.z = d / 2 + 0.002;
    group.add(mesh);
    const screen: Screen = {
      kind,
      size: [w, h],
      stationId: `${entity.roomId}/${station}`,
      canvas,
      ctx,
      texture,
      mesh,
    };
    this.screens.set(entity.id, screen);
    const view = this.game.stations.view(screen.stationId);
    if (view) this.paint(screen, view);
    else this.blank(screen);
  }

  removeScreen(entityId: string): void {
    const screen = this.screens.get(entityId);
    if (!screen) return;
    screen.mesh.removeFromParent();
    screen.mesh.geometry.dispose();
    screen.mesh.material.dispose();
    screen.texture.dispose();
    this.screens.delete(entityId);
  }

  /** The parts of an apparatus drawn from its session: a pendulum, a tower, a spring, a bench. */
  addRig(entity: WorldEntity, group: THREE.Group): void {
    const { pendulum, dropTower, springStand, bench } = entity.item;
    if (pendulum) this.addPendulum(entity, group, pendulum);
    else if (dropTower) this.addTower(entity, group, dropTower);
    else if (springStand) this.addSpring(entity, group, springStand);
    else if (bench) {
      // Kept without moving parts too: its screens still follow a run live (update).
      const model = benchModel(bench.model)?.rig?.(entity.item, this.game.texts) ?? null;
      if (model) group.add(model.group);
      const view = this.game.stations.view(entity.id);
      const pose = view?.kind === 'bench' ? view.pose : null;
      const rig: BenchRigView = { kind: 'bench', stationId: entity.id, model, parts: [], pose };
      this.rigs.set(entity.id, rig);
      this.pose(rig);
    }
  }

  /** Adds a part to the apparatus' group and to the rig's list (casting shadows unless asked). */
  private attachPart(
    group: THREE.Group,
    parts: THREE.Object3D[],
    object: THREE.Object3D,
    shadow = true,
  ) {
    object.traverse((node) => {
      if (node instanceof THREE.Mesh) node.castShadow = shadow;
    });
    group.add(object);
    parts.push(object);
  }

  /**
   * A pendulum stand's scales and swing, in the apparatus' own frame (the view group sits at the
   * centre of its base): the protractor and the length scale behind the swing plane, clear of the
   * bob passing in front, where the frame's clip and arm hold them (`scaleLayout`); and the hub,
   * rod and bob, posed from the run.
   */
  private addPendulum(
    entity: WorldEntity,
    group: THREE.Group,
    pendulum: NonNullable<WorldEntity['item']['pendulum']>,
  ): void {
    const [, h] = entity.item.visual.size;
    const [px, py, pz] = pendulum.pivot;
    const layout = scaleLayout(entity.item, pendulum);
    const parts: THREE.Object3D[] = [];
    const protractor = this.protractor(layout.protractor.radius);
    protractor.name = 'protractor'; // named: the Explain view labels it
    // Hung from the pivot, so it turns about it (its zero, when assembled by hand).
    const hanger = new THREE.Group();
    hanger.position.set(px, py - h / 2, layout.protractor.center.z);
    protractor.position.set(0, layout.protractor.center.y - hanger.position.y, 0);
    hanger.add(protractor);
    this.attachPart(group, parts, hanger, false);
    const ruler = this.ruler(layout.ruler.length);
    ruler.name = 'length-scale';
    ruler.position.copy(layout.ruler.center);
    this.attachPart(group, parts, ruler, false);

    const model = buildPendulumSwing(pendulum, new THREE.Vector3(px, py - h / 2, pz));
    group.add(model.swing);
    const rig: PendulumRig = {
      kind: 'pendulum',
      stationId: entity.id,
      model,
      parts,
      protractor: hanger,
      mount: pendulum.protractor ?? null,
    };
    this.rigs.set(entity.id, rig);
    this.pose(rig);
  }

  /**
   * A free-fall tower's scale and moving parts, in the apparatus' own frame (the view group sits
   * at the centre of the column): the scale on the column's face reading heights from the floor
   * (`towerLayout`), and the carriage with the release clamp and the ball, posed from the station.
   */
  private addTower(
    entity: WorldEntity,
    group: THREE.Group,
    tower: NonNullable<WorldEntity['item']['dropTower']>,
  ): void {
    const layout = towerLayout(entity.item, tower);
    const parts: THREE.Object3D[] = [];
    const ruler = this.ruler(layout.scale.length, true);
    ruler.name = 'height-scale';
    ruler.position.copy(layout.scale.center);
    this.attachPart(group, parts, ruler, false);

    const model = buildTowerCarriage(entity.item, tower);
    group.add(model.group);
    const release = tower.release ?? null;
    const rig: TowerRig = { kind: 'drop', stationId: entity.id, model, parts, release };
    this.rigs.set(entity.id, rig);
    this.pose(rig);
  }

  /**
   * A spring stand's ruler and hanging parts, in the apparatus' own frame (the view group sits at
   * the centre of the column): the ruler on the frame's scale board, zeroed where the pointer rests
   * while nothing hangs, so it reads the extension from the natural length (`springLayout`); and
   * the spring with the mass hanger, posed from the run.
   */
  private addSpring(
    entity: WorldEntity,
    group: THREE.Group,
    stand: NonNullable<WorldEntity['item']['springStand']>,
  ): void {
    const layout = springLayout(entity.item, stand);
    const parts: THREE.Object3D[] = [];
    // Marks every centimetre, down past the elastic limit.
    const ruler = this.ruler(layout.ruler.length, false, 0.01);
    ruler.name = 'ruler';
    ruler.position.copy(layout.ruler.center);
    this.attachPart(group, parts, ruler, false);

    const model = buildSpringHanger(stand, layout.hook);
    group.add(model.group);
    const rig: SpringRig = {
      kind: 'spring',
      stationId: entity.id,
      model,
      naturalLength: stand.naturalLength,
      parts,
      held: this.heldOf(entity.id),
      ruler,
      rulerY: layout.ruler.center.y,
    };
    this.rigs.set(entity.id, rig);
    const view = this.game.stations.view(entity.id);
    if (view?.kind === 'spring') this.hang(rig, view.hung);
    this.pose(rig);
  }

  /**
   * What a spring stand draws (Phase N3): assembled by hand, the spring, the hanger and the ruler
   * only once fitted, the ruler where its slide has it; at a desk (no `hung`), all of it.
   */
  private hang(rig: SpringRig, hung: SpringHung | undefined): void {
    rig.model.show(hung?.spring ?? true, hung?.hanger ?? true, hung === undefined);
    const rule = hung === undefined ? 0 : hung.rule;
    rig.ruler.visible = rule !== null;
    rig.ruler.position.y = rig.rulerY + (rule ?? 0);
    // Phase N8d: clipped end for end (half a turn off its heading) its scale hangs upside down.
    rig.ruler.rotation.z = hung?.ruleQuarter === 2 ? Math.PI : 0;
  }

  removeRig(entityId: string): void {
    const rig = this.rigs.get(entityId);
    if (!rig) return;
    for (const part of rig.parts) {
      part.removeFromParent();
      part.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        (node.geometry as THREE.BufferGeometry).dispose();
        const material = node.material as THREE.MeshStandardMaterial;
        material.map?.dispose();
        material.dispose();
      });
    }
    if (rig.kind === 'pendulum') {
      rig.model.swing.removeFromParent();
      rig.model.dispose();
    } else if (rig.model) {
      rig.model.group.removeFromParent();
      rig.model.dispose();
    }
    this.rigs.delete(entityId);
  }

  dispose(): void {
    for (const id of [...this.screens.keys()]) this.removeScreen(id);
    for (const id of [...this.rigs.keys()]) this.removeRig(id);
    this.clearStations();
  }

  // ---- pendulum and tower -------------------------------------------------------------------

  /**
   * The model is the only source of the bob's angle and the ball's height: this only copies them
   * (no allocation). A bench's model poses itself from its station's pose.
   */
  private pose(rig: Rig, dt = 0): void {
    if (rig.kind === 'bench') {
      if (rig.model && rig.pose) rig.model.pose(rig.pose, dt);
      return;
    }
    if (rig.kind === 'spring') {
      // Held at y₀ from rest until a run exists; the model's extension after that.
      const session = this.game.experiments.find(rig.stationId);
      rig.model.pose(rig.naturalLength + (session?.run ? springExtension(session) : rig.held));
      return;
    }
    const session = this.game.experiments.find(rig.stationId);
    if (!session) return;
    if (rig.kind === 'drop') {
      // Let go once a run exists (RESET clears it: held again).
      rig.model.pose(releaseHeight(session), dropHeight(session), session.run !== null);
      if (rig.release !== null) {
        rig.model.carriage.visible = this.game.stations.mountFitted(rig.stationId, rig.release);
        rig.model.ball.visible = false;
      }
      return;
    }
    // By hand (Phase N) the station says what is fitted and where the hand holds the bob.
    const { stations } = this.game;
    rig.model.swing.visible = stations.swingShown(rig.stationId);
    rig.model.pose(swingLength(session), stations.bobAngle(rig.stationId));
    const turn = rig.mount === null ? 0 : stations.mountTurn(rig.stationId, rig.mount);
    rig.protractor.visible = turn !== null;
    rig.protractor.rotation.z = (turn ?? 0) * DEG;
  }

  /** A clear protractor hanging below the pivot: ticks every 5°, figures every 15°. */
  private protractor(radius: number): THREE.Mesh {
    const w = 2 * (radius + 0.04);
    const h = radius + 0.08;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.round((512 * h) / w);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const s = canvas.width / w; // px per metre
      const cx = canvas.width / 2;
      const cy = 0.04 * s;
      const r = radius * s;
      ctx.fillStyle = 'rgba(240, 246, 250, 0.82)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, (20 * Math.PI) / 180, (160 * Math.PI) / 180);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1d2731';
      ctx.fillStyle = '#1d2731';
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (let a = -70; a <= 70; a += 5) {
        const t = (90 - a) * DEG; // 0° hangs straight down, positive angles towards +x
        const long = a % 15 === 0;
        const inner = r - (long ? 0.06 : 0.035) * s;
        ctx.lineWidth = long ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(t) * inner, cy + Math.sin(t) * inner);
        ctx.lineTo(cx + Math.cos(t) * r, cy + Math.sin(t) * r);
        ctx.stroke();
        if (long && Math.abs(a) <= 60) {
          const at = r - 0.1 * s;
          ctx.fillText(`${Math.abs(a)}°`, cx + Math.cos(t) * at, cy + Math.sin(t) * at + 5);
        }
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide }),
    );
    // Phase N8b: the clear sheet's moulded edge along its arc and the tab it hangs by at the
    // pivot (the arc's centre, radius/2 above the sheet's middle), as the protractor piece has them.
    const pivot = h / 2 - 0.04;
    const edge = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.0025, 4, 40, (140 * Math.PI) / 180).rotateZ(
        (200 * Math.PI) / 180,
      ),
      new THREE.MeshStandardMaterial({
        color: '#cfdbe2',
        roughness: 0.3,
        transparent: true,
        opacity: 0.75,
      }),
    );
    edge.position.set(0, pivot, 0);
    const tab = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.045, 0.004),
      new THREE.MeshStandardMaterial({ color: '#dfe8ee', roughness: 0.42 }),
    );
    tab.position.set(0, pivot + 0.012, -0.003);
    sheet.add(edge, tab);
    return sheet;
  }

  /**
   * A length scale: a mark every 0.1 m, figures every 0.5 m, read from its top (a pendulum's
   * pivot) or, `fromFloor`, from its bottom (a tower's floor).
   */
  private ruler(length: number, fromFloor = false, step = 0.1): THREE.Mesh {
    const width = 0.07;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * RULER_PX_PER_M);
    canvas.height = Math.min(MAX_PX, Math.round(length * RULER_PX_PER_M));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const s = canvas.height / length; // px per metre
      const k = canvas.width / 64; // the layout was drawn 64 px wide
      ctx.fillStyle = '#f2d75a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#1d2731';
      ctx.font = `600 ${22 * k}px system-ui, sans-serif`;
      ctx.textAlign = 'right';
      for (let i = 1; i * step <= length + 1e-9; i++) {
        const y = (fromFloor ? length - i * step : i * step) * s;
        const half = i % 5 === 0;
        ctx.fillRect(0, y - k, (half ? 28 : 16) * k, 2 * k);
        if (half) {
          const figure = decimal((i * step).toFixed(step < 0.1 ? 2 : 1), this.game.texts);
          ctx.fillText(figure, canvas.width - 4 * k, y + 8 * k);
        }
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
    );
  }

  // ---- launcher trail and landing ----------------------------------------------------------

  private refresh(stationId: string): void {
    const view = this.game.stations.view(stationId);
    if (!view) return;
    const rig = this.rigs.get(stationId);
    if (rig?.kind === 'spring' && view.kind === 'spring') {
      rig.held = view.held;
      this.hang(rig, view.hung);
    }
    if (rig?.kind === 'bench' && view.kind === 'bench') rig.pose = view.pose;
    // Nothing for an apparatus already gone (its run stopped as its scene was released).
    if (view.kind === 'launcher' && this.game.world.entity(stationId)) {
      const visuals = this.stations.get(stationId) ?? this.createStation(view);
      this.updateTrail(view, visuals);
      this.updateLanding(view, visuals);
    }
    for (const screen of this.screens.values()) {
      if (screen.stationId === stationId) this.paint(screen, view);
    }
  }

  /** Where a spring stand's mass is held before RUN, from its station's view (0 before it has one). */
  private heldOf(stationId: string): number {
    const view = this.game.stations.view(stationId);
    return view?.kind === 'spring' ? view.held : 0;
  }

  private createStation(view: LauncherView): StationVisuals {
    const { simulation } = view.definition;
    const capacity = Math.ceil(simulation.maxDuration / simulation.sampleInterval) + 2;
    const positions = new Float32Array(capacity * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setDrawRange(0, 0);
    const trail = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: ACCENT }));
    trail.frustumCulled = false; // its bounds change as it grows

    const marker = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.16, 32),
      new THREE.MeshBasicMaterial({ color: AMBER, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.7, 8),
      new THREE.MeshStandardMaterial({ color: AMBER }),
    );
    post.position.y = 0.35;
    marker.add(ring, post);
    marker.visible = false;

    // The landing line: its two ends rewritten in place when the ball lands.
    const ends = new Float32Array(6);
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', new THREE.BufferAttribute(ends, 3));
    const line = new THREE.Line(lineGeometry, new THREE.LineBasicMaterial({ color: AMBER }));
    line.frustumCulled = false; // its ends move
    line.visible = false;

    // Its label: a canvas painted once per landing (and per language), facing the camera.
    const labelCanvas = document.createElement('canvas');
    [labelCanvas.width, labelCanvas.height] = LABEL_PX;
    const labelTexture = new THREE.CanvasTexture(labelCanvas);
    labelTexture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: labelTexture, transparent: true, depthWrite: false }),
    );
    label.scale.set(LABEL_M[0], LABEL_M[1], 1);
    label.name = 'landing-label';
    label.visible = false;

    this.group.add(trail, marker, line, label);
    this.made?.(view.id, [trail, marker, line, label]);
    const visuals: StationVisuals = {
      trail,
      positions,
      marker,
      line,
      ends,
      label,
      labelCanvas,
      labelTexture,
      runId: null,
      drawn: 0,
      landing: null,
    };
    this.stations.set(view.id, visuals);
    return visuals;
  }

  /**
   * New samples of the run are appended; a new run starts the trail again. It stops where the
   * ball left the model's path (it met something: physics has had it since).
   */
  private updateTrail(view: LauncherView, visuals: StationVisuals): void {
    const run = view.session.run;
    const geometry = visuals.trail.geometry;
    if (!run) {
      visuals.runId = null;
      visuals.drawn = 0;
      geometry.setDrawRange(0, 0);
      return;
    }
    if (visuals.runId !== run.runId) {
      visuals.runId = run.runId;
      visuals.drawn = 0;
    }
    const xs = run.sampleValues[view.definition.measurements.findIndex((m) => m.id === 'x')];
    const ys = run.sampleValues[view.definition.measurements.findIndex((m) => m.id === 'y')];
    let count = Math.min(run.sampleCount, visuals.positions.length / 3);
    while (count > 0 && (run.sampleTimes[count - 1] ?? 0) > view.followedUntil) count--;
    if (!xs || !ys || count === visuals.drawn) return;
    for (let i = visuals.drawn; i < count; i++) {
      const p = view.toWorld(xs[i] ?? 0, ys[i] ?? 0, this.point);
      visuals.positions[i * 3] = p[0];
      visuals.positions[i * 3 + 1] = p[1];
      visuals.positions[i * 3 + 2] = p[2];
    }
    visuals.drawn = count;
    geometry.setDrawRange(0, count);
    const attribute = geometry.getAttribute('position');
    attribute.needsUpdate = true;
  }

  /**
   * The landing (D2), once the ball has touched the ground: the marker there, the straight line to
   * it from the launcher's foot and its label over the line's middle; none without a landing.
   */
  private updateLanding(view: LauncherView, visuals: StationVisuals): void {
    const landing = view.landing;
    if (landing === visuals.landing) return;
    visuals.landing = landing;
    visuals.marker.visible = landing !== null;
    visuals.line.visible = landing !== null;
    visuals.label.visible = landing !== null;
    if (!landing) return;
    const { from, to } = landing;
    visuals.marker.position.set(to[0], to[1] + ON_GROUND, to[2]);
    const ends = visuals.ends;
    for (let i = 0; i < 3; i++) {
      const lift = i === 1 ? ON_GROUND : 0;
      ends[i] = (from[i] ?? 0) + lift;
      ends[3 + i] = (to[i] ?? 0) + lift;
    }
    const attribute = visuals.line.geometry.getAttribute('position');
    attribute.needsUpdate = true;
    visuals.line.geometry.computeBoundingSphere();
    visuals.label.position.set(
      (from[0] + to[0]) / 2,
      Math.max(from[1], to[1]) + 0.35,
      (from[2] + to[2]) / 2,
    );
    this.paintLabel(view, visuals);
  }

  /**
   * The landing's label: its distance (measured, as it is), the model's range for the run (level
   * ground at the launcher's foot; not where the theory is withheld) and a red note for what the
   * flight met — something before landing, another height.
   */
  private paintLabel(view: LauncherView, visuals: StationVisuals): void {
    const landing = visuals.landing;
    const ctx = visuals.labelCanvas.getContext('2d');
    if (!landing || !ctx) return;
    const { texts: t } = this.game;
    const [w, h] = LABEL_PX;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(11, 16, 22, 0.82)';
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 18);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines: [string, string, number][] = [
      [
        t.ui('landing.distance', 'Distance {distance} m', {
          distance: landing.distance.toFixed(3),
        }),
        INK,
        40,
      ],
    ];
    const range = theoryShown(view.definition) ? view.session.run?.theory()?.range : undefined;
    if (range !== undefined) {
      lines.push([
        t.ui('landing.model', 'Model (level ground): {range} m', { range: range.toFixed(3) }),
        DIM,
        26,
      ]);
    }
    if (landing.collided) {
      lines.push([t.ui('landing.collided', 'Hit something before landing'), RED, 26]);
    }
    if (landing.heightChanged) {
      lines.push([t.ui('landing.height', 'Landed at another height'), RED, 26]);
    }
    const pitch = (h - 24) / lines.length;
    lines.forEach(([text, color, size], i) => {
      ctx.font = `${i === 0 ? 700 : 600} ${size}px system-ui, sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(text, w / 2, 12 + pitch * (i + 0.5), w - 32);
    });
    visuals.labelTexture.needsUpdate = true;
  }

  private clearStations(): void {
    for (const id of [...this.stations.keys()]) this.removeStation(id);
  }

  /** Frees one launcher station's trail, marker, line and label (none: nothing happens). */
  private removeStation(stationId: string): void {
    const visuals = this.stations.get(stationId);
    if (!visuals) return;
    visuals.trail.removeFromParent();
    visuals.trail.geometry.dispose();
    visuals.trail.material.dispose();
    visuals.marker.removeFromParent();
    visuals.marker.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        (node.geometry as THREE.BufferGeometry).dispose();
        (node.material as THREE.Material).dispose();
      }
    });
    visuals.line.removeFromParent();
    visuals.line.geometry.dispose();
    visuals.line.material.dispose();
    visuals.label.removeFromParent();
    visuals.label.material.dispose();
    visuals.labelTexture.dispose();
    this.stations.delete(stationId);
  }

  // ---- screens ------------------------------------------------------------------------------

  private blank(screen: Screen): void {
    const { ctx, canvas } = screen;
    if (screen.kind === 'graph') {
      // The results screen is glass (reveal.ts, Phase T-1a): a dark see-through tint, a lit edge.
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(8, 22, 34, 0.62)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const line = Math.max(2, Math.round(canvas.width / 260));
      ctx.strokeStyle = '#8fd8ff';
      ctx.lineWidth = line;
      ctx.strokeRect(line / 2, line / 2, canvas.width - line, canvas.height - line);
    } else {
      ctx.fillStyle = '#0b1016';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    screen.texture.needsUpdate = true;
  }

  private paint(screen: Screen, view: StationView): void {
    this.blank(screen);
    if (screen.kind === 'status') this.paintStatus(screen, view);
    else this.paintGraph(screen, view);
    screen.texture.needsUpdate = true;
  }

  /** The desk display: state, parameters, live time, last results or why RUN would refuse. */
  private paintStatus({ ctx, canvas }: Screen, view: StationView): void {
    const { definition, session } = view;
    const { texts: t } = this.game;
    const run = session.run;
    const u = canvas.width / 100; // layout unit
    const footerY = canvas.height / u - FOOTER_UP;
    const state = session.state.toUpperCase();
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 ${3.6 * u}px system-ui, sans-serif`;
    const stateColor = { RUNNING: ACCENT, COMPLETED: GREEN, STOPPED: AMBER }[state] ?? DIM;
    const stateText = t.ui('desk.state', 'STATE: {state}', {
      state: stateName(session.state, t),
    });
    const stateWidth = ctx.measureText(stateText).width;
    ctx.fillStyle = stateColor;
    ctx.textAlign = 'right';
    ctx.fillText(stateText, 96 * u, 8 * u);
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    // The title in what the state leaves of the row, 3 units clear of it.
    const titleWidth = 89 * u - stateWidth;
    fitTitle(ctx, t.of(definition, 'name').toUpperCase(), 4 * u, 8 * u, titleWidth, 5 * u, 3.4 * u);

    const inputs = run?.inputs ?? session.parameters;
    let y = 16 * u;
    let leftEnd = 0; // where the settings column's text ends, in layout units
    const row = 5 * u; // six rows (four dials, two apparatus inputs) clear the footer
    ctx.font = `600 ${4.2 * u}px system-ui, sans-serif`;
    // Values from 14, or 2 past the widest symbol ("pH_end"), so no symbol runs into its value.
    let valueX = 14;
    const widen = (symbol: string | undefined) => {
      if (symbol !== undefined) valueX = Math.max(valueX, 6 + ctx.measureText(symbol).width / u);
    };
    for (const p of definition.parameters) widen(p.symbol);
    // A hidden input (an unknown the student works out) is never on the desk.
    const supplied = shownInputs(definition);
    for (const [, shown] of supplied) {
      if (shown.desk !== false) widen(shown.symbol);
    }
    // A setting with no symbol is its value alone, from the left edge ("Wood on wood").
    const setting = (symbol: string | undefined, value: string, color: string) => {
      const x = symbol === undefined ? 4 : valueX;
      if (symbol !== undefined) {
        ctx.fillStyle = DIM;
        ctx.fillText(symbol, 4 * u, y);
      }
      ctx.fillStyle = color;
      ctx.fillText(value, x * u, y);
      leftEnd = Math.max(leftEnd, x + ctx.measureText(value).width / u);
      y += row;
    };
    for (const p of definition.parameters) {
      // A dial turned since the run shown is amber; the footer names what the run used.
      const turned = run !== null && inputs[p.id] !== session.parameters[p.id];
      const v = session.parameters[p.id] ?? NaN;
      // shortcut: a symbol-less parameter is named by its preset (all shipped ones have presets);
      // one without presets would show a bare number, give it a symbol then.
      const value = p.symbol === undefined ? parameterValue(p, v, t) : formatQuantity(v, p.unit, t);
      setting(p.symbol, value, turned ? AMBER : INK);
    }
    // What the apparatus supplied to the run (e.g. the launch height, the bob's mass).
    for (const [id, shown] of supplied) {
      const value = run?.inputs[id];
      if (value !== undefined && shown.desk !== false) {
        setting(shown.symbol, formatQuantity(value, shown.unit, t), INK);
      }
    }

    ctx.font = `600 ${4 * u}px system-ui, sans-serif`;
    if (run) {
      const results = run.status === 'completed' ? run.results : null;
      // The results once completed; before, a bench reads out its key values live.
      const lines = results
        ? resultSummary(definition, results, t)
        : view.kind === 'bench'
          ? deskReadings(definition, view.pose.sample, t)
          : [];
      // Only the rows above the footer (4 on the low display, 7 on the tall one); "…" says more
      // follow, all of them on the results monitor and in the results panel.
      const fit = Math.floor((footerY - FOOTER_LINE - ROWS_TOP) / ROW_PITCH) + 1;
      if (lines.length > fit) lines.splice(fit - 1, lines.length, ['…', '']);
      const width = (text: string) => ctx.measureText(text).width / u;
      const column = resultsColumn(
        lines.map(([label]) => width(label)),
        lines.map(([, value]) => width(value)),
        leftEnd,
      );
      ctx.fillStyle = INK;
      ctx.fillText(`t = ${decimal(run.time.toFixed(2), t)} s`, column.x * u, 16 * u);
      lines.forEach(([label, value], i) => {
        ctx.fillStyle = DIM;
        ctx.fillText(label, column.x * u, (ROWS_TOP + i * ROW_PITCH) * u);
        ctx.fillStyle = results ? GREEN : INK;
        ctx.fillText(value, column.valueX * u, (ROWS_TOP + i * ROW_PITCH) * u);
      });
    }
    ctx.font = `500 ${3.4 * u}px system-ui, sans-serif`;
    // No-break spaces keep each setting's value and unit together when the line wraps.
    const ranWith = run
      ? changedSettings(run, session.parameters, t).map((s) => s.replace(/ /g, '\u00a0'))
      : [];
    const footer =
      ranWith.length > 0
        ? {
            text: t.ui(
              'desk.ranWith',
              'The run shown used {settings}. RESET, then RUN with the new settings.',
              { settings: ranWith.join(', ') },
            ),
            color: AMBER,
          }
        : session.state === 'configured' && view.runBlock
          ? { text: view.runBlock, color: AMBER }
          : view.next < view.checklist.length
            ? {
                text: t.ui('desk.next', 'Next: {step}', {
                  step: view.checklist[view.next]?.instruction ?? '',
                }),
                color: DIM,
              }
            : {
                text: t.ui('desk.allDone', 'All steps done: change a dial, RESET and RUN again.'),
                color: DIM,
              };
    ctx.fillStyle = footer.color;
    wrap(ctx, footer.text, 4 * u, footerY * u, 92 * u, FOOTER_LINE * u);
  }

  /**
   * The results monitor: the experiment's monitor graph, live from the run's samples (the same
   * data as the results panel), with the theory's mark on the horizontal axis where it has one.
   */
  private paintGraph({ ctx, canvas }: Screen, view: StationView): void {
    const { definition, session } = view;
    const { texts: t } = this.game;
    const name = t.of(definition, 'name');
    const run = session.run;
    const graph =
      definition.graphs.find((g) => g.id === definition.monitor) ?? definition.graphs[0];
    const W = canvas.width;
    const H = canvas.height;
    const u = W / 100;
    ctx.fillStyle = INK;
    const title = graph ? `${name} — ${t.of(graph, 'title').toLowerCase()}` : name;
    fitTitle(ctx, title, 4 * u, 6 * u, 92 * u, 3.6 * u, 2.6 * u);
    if (!graph || !run || run.sampleCount === 0) {
      ctx.fillStyle = DIM;
      ctx.font = `500 ${3 * u}px system-ui, sans-serif`;
      ctx.fillText(
        definition.presentation === 'physical-lab'
          ? t.ui(
              'monitor.noRunPhysical',
              'No run yet: it starts when you add the first drop by hand.',
            )
          : t.ui('monitor.noRun', 'No run yet: set up the apparatus and press RUN on the desk.'),
        4 * u,
        14 * u,
      );
      return;
    }
    const data = graphFor(definition, run, graph, t);
    const mark =
      graph.mark === undefined || !theoryShown(definition) ? undefined : run.theory()?.[graph.mark];
    let top = 15 * u; // below the title and the results line
    const results = run.status === 'completed' ? run.results : null;
    if (results) {
      ctx.fillStyle = GREEN;
      ctx.font = `600 ${2.1 * u}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      const text = resultSummary(definition, results, t)
        .map(([label, value]) => `${label} ${value}`)
        .join('  ·  ');
      const lines = wrap(ctx, text, 4 * u, 10.5 * u, 92 * u, 2.7 * u);
      top += (lines - 1) * 2.7 * u;
    }
    let [x0, x1] = extent(data.x.values, data.count);
    if (mark !== undefined && Number.isFinite(mark)) {
      x0 = Math.min(x0, mark);
      x1 = Math.max(x1, mark);
    }
    let y0 = 0;
    let y1 = 0;
    for (const s of data.y) {
      const [lo, hi] = extent(s.values, data.count);
      y0 = Math.min(y0, lo);
      y1 = Math.max(y1, hi);
    }
    const ax = niceAxis(x0, x1);
    const ay = niceAxis(y0, y1);
    const left = 10 * u;
    const right = W - 4 * u;
    const bottom = H - 9 * u;
    const sx = scale(ax.min, ax.max, left, right);
    const sy = scale(ay.min, ay.max, bottom, top);
    ctx.strokeStyle = '#26323e';
    ctx.lineWidth = Math.max(1, 0.13 * u); // the grid's 1 px on a 1.2 m screen at 640 px/m, kept
    ctx.fillStyle = DIM;
    ctx.font = `500 ${2.4 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    for (const tick of ax.ticks) {
      line(ctx, sx(tick), top, sx(tick), bottom);
      ctx.fillText(tickLabel(tick, ax.step, t), sx(tick), bottom + 3.4 * u);
    }
    ctx.textAlign = 'right';
    for (const tick of ay.ticks) {
      line(ctx, left, sy(tick), right, sy(tick));
      ctx.fillText(tickLabel(tick, ay.step, t), left - 1.2 * u, sy(tick) + 0.8 * u);
    }
    ctx.textAlign = 'left';
    ctx.fillText(data.xLabel, right - 9 * u, H - 1.5 * u);
    ctx.fillText(data.yLabel, 1 * u, top - 2 * u);
    data.y.forEach((s, k) => {
      ctx.strokeStyle = SERIES[k % SERIES.length] ?? ACCENT;
      ctx.lineWidth = 0.5 * u;
      ctx.beginPath();
      for (let i = 0; i < data.count; i++) {
        const px = sx(data.x.values[i] ?? 0);
        const py = sy(s.values[i] ?? 0);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      if (data.y.length > 1) {
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fillText(s.label, left + 2 * u + k * 10 * u, top + 3 * u);
      }
    });
    if (mark !== undefined && Number.isFinite(mark)) {
      // Where theory puts it (e.g. the landing), to compare with where the data ends.
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 0.3 * u;
      line(ctx, sx(mark), bottom - 3 * u, sx(mark), bottom + 0.5 * u);
    }
  }
}

/** A bench's key readings for its desk: its first two measured model variables (not the clock). */
export function deskReadings(
  definition: ExperimentDefinition,
  sample: BenchPose['sample'],
  t: Texts,
): [string, string][] {
  return definition.measurements
    .filter((m) => m.variable !== 'time')
    .slice(0, 2)
    .map((m) => [
      m.symbol ?? t.of(m, 'label'),
      formatQuantity(sample[m.variable] ?? NaN, m.unit, t),
    ]);
}

/** A session's state as its desk screen names it, in capitals. */
function stateName(state: SessionState, t: Texts): string {
  switch (state) {
    case 'idle':
      return t.ui('desk.idle', 'IDLE');
    case 'configured':
      return t.ui('desk.configured', 'CONFIGURED');
    case 'running':
      return t.ui('desk.running', 'RUNNING');
    case 'stopped':
      return t.ui('desk.stopped', 'STOPPED');
    case 'completed':
      return t.ui('desk.completed', 'COMPLETED');
  }
}

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

type TitleContext = Pick<CanvasRenderingContext2D, 'font' | 'measureText' | 'fillText'>;

/**
 * A screen's title within `width` from x, its baseline at y: at `size` if it fits, else smaller
 * down to `min`, else on two lines at `min` centred on y (each squeezed to `width` if still too
 * long). Never runs into what stands beside or below it (Phú, 2026-11-05: titles over the state).
 * Returns the lines drawn.
 */
export function fitTitle(
  ctx: TitleContext,
  text: string,
  x: number,
  y: number,
  width: number,
  size: number,
  min: number,
): number {
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  const full = ctx.measureText(text).width;
  if (full <= width) {
    ctx.fillText(text, x, y);
    return 1;
  }
  const fitted = (size * width) / full;
  if (fitted >= min) {
    ctx.font = `700 ${fitted}px system-ui, sans-serif`;
    ctx.fillText(text, x, y);
    return 1;
  }
  ctx.font = `700 ${min}px system-ui, sans-serif`;
  const words = text.split(' ');
  let first = words[0] ?? '';
  let i = 1;
  for (; i < words.length; i++) {
    const next = `${first} ${words[i]}`;
    if (ctx.measureText(next).width > width) break;
    first = next;
  }
  const rest = words.slice(i).join(' ');
  if (!rest) {
    ctx.fillText(first, x, y, width);
    return 1;
  }
  const half = 0.6 * min;
  ctx.fillText(first, x, y - half, width);
  ctx.fillText(rest, x, y + half, width);
  return 2;
}

/** Word-wrapped text starting at (x, y), at most `width` wide; returns the lines drawn. */
function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  lineHeight: number,
): number {
  let lineText = '';
  let row = y;
  let lines = 0;
  for (const word of text.split(' ')) {
    const next = lineText ? `${lineText} ${word}` : word;
    if (ctx.measureText(next).width > width && lineText) {
      ctx.fillText(lineText, x, row);
      lines++;
      lineText = word;
      row += lineHeight;
    } else {
      lineText = next;
    }
  }
  if (lineText) {
    ctx.fillText(lineText, x, row);
    lines++;
  }
  return lines;
}
