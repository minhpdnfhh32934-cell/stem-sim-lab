import * as THREE from 'three';
import type { Game } from '../../game/Game';
import type { ExperimentSession } from '../../simulation/ExperimentSession';
import { simulatedKey, simulatedParameters, stateText } from '../../gameplay/tablet/tabletRules';
import { formatQuantity } from '../ui/dom';
import { extent } from '../ui/plot';
import { graphFor } from '../ui/results';

/** The screen's canvas width (px); its height follows the screen's shape. */
const SCREEN_PX = 512;
/** The bezel round the screen (m). */
const BEZEL_M = 0.01;
/** The screen is drawn again at most this often (s), and only when what it shows changed. */
const REDRAW_S = 0.2;
/** At most this many points of the live graph are drawn (the run's own samples, every n-th). */
const GRAPH_POINTS = 160;
const FONT = "'Segoe UI', system-ui, sans-serif";

/**
 * The held lab tablet's screen (Phase N2): a canvas texture on the face of the tablet in the
 * hands — the station it is connected to, its state, a small live graph of the run in progress
 * from the run's own samples (the results panel's mapping, `graphFor`), its latest value, and a
 * "simulated" line while a simulated setting is not the real lab's. Upright for the eye (turned
 * half round when the tablet is held the other way). Drawn a few times a second at most, only when
 * something shown changed; nothing is allocated in a frame that does not draw.
 */
export class TabletView {
  private readonly material = new THREE.MeshBasicMaterial({ toneMapped: false });
  private screen: THREE.Mesh | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private texture: THREE.CanvasTexture | null = null;
  private readonly eye = new THREE.Vector3();
  private wait = 0;
  // What the screen shows now: drawn again when one of them changes.
  private drawnStation: string | null | undefined = undefined;
  private drawnLanguage = '';
  private drawnState = '';
  private drawnRun: string | null = null;
  private drawnCount = -1;
  private drawnSimulated = 0;
  private session: ExperimentSession | null = null;

  constructor(private readonly game: Game) {}

  /** Each frame, with the camera and the held tablet's drawn group (null when none is held). */
  update(dt: number, camera: THREE.Camera, held: THREE.Object3D | null): void {
    const tablet = this.game.tablet.holding;
    if (!tablet || !held) {
      this.screen?.removeFromParent();
      return;
    }
    const screen = this.screen ?? this.build(tablet.item.visual.size);
    if (screen.parent !== held) {
      held.add(screen);
      this.drawnStation = undefined; // another tablet, or taken up again: draw it now
    }
    // Upright for the eye: the canvas's top is the tablet's far edge from where it is looked at.
    this.eye.copy(camera.position);
    held.worldToLocal(this.eye);
    screen.rotation.y = this.eye.z < 0 ? Math.PI : 0;
    this.wait -= dt;
    if (this.wait > 0 || !this.changed()) return;
    this.wait = REDRAW_S;
    this.draw();
  }

  dispose(): void {
    this.screen?.removeFromParent();
    this.screen?.geometry.dispose();
    this.material.dispose();
    this.texture?.dispose();
  }

  private build(size: readonly [number, number, number]): THREE.Mesh {
    const [w, h, d] = size;
    const sw = Math.max(0.01, w - 2 * BEZEL_M);
    const sd = Math.max(0.01, d - 2 * BEZEL_M);
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCREEN_PX;
    this.canvas.height = Math.round((SCREEN_PX * sd) / sw);
    this.context = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.material.map = this.texture;
    // Face up on the tablet's top (+y), the canvas's top towards its far edge (−z).
    const geometry = new THREE.PlaneGeometry(sw, sd).rotateX(-Math.PI / 2);
    geometry.translate(0, h / 2 + 0.0005, 0);
    const screen = new THREE.Mesh(geometry, this.material);
    screen.name = 'tablet-screen';
    this.screen = screen;
    return screen;
  }

  /** Whether anything the screen shows changed since it was drawn (no allocation). */
  private changed(): boolean {
    const id = this.game.tablet.connectedId;
    if (id !== this.drawnStation || this.game.language !== this.drawnLanguage) return true;
    const session = this.session;
    if (!session) return false;
    const run = session.run;
    return (
      session.state !== this.drawnState ||
      (run?.runId ?? null) !== this.drawnRun ||
      (run?.sampleCount ?? -1) !== this.drawnCount ||
      simulatedKey(session.definition, session.parameters) !== this.drawnSimulated
    );
  }

  private draw(): void {
    const c = this.context;
    const canvas = this.canvas;
    if (!c || !canvas) return;
    const t = this.game.texts;
    const view = this.game.tablet.connected();
    const session = view?.session ?? null;
    const run = session?.run ?? null;
    this.session = session;
    this.drawnStation = this.game.tablet.connectedId;
    this.drawnLanguage = this.game.language;
    this.drawnState = session?.state ?? '';
    this.drawnRun = run?.runId ?? null;
    this.drawnCount = run?.sampleCount ?? -1;
    this.drawnSimulated = session ? simulatedKey(session.definition, session.parameters) : 0;

    const { width: w, height: h } = canvas;
    const u = w / 100;
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0d2233');
    sky.addColorStop(1, '#050c14');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    c.textBaseline = 'middle';
    // The bar: SimLab, and what it is connected to.
    c.fillStyle = '#4fb3d9';
    c.font = `700 ${4.6 * u}px ${FONT}`;
    c.textAlign = 'left';
    c.fillText('SimLab', 4 * u, 6 * u);
    c.fillStyle = '#eef4fa';
    c.textAlign = 'right';
    c.font = `600 ${4.2 * u}px ${FONT}`;
    c.fillText(
      view ? t.of(view.definition, 'name') : t.ui('tablet.screenIdle', 'Not connected'),
      96 * u,
      6 * u,
      70 * u,
    );
    c.fillStyle = 'rgba(238,244,250,0.12)';
    c.fillRect(0, 11 * u, w, 0.4 * u);
    const foot = h - 5 * u;
    if (!view || !session) {
      c.fillStyle = 'rgba(238,244,250,0.75)';
      c.textAlign = 'center';
      c.font = `${4.4 * u}px ${FONT}`;
      c.fillText(t.ui('tablet.screenOpen', 'E: open and connect'), w / 2, h / 2);
      this.hints(c, w, foot, u);
      if (this.texture) this.texture.needsUpdate = true;
      return;
    }
    // The state, and a simulated setting that is not the real lab's.
    c.textAlign = 'left';
    c.font = `${3.8 * u}px ${FONT}`;
    c.fillStyle = session.state === 'running' ? '#7bd88f' : 'rgba(238,244,250,0.7)';
    c.fillText(stateText(session.state, t), 4 * u, 16 * u);
    const off = simulatedParameters(view.definition).find(
      (p) => session.parameters[p.id] !== p.default,
    );
    if (off) {
      c.fillStyle = '#ecd2b4';
      c.textAlign = 'right';
      c.fillText(
        `${t.ui('tablet.simulated', 'Simulated')}: ${off.symbol ?? off.id} = ${formatQuantity(session.parameters[off.id] ?? off.default, off.unit, t)}`,
        96 * u,
        16 * u,
      );
    }
    // The live graph: the run's own samples, as the results panel maps them.
    const definition = view.definition;
    const spec = definition.graphs.find((g) => g.id === definition.monitor) ?? definition.graphs[0];
    const top = 21 * u;
    const bottom = foot - 7 * u;
    c.strokeStyle = 'rgba(238,244,250,0.15)';
    c.lineWidth = 0.3 * u;
    c.strokeRect(4 * u, top, 92 * u, bottom - top);
    const data = run && spec && run.sampleCount > 0 ? graphFor(definition, run, spec, t) : null;
    const series = data?.y[0];
    if (data && series) {
      const [x0, x1] = extent(data.x.values, data.count);
      const [y0, y1] = extent(series.values, data.count);
      const sx = (x: number) => 5 * u + ((x - x0) / (x1 - x0 || 1)) * 90 * u;
      const sy = (y: number) => bottom - u - ((y - y0) / (y1 - y0 || 1)) * (bottom - top - 2 * u);
      const stride = Math.max(1, Math.ceil(data.count / GRAPH_POINTS));
      c.strokeStyle = '#4fb3d9';
      c.lineWidth = 0.7 * u;
      c.beginPath();
      let started = false;
      for (let k = 0; k < data.count; k += stride) {
        const x = data.x.values[k] ?? Number.NaN;
        const y = series.values[k] ?? Number.NaN;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (started) c.lineTo(sx(x), sy(y));
        else c.moveTo(sx(x), sy(y));
        started = true;
      }
      c.stroke();
      const last = series.values[data.count - 1];
      c.fillStyle = '#eef4fa';
      c.textAlign = 'left';
      c.font = `600 ${4.4 * u}px ${FONT}`;
      if (last !== undefined && Number.isFinite(last)) {
        c.fillText(`${series.label} = ${formatQuantity(last, series.unit, t)}`, 6 * u, top + 5 * u);
      }
    } else {
      c.fillStyle = 'rgba(238,244,250,0.55)';
      c.textAlign = 'center';
      c.font = `${3.8 * u}px ${FONT}`;
      c.fillText(t.ui('tablet.screenNoRun', 'No run yet'), w / 2, (top + bottom) / 2);
    }
    this.hints(c, w, foot, u);
    if (this.texture) this.texture.needsUpdate = true;
  }

  private hints(c: CanvasRenderingContext2D, w: number, y: number, u: number): void {
    c.fillStyle = 'rgba(238,244,250,0.55)';
    c.textAlign = 'center';
    c.font = `${3.4 * u}px ${FONT}`;
    c.fillText(
      this.game.texts.ui('tablet.screenKeys', 'E open · G set down · Q put away'),
      w / 2,
      y,
    );
  }
}
