import type { Unsubscribe } from '../../core/EventBus';
import type { Logger } from '../../core/Logger';
import { describeError, type GameSystem } from '../../core/SystemRunner';
import type { Game } from '../../game/Game';
import type * as WorldRendererModule from './WorldRenderer';
import type { ExplainAnchor as ExplainAnchorPoint } from './explainFraming';
import type { StudioRect } from './studioView';
import type { Vec3 } from '../../core/math';
import { lowByDefault } from './qualityWatch';

/** What the host needs from the world renderer's own chunk. */
export type RendererModule = Pick<typeof WorldRendererModule, 'WorldRenderer'>;

/**
 * The renderer system the game boots with. three.js and the world renderer are in a chunk of
 * their own, downloaded before the first world scene is built (a world preparation, alongside
 * Rapier), never for the menu; a browser without WebGL 2 still stops at boot, at the systems
 * stage. Later world scenes reuse the loaded renderer; after a failed load the next one retries.
 */
export class RendererHost implements GameSystem {
  readonly id = 'renderer';
  private renderer: WorldRendererModule.WorldRenderer | null = null;

  /** The rooms not drawn now (world/dormancy.ts), for the debug panel: "—" before the renderer. */
  get roomsAsleep(): string {
    const rooms = this.renderer?.sleepingRooms;
    if (!rooms) return '—';
    const asleep = rooms.asleep.join(', ') || '—';
    return rooms.waking.length > 0 ? `${asleep} · waking ${rooms.waking.join(', ')}` : asleep;
  }
  /** The awake rooms hidden behind a shut door now (door-gated visibility), for the debug panel. */
  get roomsHidden(): string {
    return this.renderer?.hiddenRooms.join(', ') || '—';
  }
  /** Shadow maps drawn since the renderer began (shadowCache.ts), for the debug panel. */
  get shadowMaps(): string {
    const r = this.renderer;
    return r ? `${r.shadowMapsDrawn} · last: ${r.shadowCause}` : '—';
  }
  /** The lights-on show's developer stills (WorldRenderer.devShowStart): why not, before the renderer. */
  lightShowStart(): string {
    return this.renderer?.devShowStart() ?? 'no renderer yet';
  }
  lightShowFreeze(t: number | null): void {
    this.renderer?.devShowFreeze(t);
  }
  get lightShowTime(): number | null {
    return this.renderer?.devShowTime ?? null;
  }
  /** The open Explain view's labels on the screen (none before the renderer). */
  explainAnchors(width: number, height: number): readonly ExplainAnchorPoint[] {
    return this.renderer?.explainAnchors(width, height) ?? [];
  }

  // Phase N8a: the assembly view's close-up and the studio (inspect window, completed model).
  // Each does nothing before the renderer is loaded.

  /** The pointer's ray at (x, y) CSS px of the view through the close-up's camera; false: none. */
  assemblyRay(x: number, y: number, origin: Vec3, dir: Vec3): boolean {
    return this.renderer?.assemblyRay(x, y, origin, dir) ?? false;
  }
  /** A press at (x, y) CSS px of the view: the drag turns round the point under it. */
  assemblyGrab(x: number, y: number): void {
    this.renderer?.assemblyGrab(x, y);
  }
  assemblyOrbit(dx: number, dy: number): void {
    this.renderer?.assemblyOrbit(dx, dy);
  }
  assemblyPan(dx: number, dy: number): void {
    this.renderer?.assemblyPan(dx, dy);
  }
  /** Where the next action points on the model, CSS px of the view (owner's feedback 2026-12-04). */
  assemblyAnchor(out: [number, number]): boolean {
    return this.renderer?.assemblyAnchor(out) ?? false;
  }
  /** Whether an entity is drawn now (the close-up hides the room clear of the apparatus). */
  viewShown(entityId: string): boolean {
    return this.renderer?.viewShown(entityId) ?? false;
  }
  /** Nearer or farther towards the point under (x, y) CSS px of the view. */
  assemblyZoom(deltaY: number, x: number, y: number): void {
    this.renderer?.assemblyZoom(deltaY, x, y);
  }
  /** The apparatus drawn left of (x, of the half-width) or above (y, of the half-height) the middle. */
  assemblyShift(x: number, y: number): void {
    this.renderer?.assemblyShift(x, y);
  }
  /** Where a view wants the studio drawn (CSS px of the view), or nowhere. */
  studioRect(kind: 'inspect' | 'completed', rect: StudioRect | null): void {
    this.renderer?.studioRect(kind, rect);
  }
  studioGrab(x: number, y: number): void {
    this.renderer?.studioGrab(x, y);
  }
  studioOrbit(dx: number, dy: number): void {
    this.renderer?.studioOrbit(dx, dy);
  }
  studioZoom(deltaY: number, x: number, y: number): void {
    this.renderer?.studioZoom(deltaY, x, y);
  }
  studioPan(dx: number, dy: number): void {
    this.renderer?.studioPan(dx, dy);
  }
  private loading: Promise<void> | null = null;
  private disposed = false;
  private module: Promise<RendererModule> | null = null;
  private unregister: Unsubscribe | null = null;
  private readonly log: Logger;

  constructor(
    private readonly host: HTMLElement,
    private readonly game: Game,
    private readonly canvas: HTMLCanvasElement,
    private readonly importRenderer: () => Promise<RendererModule> = () =>
      import('./WorldRenderer'),
    /** WebGL 2 GPU name probed once at start (main.ts; N11, 2026-12-14), to avoid probing twice. */
    private readonly probedGpu?: string | null,
    /**
     * Whether a panel lies over the whole view (the laptop, the lab tablet, the wall screen): the
     * world behind it is drawn 20 times a second (WorldRenderer.update); all else goes on.
     */
    private readonly coversWorld?: () => boolean,
  ) {
    this.log = game.log.child('Renderer');
  }

  init(): void {
    const gpu = this.probedGpu === undefined ? webgl2Gpu() : this.probedGpu;
    if (gpu === null) throw new Error('WebGL is not available in this browser');
    // 2026-12-13 (N11): a software renderer or graphics built into the processor starts at Low from
    // the boot, as the world renderer would make it on the first world entry: the menu too (its
    // still picture, not the live scene and its city), and nothing heavy made ahead for it.
    const low = lowByDefault(gpu);
    if (low) this.game.preferGraphicsQuality('low', low);
    // Each world load: the renderer, then (under High) its chunk and surfaces.
    this.unregister = this.game.addWorldPreparation(() =>
      this.load().then(() => this.renderer?.highReady()),
    );
  }

  /**
   * Downloads the renderer and starts it on the page's canvas. Concurrent and repeated calls share
   * one load; after a failure the next call retries.
   */
  load(): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('The renderer has been disposed'));
    this.loading ??= this.start().catch((error: unknown) => {
      this.loading = null;
      this.log.error('3D view could not be loaded', error);
      const reason = describeError(error);
      throw new Error(
        this.game.texts.ui('renderer.loadFailed', '3D view could not be loaded: {reason}', {
          reason,
        }),
        { cause: error },
      );
    });
    return this.loading;
  }

  update(dt: number): void {
    this.renderer?.update(dt);
  }

  dispose(): void {
    this.disposed = true;
    this.unregister?.();
    this.unregister = null;
    this.renderer?.dispose();
    this.renderer = null;
  }

  /**
   * The renderer's chunk (three.js and the world renderer) downloaded and evaluated ahead of the
   * first world entry, from the menu (2026-12-13, N11 loading): no renderer is made, no WebGL
   * context taken. The entry's load reuses it; a failure is dropped here, and the load tries again.
   */
  fetchAhead(): Promise<void> {
    return this.chunk().then(
      () => undefined,
      () => undefined,
    );
  }

  /** The chunk's module, imported once; after a failure the next call imports it again. */
  private chunk(): Promise<RendererModule> {
    this.module ??= this.importRenderer().catch((error: unknown) => {
      this.module = null;
      throw error;
    });
    return this.module;
  }

  private async start(): Promise<void> {
    const { WorldRenderer } = await this.chunk();
    if (this.disposed) return; // the game shut down while the chunk was loading
    const renderer = new WorldRenderer(this.host, this.game, this.canvas, this.coversWorld);
    try {
      renderer.init();
    } catch (error) {
      renderer.dispose();
      throw error;
    }
    this.renderer = renderer;
  }
}

/** The context's renderer name, or '' (hidden, or the question refused: the default preset). */
function rendererName(context: WebGL2RenderingContext): string {
  try {
    const info = context.getExtension('WEBGL_debug_renderer_info');
    const value: unknown = info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

/**
 * WebGL 2 (what three.js needs), tried on a canvas outside the page and released at once: the
 * page's canvas gets its context, with the renderer's own settings, only when the renderer loads.
 * The GPU's name as it reports it ('' where the browser hides it), or null without WebGL 2.
 */
export function webgl2Gpu(): string | null {
  const context = document.createElement('canvas').getContext('webgl2');
  if (!context) return null;
  const name = rendererName(context);
  context.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}
