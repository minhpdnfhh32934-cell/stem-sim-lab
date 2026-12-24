import { useSettingsStore } from '@/app/settings/settingsStore';
import { PLAYBACK_SPEEDS, useWorkspaceStore, type PlaybackSpeed } from '@/app/workspaceStore';
import type { EngineInput } from '@/core/sim/engine';
import type { Frame } from '@/core/sim/runner';
import { forgetPractice } from '@/learn/practiceStore';
import { registerCacheRelease } from '@/perf/memory';
import { usePerfStore } from '@/perf/perfStore';
import { closeModule } from '@/modules/moduleStore';
import { applyAutoDefaults } from '@/physics/autoDefaults';
import { unusable } from '@/physics/common/scene-helpers';
import { lessonOf, loadScene } from '@/physics/registry';
import type { ParamSource, Params, PhysicsScene } from '@/physics/types';
import {
  DRIFT_WARN,
  withDrift,
  withIntervention,
  type ScienceCardData,
} from '@/science-card/types';
import { createSimulationHost, type SimulationHost } from '@/workers/host';
import { History } from './history';
import { runEntry, useRunLog } from './runLog';
import { useSimStore } from './simStore';

const UI_HZ = 10;

function closestSpeed(s: number): PlaybackSpeed {
  let best: PlaybackSpeed = 1;
  for (const o of PLAYBACK_SPEEDS)
    if (Math.abs(Math.log(o / s)) < Math.abs(Math.log(best / s))) best = o;
  return best;
}

function lerpState(prev: Float64Array, curr: Float64Array, alpha: number, out: Float64Array) {
  for (let i = 0; i < curr.length; i++) {
    const a = prev[i] ?? 0;
    out[i] = a + ((curr[i] ?? 0) - a) * alpha;
  }
}

export interface OpenOptions {
  params?: Params;
  sources?: Record<string, ParamSource>;
  problem?: { text: string; questions: string[] };
  /** The lesson whose row of simulations it was chosen from; omitted: the scene's own (#454). */
  lesson?: string;
  /** Takes the inputs the learner left in it, if its lesson has stayed open since, over these. */
  resume?: boolean;
}

/**
 * Owns the running physics simulation: the worker host, the recorded history and the
 * interpolated render state. React components read coarse state from `useSimStore`
 * and the canvas reads `renderState` every frame.
 */
class SimRuntime {
  private host: SimulationHost | null = null;
  private unsubscribers: (() => void)[] = [];
  private openSeq = 0;
  private runSeq = 0;
  private restarts = 0;
  private runTouched = false;
  readonly history = new History();
  latest: Frame | null = null;
  renderState: Float64Array | null = null;
  /** The moment `renderState` shows: always read the two together. */
  renderTime = 0;
  private lastUi = 0;
  /** Steps pressed and not asked for yet (the engine may still be loading). */
  private stepping = 0;
  /** Whether the engine of the open topic has loaded. */
  private ready = false;
  /**
   * The frame shown when the learner paused. A frame requested just before the pause still comes
   * back advanced (one request is in flight to the worker): it is not shown and the engine goes
   * back to this frame, so the time stays where "Tạm dừng" was pressed (#205: it moved one step).
   */
  private pausedAt: Frame | null = null;
  /**
   * Whether the screen is still owed a frame (#402: battery). While paused, `tick` asks the worker
   * for nothing once a paused frame (no step) has been shown, until something changes again.
   */
  private needsFrame = true;
  /** Wakes so far, and how many had come when the engine was last asked for a frame. */
  private wakes = 0;
  private askedAt = 0;
  private readonly wakeListeners = new Set<() => void>();
  /** The inputs left in each simulation of the open lesson's row (#454), in memory only. */
  private readonly left = new Map<string, OpenOptions>();

  get scene(): PhysicsScene | null {
    return useSimStore.getState().scene;
  }

  /**
   * Changes with every `open` and explicit `reset`, not with the restart a parameter change makes
   * (a drag through parameters): a drag ends, or restores play, only in the run it started in.
   */
  get runId(): number {
    return this.runSeq;
  }

  /** Also changes when a parameter starts the run over: the engine then has no drag any more. */
  get restartId(): number {
    return this.restarts;
  }

  get wasTouched(): boolean {
    return this.runTouched;
  }

  /** Opens a topic with its defaults (optionally overridden by a problem / the user). */
  async open(topicId: string, opts: OpenOptions = {}): Promise<void> {
    const seq = ++this.openSeq;
    this.runSeq++;
    closeModule();
    const lesson = opts.lesson ?? lessonOf(topicId);
    const was = useSimStore.getState();
    // Closing leaves no lesson, so what was left before it is forgotten here too; so it is when a
    // file, a problem or the library opens a simulation of the same lesson.
    if (was.lesson !== lesson) forgetPractice();
    if (was.lesson !== lesson || !opts.resume) this.left.clear();
    else if (was.scene) {
      // A problem stays as it was confirmed. Without one, what nobody set takes its default again
      // (a challenge's set-up, a new g in Settings).
      const set = Object.entries(was.sources).filter(
        ([, s]) => was.problem !== null || s !== 'default',
      );
      this.left.set(was.scene.id, {
        params: Object.fromEntries(set.map(([k]) => [k, was.params[k] ?? NaN])),
        sources: Object.fromEntries(set),
        ...(was.problem ? { problem: was.problem } : {}),
      });
    }
    const kept = opts.resume ? this.left.get(topicId) : undefined;
    const start: OpenOptions = {
      ...opts,
      ...kept,
      params: { ...opts.params, ...kept?.params },
      sources: { ...opts.sources, ...kept?.sources },
    };
    this.close();
    this.runTouched = false; // after the run log has read it
    useSimStore.setState({ loading: true, error: null, requested: topicId, lesson });
    usePerfStore.setState({ degraded: false, coarse: false });
    try {
      const scene = await loadScene(topicId);
      if (seq !== this.openSeq) return;
      const params: Params = { ...scene.defaults };
      const sources: Record<string, ParamSource> = {};
      for (const k of Object.keys(params)) sources[k] = 'default';
      if (scene.usesGravity) {
        params.g = useSettingsStore.getState().defaultGravity;
        // Also for a scene whose own defaults leave g out: the Science Card must name it.
        sources.g = 'default';
      }
      // Only parameters the scene knows (a project file or problem cannot add others).
      const known = new Set([...Object.keys(params), ...scene.params.map((d) => d.key)]);
      // Nor a value it cannot take (g = 0, a negative height): the default stays, marked as one.
      const given: Params = { ...params, ...start.params };
      for (const d of scene.params) {
        if (d.when?.(given) !== false && unusable(d, given[d.key] ?? NaN)) known.delete(d.key);
      }
      for (const [k, v] of Object.entries(start.params ?? {})) {
        if (known.has(k) && Number.isFinite(v)) params[k] = v;
      }
      for (const [k, v] of Object.entries(start.sources ?? {})) {
        if (known.has(k)) sources[k] = v;
      }
      Object.assign(params, applyAutoDefaults(scene, params, sources));
      // The lesson's own speed, or none: the previous lesson's own speed does not follow the
      // learner into this one (a speed the learner chose does).
      const ownSpeed = scene.suggestedSpeed?.(params);
      const suggestedSpeed = ownSpeed === undefined ? null : closestSpeed(ownSpeed);
      const ws = useWorkspaceStore.getState();
      useWorkspaceStore.setState({
        suggestedSpeed,
        speed: suggestedSpeed ?? (ws.speed === ws.suggestedSpeed ? 1 : ws.speed),
      });
      useSimStore.setState({
        scene,
        params,
        sources,
        loading: false,
        intervened: false,
        energyDrift: 0,
        finished: false,
        start: 0,
        duration: 0,
        scrubTime: null,
        selected: null,
        problem: start.problem ?? null,
        validation: scene.validate?.(params) ?? [],
        lastChangeOrigin: 'system',
        fitRequest: useSimStore.getState().fitRequest + 1,
      });
      useWorkspaceStore.setState({ hasSimulation: true, playing: false, simTime: 0 });
      await this.startEngine();
      if (seq !== this.openSeq) return;
      this.updateCard();
    } catch (e) {
      // Another topic was opened meanwhile: this failure is not that one's.
      if (seq !== this.openSeq) return;
      console.error(e);
      useSimStore.setState({ loading: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  private engineParams(): Params {
    const { scene, params } = useSimStore.getState();
    return scene?.engineParams?.(params) ?? params;
  }

  private async startEngine(): Promise<void> {
    const scene = this.scene;
    if (!scene) return;
    const host = createSimulationHost();
    this.host = host;
    this.unsubscribers.push(
      host.onFrame((f) => {
        this.onFrame(f);
      }),
      host.onError((err) => {
        useWorkspaceStore.setState({ playing: false });
        useSimStore.setState({
          error: err.code === 'nonFinite' ? 'nonFinite' : 'message' in err ? err.message : 'error',
        });
      }),
    );
    const restarts = this.restarts;
    const info = await host.load(scene.engineId, this.engineParams());
    // Another topic was opened meanwhile: this run is not the one on the screen.
    if (this.host !== host) return;
    // A value changed while the engine loaded found no run to start over.
    if (this.restarts !== restarts) host.reset(this.engineParams());
    this.history.clear();
    this.history.setWindowed(scene.endless === true);
    this.renderState = new Float64Array(info.stateSize);
    this.renderTime = 0;
    this.ready = true;
    // Prime the first frame so the scene is drawn before playing.
    this.wake();
    this.ask(host, 0, 1, true);
  }

  /** True while the animation loops must call `tick`: playing, or a frame still owed. */
  get awake(): boolean {
    return this.host !== null && (this.needsFrame || useWorkspaceStore.getState().playing);
  }

  /** Calls `cb` when the loops must run again or a new frame came (a paused view redraws). */
  onWake(cb: () => void): () => void {
    this.wakeListeners.add(cb);
    return () => {
      this.wakeListeners.delete(cb);
    };
  }

  /** Something changed: the engine owes the screen a frame again. */
  wake(): void {
    this.needsFrame = true;
    this.wakes++;
    this.notify();
  }

  private notify(): void {
    for (const cb of this.wakeListeners) cb();
  }

  /** How many opens and shutdowns so far: a caller can tell whether its own open is the last. */
  get openCount(): number {
    return this.openSeq;
  }

  /** Closes the simulation and cancels an `open` still in progress. */
  shutdown(): void {
    this.openSeq++;
    useSimStore.setState({ loading: false, error: null });
    this.close();
    this.runTouched = false;
    // The lesson's own speed leaves with it (library, a module, Studio); a speed the learner
    // chose stays. Not in close(): open() calls it before comparing with the old lesson's speed.
    const ws = useWorkspaceStore.getState();
    useWorkspaceStore.setState({
      suggestedSpeed: null,
      speed: ws.speed === ws.suggestedSpeed ? 1 : ws.speed,
    });
  }

  close(): void {
    for (const u of this.unsubscribers) u();
    this.unsubscribers = [];
    this.host?.dispose();
    this.host = null;
    this.ready = false;
    this.stepping = 0;
    this.latest = null;
    this.pausedAt = null;
    this.renderState = null;
    this.renderTime = 0;
    this.history.clear();
    useWorkspaceStore.setState({
      hasSimulation: false,
      playing: false,
      simTime: 0,
      scienceCard: null,
    });
    useSimStore.setState({ scene: null, requested: null, lesson: null, params: {}, sources: {} });
  }

  private onFrame(f: Frame): void {
    const paused = this.pausedAt;
    if (paused && f.stats.steps > 0 && !useWorkspaceStore.getState().playing) {
      this.host?.seek(paused.curr, paused.t);
      this.wake();
      return;
    }
    this.latest = f;
    // A frame that arrives while the learner replays a moment keeps the replayed picture and time.
    const replaying = useSimStore.getState().scrubTime !== null;
    if (!replaying) {
      const out = this.renderState ?? new Float64Array(f.curr.length);
      lerpState(f.prev, f.curr, f.alpha, out);
      this.renderState = out;
      this.renderTime = f.renderTime;
    }
    // The speed this frame really ran at: 1 for a Step, the reached speed when throttled, 0 paused
    // (ignored), never the speed chosen in the toolbar.
    this.history.setTimeScale(f.stats.effectiveSpeed);
    for (const s of f.between ?? []) this.history.push(s.t, s.state);
    this.history.push(f.t, f.curr, f.stats.finished);

    const store = useSimStore.getState();
    const now = performance.now();
    const intervenedChanged = f.stats.intervened !== store.intervened;
    // One significant digit: the card changes when the shown number does, not every frame.
    const drift = f.stats.maxRelDrift > DRIFT_WARN ? Number(f.stats.maxRelDrift.toPrecision(1)) : 0;
    const driftChanged = drift !== store.energyDrift;
    if (f.stats.finished && useWorkspaceStore.getState().playing) {
      useWorkspaceStore.setState({ playing: false });
    }
    // A paused frame without a step is the last one owed: always shown in full, then `tick` sleeps.
    const settled = f.stats.steps === 0 && !useWorkspaceStore.getState().playing;
    if (
      settled ||
      now - this.lastUi > 1000 / UI_HZ ||
      intervenedChanged ||
      driftChanged ||
      f.stats.finished !== store.finished
    ) {
      this.lastUi = now;
      useSimStore.setState({
        intervened: f.stats.intervened,
        energyDrift: drift,
        finished: f.stats.finished,
        start: this.history.start,
        duration: this.history.duration,
        dataVersion: store.dataVersion + 1,
        tick: store.tick + 1,
      });
      if (!replaying) useWorkspaceStore.setState({ simTime: f.t });
      const speed = useWorkspaceStore.getState().speed;
      const perf = usePerfStore.getState();
      if (useWorkspaceStore.getState().playing && f.stats.steps > 0) {
        perf.setTimeScale(Math.min(1, f.stats.effectiveSpeed / speed));
      } else if (!useWorkspaceStore.getState().playing && perf.timeScale !== 1) {
        // Slow motion only describes a running simulation.
        perf.setTimeScale(1);
      }
      if (intervenedChanged || driftChanged) this.updateCard();
    }
    // Only a paused frame asked for after the last wake settles the run: the worker answers late, so
    // an older one misses a Step or an input sent since, and a Step still owes a paused frame.
    this.needsFrame = !settled || this.askedAt !== this.wakes;
    this.notify();
  }

  /** Called once per animation frame by the stage canvas. */
  tick(frameSeconds: number): void {
    const host = this.host;
    if (!host) return;
    const { playing, speed } = useWorkspaceStore.getState();
    const { scrubTime } = useSimStore.getState();
    if (scrubTime !== null && !playing) {
      const s = this.replayState(scrubTime);
      if (s) {
        this.renderState = s;
        this.renderTime = scrubTime;
      }
      // A replayed moment comes from the history: nothing to ask the engine.
      this.needsFrame = false;
      return;
    }
    // Nothing answers before the engine has loaded: a Step pressed then waits for it.
    if (!this.ready) return;
    if (this.stepping > 0) {
      this.ask(host, 0, 1, false, this.stepping);
      this.stepping = 0;
      return;
    }
    if (!playing && !this.needsFrame) return;
    this.ask(host, frameSeconds, speed, !playing);
  }

  private ask(
    host: SimulationHost,
    frameSeconds: number,
    speed: number,
    paused: boolean,
    steps = 0,
  ): void {
    this.askedAt = this.wakes;
    host.requestFrame(frameSeconds, speed, paused, steps);
  }

  togglePlay(): void {
    const ws = useWorkspaceStore.getState();
    if (!ws.hasSimulation) return;
    if (ws.playing) {
      // The shown time lags the engine by up to one UI update (100 ms): settle it now, so the
      // pause is announced once, with the time it really stopped at.
      // With no sample yet, `latest` is still the previous run's: nothing of this one was shown.
      const shown = this.history.length > 0 ? this.latest : null;
      useWorkspaceStore.setState({ playing: false, simTime: shown?.t ?? ws.simTime });
      this.pausedAt = shown;
      this.stepping = 0;
      // Play still on its way must not move the run, not even behind a Step pressed next.
      if (shown) this.host?.hold(shown.curr, shown.t);
      else this.restart();
      return;
    }
    this.pausedAt = null;
    const sim = useSimStore.getState();
    if (sim.validation.length > 0) return;
    if (sim.scrubTime !== null) this.resumeFromScrub();
    else if (sim.finished) this.reset();
    useWorkspaceStore.setState({ playing: true });
  }

  private resumeFromScrub(): void {
    const t = useSimStore.getState().scrubTime;
    if (t === null || !this.host) return;
    // From the last state the engine really had: a replayed moment between two samples (or a
    // closed form between two engine steps) may sit just short of an edge, or mid-way through a
    // push, where the engine never was.
    const i = Math.max(0, this.history.indexAt(t));
    const state = this.history.states[i];
    const at = this.history.times[i];
    if (state && at !== undefined) {
      this.pausedAt = null;
      this.renderState = Float64Array.from(state);
      this.renderTime = at;
      this.host.seek(this.renderState, at);
      this.history.truncateAfter(at);
      // The run is here now: a Pause before the engine answers must not go back to the old end.
      if (this.latest) {
        const stats = { ...this.latest.stats, steps: 0, finished: false };
        this.latest = { t: at, renderTime: at, alpha: 1, prev: state, curr: state, stats };
      }
      useWorkspaceStore.setState({ simTime: at });
      this.wake();
    }
    useSimStore.setState({ scrubTime: null, finished: false });
  }

  step(): void {
    const ws = useWorkspaceStore.getState();
    if (!ws.hasSimulation || useSimStore.getState().validation.length > 0) return;
    if (useSimStore.getState().scrubTime !== null) this.resumeFromScrub();
    // Stops as Pause does: play still on its way would run on, behind the step or added to it.
    if (ws.playing) this.togglePlay();
    this.pausedAt = null;
    this.stepping++;
    this.wake();
  }

  /** Reset (button, R), undo / redo, Play after the end: a new run for a drag in progress. */
  reset(): void {
    this.runSeq++;
    this.restart();
  }

  private restart(): void {
    this.restarts++;
    this.stepping = 0;
    if (!this.host) {
      this.runTouched = false;
      return;
    }
    this.pausedAt = null;
    this.host.reset(this.engineParams());
    this.history.clear();
    useSimStore.setState({
      intervened: false,
      energyDrift: 0,
      finished: false,
      start: 0,
      duration: 0,
      scrubTime: null,
      dataVersion: useSimStore.getState().dataVersion + 1,
    });
    usePerfStore.getState().setTimeScale(1);
    useWorkspaceStore.setState({ playing: false, simTime: 0 });
    // After the run log has read them: the last frame of the old run says nothing about the new one.
    this.runTouched = false;
    this.latest = null;
    this.wake();
    this.ask(this.host, 0, 1, true);
    this.updateCard();
  }

  /** A replayed moment: exact where the scene has a closed form and nobody touched the run. */
  private replayState(t: number): Float64Array | null {
    const { scene, intervened } = useSimStore.getState();
    return scene?.exactState && !intervened
      ? scene.exactState(this.engineParams(), t)
      : this.history.stateAt(t);
  }

  scrub(t: number): void {
    const { start, duration } = this.history;
    const at = Math.max(start, Math.min(duration, t));
    // A Step not asked for yet was one from the moment left.
    this.stepping = 0;
    // Set before the stores change: a 3D view reads it when the shown time changes.
    this.renderState = this.replayState(at) ?? this.renderState;
    this.renderTime = at;
    // First: the stopwatch must know this is a look back, not a run that starts again.
    useSimStore.setState({ scrubTime: at });
    useWorkspaceStore.setState({ playing: false, simTime: at });
  }

  /** Changes a parameter. Live-editable params apply mid-run (as an intervention). */
  setParam(
    key: string,
    value: number,
    source: ParamSource = 'user',
    origin: 'learner' | 'observe' = 'learner',
  ): void {
    this.setParams({ [key]: value }, source, true, origin);
  }

  /**
   * Changes several parameters at once (a dragged source: `BodyDef.dragTo`). `fit: false` keeps
   * the camera where it is, so the dragged body stays under the pointer.
   */
  setParams(
    values: Params,
    source: ParamSource = 'user',
    fit = true,
    origin: 'learner' | 'observe' = 'learner',
  ): void {
    const sim = useSimStore.getState();
    const scene = sim.scene;
    if (!scene) return;
    const keys = Object.keys(values);
    if (keys.length === 0) return;
    const sources = { ...sim.sources };
    for (const k of keys) sources[k] = source;
    const params = applyAutoDefaults(scene, { ...sim.params, ...values }, sources);
    const live = keys.every((k) => scene.params.find((d) => d.key === k)?.live);
    // With no sample yet, `latest` is still the previous run's.
    const running = this.history.length > 0 && (this.latest?.t ?? 0) > 0 && !sim.finished;
    useSimStore.setState({
      params,
      sources,
      validation: scene.validate?.(params) ?? [],
      lastChangeOrigin: origin,
    });
    if (running && live && (scene.validate?.(params) ?? []).length === 0) {
      if (origin === 'learner') this.runTouched = true;
      const ep = scene.engineParams?.(params) ?? params;
      for (const k of keys)
        this.host?.input({ kind: 'setParam', name: k, value: ep[k] ?? values[k] ?? 0 });
      this.wake();
      this.updateCard();
    } else {
      this.restart();
      if (fit) useSimStore.setState({ fitRequest: useSimStore.getState().fitRequest + 1 });
    }
  }

  /** Replaces all parameters at once (undo/redo) and restarts from t = 0. */
  applyParams(
    params: Params,
    sources: Record<string, ParamSource>,
    origin: 'learner' | 'observe' | 'system' = 'system',
  ): void {
    const scene = this.scene;
    if (!scene) return;
    useSimStore.setState({
      params,
      sources,
      validation: scene.validate?.(params) ?? [],
      lastChangeOrigin: origin,
    });
    this.reset();
    useSimStore.setState({ fitRequest: useSimStore.getState().fitRequest + 1 });
  }

  input(msg: EngineInput): void {
    if (useSimStore.getState().scrubTime !== null) this.resumeFromScrub();
    if (msg.kind === 'dragStart') this.runTouched = true;
    this.host?.input(msg);
    this.wake();
    if (msg.kind === 'dragStart') useSimStore.setState({ finished: false });
  }

  /** Science Card for the current scene, params and intervention state. */
  currentCard(): ScienceCardData | null {
    const { scene, params, sources, intervened, energyDrift } = useSimStore.getState();
    if (!scene || (scene.validate?.(params) ?? []).length > 0) return null;
    const card = withDrift(withIntervention(scene.scienceCard(params), intervened), energyDrift);
    const defaults = scene.params.filter((d) => sources[d.key] === 'default' && d.key === 'g');
    if (defaults.length > 0 && params.g !== undefined) {
      card.assumptions = [
        ...card.assumptions,
        {
          vi: `g = ${String(params.g).replace('.', ',')} m/s² là giá trị mặc định (đề bài không cho).`,
          en: `g = ${params.g} m/s² is a default value (not given in the problem).`,
        },
      ];
    }
    return card;
  }

  private updateCard(): void {
    useWorkspaceStore.setState({ scienceCard: this.currentCard() });
  }
}

export const sim = new SimRuntime();

// Playing or pausing, from wherever: the loops run again (a pause still owes its last frame).
useWorkspaceStore.subscribe((s, prev) => {
  if (s.playing !== prev.playing) sim.wake();
});

// "Sổ ghi" (#195): every stop of a run (its end, a pause, a scrub, a reset, leaving the topic)
// adds a row with the lesson's own answers. The last frame says whether the mouse changed the run:
// a reset clears the store's flag before it stops the run.
useWorkspaceStore.subscribe((s, prev) => {
  if (!prev.playing || s.playing) return;
  const { scene, params, sources, intervened } = useSimStore.getState();
  if (!scene) return;
  const touched = intervened || sim.wasTouched || (sim.latest?.stats.intervened ?? false);
  const { locale } = useSettingsStore.getState();
  useRunLog.getState().add(scene.id, runEntry(scene, params, sources, touched, locale, Date.now()));
});

// Under memory pressure the recorded run keeps every other sample (graph resolution only;
// the simulation itself is not affected).
registerCacheRelease(() => {
  sim.history.decimate();
});
