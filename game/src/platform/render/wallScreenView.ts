import * as THREE from 'three';
import type { Game } from '../../game/Game';
import type { ExperimentGuide } from '../../gameplay/storage/guide';
import type { WorldEntity } from '../../world/World';
import { wrap } from './phoneView';

/** The bezel round the picture (m). */
const BEZEL = 0.04;
/** Canvas pixels per metre of picture. */
const PX_PER_M = 400;
/** How often (s) a screen is looked for while none is resident. */
const LOOK_S = 1;
const FONT = "'Segoe UI', system-ui, sans-serif";
const INK = '#eef4fa';
const DIM = '#9fb0c0';
const ACCENT = '#4ea8ff';
const DONE = '#4cd38a';
const SCREEN = '#0b121b';
const PANEL = '#121b26';

interface ScreenSurface {
  readonly canvas: HTMLCanvasElement;
  readonly context: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  paintedKey: string | null;
}

/**
 * The Physics hall's wall screen in the world (Phase N2): it mirrors the experiment chosen on its
 * panel — its name, topic, where it is worked, its equipment with their shelves and what is left in
 * stock, its steps ticked from the real state — or, with none chosen, how to choose one. One canvas
 * on the screen's face, glowing (unlit), drawn again only when the wall screen system's `version`
 * or the language changes: per frame it compares two values and allocates nothing.
 */
export class WallScreenView {
  private readonly holder = new THREE.Group();
  private readonly surfaces = new Map<string, ScreenSurface>();
  private surface: ScreenSurface | null = null;
  /** Version, language and screen of the last content-key check (`update`). */
  private lastGate = '';
  private readonly material = new THREE.MeshBasicMaterial({ toneMapped: false });
  private readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
  private entity: WorldEntity | null = null;
  private boundRoom: string | null = null;
  private since = Infinity;

  constructor(
    parent: THREE.Object3D,
    private readonly game: Game,
  ) {
    this.mesh.name = 'wall-screen-picture';
    this.holder.name = 'wall-screen';
    this.holder.add(this.mesh);
    this.holder.visible = false;
    parent.add(this.holder);
  }

  /** Entity id of the wall screen currently bound, or null when hidden / none in room. */
  get boundEntityId(): string | null {
    return this.entity?.id ?? null;
  }

  /** Whether the live wall screen mesh is currently visible. */
  get visible(): boolean {
    return this.holder.visible;
  }

  update(dt: number): void {
    const { world, language, state } = this.game;
    const playerRoom = state.player.roomId;
    if (this.entity && world.entity(this.entity.id) !== this.entity) this.lose();
    // Phase N11 (2026-12-14): bind to the wall screen in the player's current room, rebinding
    // immediately on every room switch (and hiding in rooms that have no wall screen).
    if (playerRoom !== this.boundRoom) {
      this.boundRoom = playerRoom;
      this.since = Infinity;
      if (!this.find()) {
        this.lose();
        this.since = 0;
        return;
      }
    }
    if (!this.entity) {
      this.since += dt;
      if (this.since < LOOK_S) return;
      this.since = 0;
      if (!this.find()) return;
    }
    const surface = this.surface;
    const entity = this.entity;
    if (!surface || !entity) return;
    // The content key (a JSON of what the screen shows) is built only when something it depends on
    // may have changed: the wall screen's version, the language, or the screen bound; not every
    // frame (lead review, N11 2026-12-14).
    const gate = `${this.game.wallScreen.version}\u0000${language}\u0000${entity.id}`;
    if (gate === this.lastGate) return;
    this.lastGate = gate;
    const key = `${language}\u0000${this.contentKey(entity)}`;
    if (surface.paintedKey === key) return;
    surface.paintedKey = key;
    this.draw(surface, entity);
    surface.texture.needsUpdate = true;
  }

  /**
   * One wall screen of a resident scene not painted yet (not the one shown now), painted ahead as
   * it would be shown and its texture returned for upload (`renderer.initTexture`); null when every
   * screen is painted. Walked into, its room then only shows it (painted again only if what it
   * shows has changed since): painted on entering, the Physics wing's screens took 1248×688 pixels
   * of text and an upload inside that frame (57–77 ms on the RTX 5070 laptop, the first Kinematics
   * visit; N11 wing entry, 2026-12-14). Called in idle time, one screen a call.
   */
  paintAhead(): THREE.Texture | null {
    const language = this.game.language;
    for (const entity of this.game.world.allEntities()) {
      if (!entity.item.tags.includes('wall-screen') || entity === this.entity) continue;
      const known = this.surfaces.get(entity.id);
      if (known && known.paintedKey !== null) continue;
      const [w, h] = entity.item.visual.size;
      const surface = this.ready(entity, w - 2 * BEZEL, h - 2 * BEZEL);
      if (!surface) continue;
      surface.paintedKey = `${language}\u0000${this.contentKey(entity)}`;
      this.draw(surface, entity);
      surface.texture.needsUpdate = true;
      return surface.texture;
    }
    return null;
  }

  dispose(): void {
    this.holder.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    for (const surface of this.surfaces.values()) surface.texture.dispose();
    this.surfaces.clear();
  }

  private lose(): void {
    this.entity = null;
    this.holder.visible = false;
    this.since = Infinity;
  }

  /**
   * The screen among the world's entities (an item tagged `wall-screen`): binds strictly to the
   * screen in the player's current room (`playerRoom`), falling back to the first one found only
   * when `playerRoom` is null (Phase N11, 2026-12-14).
   */
  private find(): boolean {
    const playerRoom = this.game.state.player.roomId;
    let fallback: WorldEntity | null = null;
    let picked: WorldEntity | null = null;
    for (const entity of this.game.world.allEntities()) {
      if (!entity.item.tags.includes('wall-screen')) continue;
      if (playerRoom !== null && entity.roomId === playerRoom) {
        picked = entity;
        break;
      }
      fallback ??= entity;
    }
    const entity = playerRoom !== null ? picked : fallback;
    if (!entity) return false;
    if (entity === this.entity) return true;
    const [w, h, d] = entity.item.visual.size;
    const [width, height] = [w - 2 * BEZEL, h - 2 * BEZEL];
    const surface = this.ready(entity, width, height);
    if (!surface) return false;
    this.entity = entity;
    this.surface = surface;
    if (this.material.map !== surface.texture) {
      this.material.map = surface.texture;
      this.material.needsUpdate = true;
    }
    this.mesh.scale.set(width, height, 1);
    this.mesh.position.set(0, 0, d / 2 + 0.002);
    const [x, y, z] = entity.pose.position;
    const [qx, qy, qz, qw] = entity.pose.rotation;
    this.holder.position.set(x, y, z);
    this.holder.quaternion.set(qx, qy, qz, qw);
    this.holder.visible = true;
    return true;
  }

  private ready(entity: WorldEntity, width: number, height: number): ScreenSurface | null {
    const cached = this.surfaces.get(entity.id);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * PX_PER_M);
    canvas.height = Math.round(height * PX_PER_M);
    const context = canvas.getContext('2d');
    if (!context) return null;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const surface = { canvas, context, texture, paintedKey: null };
    this.surfaces.set(entity.id, surface);
    return surface;
  }

  /**
   * Build a key from the state this room actually paints. The wall screen system has one global
   * version, so using it here would repaint a room when only another room's choice changed.
   */
  private contentKey(entity: WorldEntity): string {
    const { wallScreen } = this.game;
    const scene = this.game.content.scenes
      .all()
      .find((s) => s.kind === 'world' && s.rooms.includes(entity.roomId))?.id;
    const chosen = scene ? wallScreen.chosenIn(scene, entity.roomId) : wallScreen.chosen;
    const guide = scene && chosen ? wallScreen.guideOf(scene, chosen) : null;
    if (!guide || !scene) {
      const topics = scene ? wallScreen.topics(scene, entity.roomId) : [];
      return JSON.stringify([
        scene,
        topics.map(({ topic, guides, planned, isPlanned }) => [
          topic.id,
          guides.map((entry) => entry.definition.id),
          planned.map((entry) => entry.id),
          isPlanned,
        ]),
      ]);
    }
    const ticks = wallScreen.ticks(guide);
    return JSON.stringify([
      scene,
      chosen,
      wallScreen.guiding(guide.definition.id),
      guide.byHand,
      guide.room.id,
      guide.equipment.map((e) => [e.piece?.id, e.item?.id, e.count, e.shelf]),
      this.inStock(guide),
      guide.steps.map((step, index) => [step.id, step.optional, ticks[index] === true]),
    ]);
  }

  private draw(surface: ScreenSurface, entity: WorldEntity): void {
    const c = surface.context;
    const canvas = surface.canvas;
    const { texts: t, wallScreen } = this.game;
    const W = canvas.width;
    const H = canvas.height;
    const u = W / 100;
    c.fillStyle = SCREEN;
    c.fillRect(0, 0, W, H);
    c.textBaseline = 'alphabetic';
    const text = (
      s: string,
      x: number,
      y: number,
      px: number,
      color = INK,
      weight = 400,
      max = W - x - 2 * u,
    ) => {
      c.font = `${weight} ${px.toFixed(0)}px ${FONT}`;
      c.fillStyle = color;
      c.fillText(s, x, y, max);
    };
    const scene = this.game.content.scenes
      .all()
      .find((s) => s.kind === 'world' && s.rooms.includes(entity.roomId))?.id;
    const chosen = scene ? wallScreen.chosenIn(scene, entity.roomId) : wallScreen.chosen;
    const guide = scene && chosen ? wallScreen.guideOf(scene, chosen) : null;
    text(t.ui('wallScreen.title', 'Experiments'), 3 * u, 6 * u, 3.4 * u, ACCENT, 700);
    if (!guide || !scene) {
      const topics = scene ? wallScreen.topics(scene, entity.roomId) : [];
      text(
        t.ui('wallScreen.choose', 'Aim at the screen and press E to choose an experiment.'),
        3 * u,
        12 * u,
        2.4 * u,
        DIM,
      );
      const soon = t.ui('status.comingSoon', 'Coming soon');
      topics.forEach(({ topic, guides, isPlanned }, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const x = 3 * u + col * 32 * u;
        const y = 20 * u + row * 7 * u;
        c.fillStyle = isPlanned ? '#0f161f' : PANEL;
        c.fillRect(x - u, y - 4 * u, 30 * u, 6 * u);
        if (isPlanned) {
          text(`🔒 ${t.of(topic, 'name')}`, x, y, 2.2 * u, DIM, 500, 17 * u);
          text(soon, x + 18 * u, y, 1.8 * u, DIM, 500, 10 * u);
        } else {
          text(t.of(topic, 'name'), x, y, 2.4 * u, INK, 600, 22 * u);
          text(`${guides.length}`, x + 25 * u, y, 2.4 * u, ACCENT, 700);
        }
      });
      return;
    }
    this.drawGuide(c, guide, text, u, W, H);
  }

  private drawGuide(
    c: CanvasRenderingContext2D,
    guide: ExperimentGuide,
    text: (
      s: string,
      x: number,
      y: number,
      px: number,
      color?: string,
      weight?: number,
      max?: number,
    ) => void,
    u: number,
    W: number,
    H: number,
  ): void {
    const { texts: t, wallScreen } = this.game;
    text(t.of(guide.definition, 'name'), 3 * u, 11.5 * u, 3.2 * u, INK, 700);
    const where = guide.byHand
      ? t.ui('wallScreen.byHand', 'By hand — assembled from the cabinets')
      : t.ui('wallScreen.atDesk', 'At its desk — {room}', {
          room: t.of(guide.room, 'displayName'),
        });
    text(where, 3 * u, 15.5 * u, 2 * u, DIM);
    if (wallScreen.guiding(guide.definition.id)) {
      text(t.ui('wallScreen.guiding', 'Guide on'), W - 18 * u, 6 * u, 2.2 * u, DONE, 700);
    }
    // Equipment on the left, steps on the right.
    const mid = W * 0.42;
    text(t.ui('wallScreen.equipment', 'Equipment'), 3 * u, 21 * u, 2.2 * u, ACCENT, 700);
    let y = 25 * u;
    for (const e of guide.equipment) {
      if (y > H - 2 * u) break;
      const name = e.piece ? t.of(e.piece, 'label') : e.item ? t.of(e.item, 'displayName') : '';
      text(`${name} ×${e.count}`, 3 * u, y, 1.9 * u, INK, 400, mid - 16 * u);
      if (e.shelf) text(e.shelf, mid - 11 * u, y, 1.9 * u, ACCENT, 700);
      y += 3 * u;
    }
    const left = this.inStock(guide);
    if (left !== null && y < H - 2 * u) {
      text(
        t.ui('wallScreen.inStock', '{count} pieces on the shelves', { count: left }),
        3 * u,
        y + u,
        1.7 * u,
        DIM,
      );
    }
    text(t.ui('wallScreen.steps', 'Steps'), mid, 21 * u, 2.2 * u, ACCENT, 700);
    const ticks = wallScreen.ticks(guide);
    y = 25 * u;
    // Whole sentences, from the step before the one to do now: they do not all fit.
    const now = guide.steps.findIndex((_, i) => ticks[i] !== true);
    for (let i = Math.max(0, now - 1); i < guide.steps.length; i++) {
      const step = guide.steps[i]!;
      const done = ticks[i] === true;
      c.font = `400 ${(1.8 * u).toFixed(0)}px ${FONT}`;
      const instruction = t.of(step, 'instruction');
      const lines = wrap(
        c,
        step.optional
          ? `${t.ui('guide.optional', 'Optional — can be skipped')}: ${instruction}`
          : instruction,
        W - mid - 5 * u,
      );
      if (y + (lines.length - 1) * 2.3 * u > H - 2 * u) break;
      c.fillStyle = done ? DONE : PANEL;
      c.fillRect(mid, y - 1.6 * u, 1.6 * u, 1.6 * u);
      for (const line of lines) {
        text(line, mid + 2.6 * u, y, 1.8 * u, done ? DIM : INK);
        y += 2.3 * u;
      }
      y += 0.8 * u;
    }
  }

  /** How many of the guide's stocked pieces are on their shelves now (null: none is stocked). */
  private inStock(guide: ExperimentGuide): number | null {
    const { stock } = this.game;
    let n = 0;
    let any = false;
    for (const p of guide.room.placements) {
      if (p.params.station !== guide.station.id || typeof p.params.shelf !== 'string') continue;
      any = true;
      if (stock.isStored(`${guide.room.id}/${p.id}`)) n++;
    }
    return any ? n : null;
  }
}
