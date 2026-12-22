import { Disposables } from '../../core/EventBus';
import type { Vec3 } from '../../core/math';
import type { GameSystem } from '../../core/SystemRunner';
import type { Game } from '../../game/Game';
import { AUDIO_BUSES, type AudioBus } from '../../persistence/settings';
import rawBank from '../../content/sounds.json';
import { type Bank, parseBank, type Sound } from './bank';
import { type SoundOut, SoundCues } from './cues';
import { Music } from './music';
import { RoomReverb } from './roomReverb';
import { impulseResponse, renderSynth } from './synth';
import { SynthAhead, type SynthWorker } from './synthAhead';

export { SoundSettings } from './SoundSettings';

/** Most sounds at once; past it a new one is left out (a pour of clinks never floods). */
const MAX_VOICES = 32;
/** How long (s) one room's air fades into the next's. */
const FADE_S = 1.2;
/** The share of a sound in the world sent to the room's reverb. */
const REVERB_SEND = 0.22;

/** The muffle's cut-off (Hz) when the player is not stunned: open. */
const MUFFLE_OFF_HZ = 20000;

/**
 * The game's sound (Phase S), on the Web Audio API: the only code that makes any. The sound bank
 * (`content/sounds.json`) says what each sound is; `SoundCues` says when and where. Mixer: five
 * buses (master, music, effects, room, interface) at the settings' volumes; sounds of the world
 * are heard from where they are (HRTF) and in the room's reverb; the room's air loops and fades
 * into the next room's; the music (music.ts) plays the menu's mood on the menu and the labs' in
 * the world, through a pause too. Starts at the player's first click or key (browsers allow no
 * sound before one); the world's sounds stop while the game is paused, all of it while the window
 * is hidden. Per frame only the listener follows the eye (and the music writes a bar ahead now
 * and then).
 */
export class AudioView implements GameSystem, SoundOut {
  readonly id = 'audio-engine';
  private readonly bank: Bank | null;
  private readonly sounds = new Map<string, Sound>();
  private readonly cues: SoundCues | null;
  private readonly subscriptions = new Disposables();
  private ctx: AudioContext | null = null;
  private buses: Record<AudioBus, GainNode> | null = null;
  /** The rooms' reverbs, a convolver for each RT60, switched at a doorway (roomReverb.ts). */
  private reverb: RoomReverb | null = null;
  private music: Music | null = null;
  private send: GainNode | null = null;
  /** The world muffled while the player is stunned (all but the interface: the ringing is there). */
  private muffle: BiquadFilterNode | null = null;
  private muffledHz = 0;
  private readonly takes = new Map<string, AudioBuffer[] | 'loading' | 'failed'>();
  /** The synthesised sounds being rendered in a worker (null without one: rendered here). */
  private ahead: SynthAhead | null = null;
  private readonly lastTake = new Map<string, number>();
  private readonly reverbs = new Map<string, AudioBuffer>();
  private air: { id: string; source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wanted: { roomId: string; ambience: string | null; rt60: number } | null = null;
  private voices = 0;
  private played = 0;
  /** Each sound's voices still playing (`stop` fades them). */
  private readonly playing = new Map<
    string,
    Set<{ source: AudioBufferSourceNode; level: GainNode }>
  >();
  private lastSound = '—';
  private paused = false;
  private readonly unlock = () => this.start();
  private readonly onClick = (event: Event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('button, [role="button"], label.menu-option, select')) this.cues?.click();
  };
  private readonly onVisibility = () => {
    if (!this.ctx) return;
    if (document.hidden) void this.ctx.suspend();
    else void this.ctx.resume();
  };

  constructor(private readonly game: Game) {
    const parsed = parseBank(rawBank);
    if ('problems' in parsed) {
      game.log.error(`Sound bank: ${parsed.problems}; the game stays silent`);
      this.bank = null;
      this.cues = null;
      return;
    }
    this.bank = parsed.bank;
    for (const sound of parsed.bank.sounds) this.sounds.set(sound.id, sound);
    this.cues = new SoundCues(game, parsed.bank, this);
  }

  init(): void {
    if (!this.cues) return;
    this.cues.attach(this.subscriptions);
    const { events } = this.game;
    this.subscriptions.add(events.subscribe('AudioSettingsChanged', () => this.mix()));
    this.subscriptions.add(
      events.subscribe('PauseChanged', ({ paused }) => {
        this.paused = paused;
        this.mix();
      }),
    );
    for (const type of ['pointerdown', 'keydown'] as const) {
      document.addEventListener(type, this.unlock, { capture: true });
    }
    document.addEventListener('click', this.onClick, { capture: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    // Loaded at the first click or key (AudioLoader): the page has had its gesture, the sound may start.
    this.start();
  }

  /** For the debug panel: the voices playing, the sounds started, the last one. */
  get status(): string {
    const state = this.ctx ? this.ctx.state : 'waiting for a click';
    const air = this.air?.id ?? 'no air';
    const music = this.music?.status ?? 'none';
    return `${state}, ${this.voices} playing, ${this.played} started, last ${this.lastSound}, ${air} · music ${music}`;
  }

  update(dt = 1 / 60): void {
    this.cues?.update(dt);
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.music) {
      // The menu's music on the menu, the labs' in the world; a load keeps what plays.
      const { phase } = this.game.state.session;
      if (phase === 'menu') this.music.mood = 'menu';
      else if (phase === 'playing') this.music.mood = 'lab';
      this.music.update();
    }
    // Stunned: the world through cotton, 600 Hz at the worst, clearing with the stun.
    const stun = this.game.emergency.stun;
    const hz =
      stun > 0.01 ? Math.round((MUFFLE_OFF_HZ * Math.pow(0.03, stun)) / 50) * 50 : MUFFLE_OFF_HZ;
    if (this.muffle && hz !== this.muffledHz) {
      this.muffledHz = hz;
      this.muffle.frequency.setTargetAtTime(hz, ctx.currentTime, 0.04);
    }
    const p = this.game.state.player;
    const look = p.pitch + p.glance;
    const l = ctx.listener;
    const cp = Math.cos(look);
    const sp = Math.sin(look);
    // The view's convention: yaw 0 looks along −z, pitch up is positive.
    l.positionX.value = p.position[0];
    l.positionY.value = p.position[1] + p.eyeHeight;
    l.positionZ.value = p.position[2];
    l.forwardX.value = -Math.sin(p.yaw) * cp;
    l.forwardY.value = sp;
    l.forwardZ.value = -Math.cos(p.yaw) * cp;
    l.upX.value = Math.sin(p.yaw) * sp;
    l.upY.value = cp;
    l.upZ.value = Math.cos(p.yaw) * sp;
  }

  play(soundId: string, at: Vec3 | null, delay = 0, gain = 1): void {
    const ctx = this.ctx;
    const buses = this.buses;
    const sound = this.sounds.get(soundId);
    if (!ctx || !buses || !sound || ctx.state !== 'running') return;
    if (sound.bus !== 'interface' && (this.paused || this.game.state.session.phase !== 'playing')) {
      return;
    }
    const takes = this.buffersOf(sound);
    if (!takes || this.voices >= MAX_VOICES) return;
    if (sound.positional && at && this.beyond(at, sound.distance[1])) return;
    // A take at random, never the one just heard (when there are two or more).
    const last = this.lastTake.get(sound.id) ?? -1;
    let take = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && take === last) take = (take + 1) % takes.length;
    this.lastTake.set(sound.id, take);
    const source = ctx.createBufferSource();
    source.buffer = takes[take] ?? null;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * sound.pitch;
    const level = ctx.createGain();
    level.gain.value = sound.volume * gain;
    source.connect(level);
    let panner: PannerNode | null = null;
    if (sound.positional && at) {
      panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = sound.distance[0];
      panner.maxDistance = sound.distance[1];
      panner.positionX.value = at[0];
      panner.positionY.value = at[1];
      panner.positionZ.value = at[2];
      level.connect(panner);
      panner.connect(buses[sound.bus]);
      if (this.send) panner.connect(this.send);
    } else {
      level.connect(buses[sound.bus]);
    }
    this.voices++;
    this.played++;
    this.lastSound = sound.id;
    const voice = { source, level };
    let voices = this.playing.get(soundId);
    if (!voices) this.playing.set(soundId, (voices = new Set()));
    voices.add(voice);
    source.onended = () => {
      voices.delete(voice);
      this.voices--;
      source.disconnect();
      level.disconnect();
      panner?.disconnect();
    };
    source.start(ctx.currentTime + delay);
  }

  stop(soundId: string): void {
    const ctx = this.ctx;
    const voices = this.playing.get(soundId);
    if (!ctx || !voices) return;
    const t = ctx.currentTime;
    for (const { source, level } of voices) {
      level.gain.cancelScheduledValues(t);
      level.gain.setTargetAtTime(0, t, 0.04); // a quick fade, no click
      source.stop(t + 0.25);
    }
    voices.clear();
  }

  room(roomId: string, ambience: string | null, rt60: number): void {
    this.wanted = { roomId, ambience, rt60 };
    const ctx = this.ctx;
    if (!ctx || !this.buses || !this.reverb) return;
    if (roomId) {
      // The send moves to the room's own convolver at the doorway, the last room's ringing out;
      // one of this RT60 already kept needs no impulse (roomReverb.ts).
      const known = this.reverbs.get(roomId) ?? null;
      if (known || this.reverb.has(rt60)) this.reverb.use(rt60, known);
      else if (this.ahead)
        this.ahead.reverb(roomId, rt60); // set when it is back (renderAhead)
      else this.reverb.use(rt60, this.reverbOf(ctx, roomId, rt60));
    }
    if (this.air?.id === ambience) return;
    const t = ctx.currentTime;
    if (this.air) {
      const { source, gain } = this.air;
      gain.gain.setTargetAtTime(0, t, FADE_S / 3);
      source.stop(t + FADE_S * 2);
      this.air = null;
    }
    const sound = ambience ? this.sounds.get(ambience) : undefined;
    const takes = sound ? this.buffersOf(sound) : null;
    if (!sound || !takes?.[0]) return; // a recorded loop still loading: started when it arrives
    const source = ctx.createBufferSource();
    source.buffer = takes[0];
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(sound.volume, t, FADE_S / 3);
    source.connect(gain).connect(this.buses[sound.bus]);
    source.start(t, Math.random() * takes[0].duration);
    this.air = { id: sound.id, source, gain };
  }

  dispose(): void {
    this.subscriptions.dispose();
    for (const type of ['pointerdown', 'keydown'] as const) {
      document.removeEventListener(type, this.unlock, { capture: true });
    }
    document.removeEventListener('click', this.onClick, { capture: true });
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.ahead?.dispose();
    this.ahead = null;
    this.reverb?.clear();
    this.reverb = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  /** The engine, made at the first click or key (and resumed, if the browser held it back). */
  private start(): void {
    if (!this.bank) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    const master = ctx.createGain();
    master.connect(ctx.destination);
    const buses = { master } as Record<AudioBus, GainNode>;
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = MUFFLE_OFF_HZ;
    this.muffledHz = MUFFLE_OFF_HZ;
    this.muffle.connect(master);
    for (const bus of AUDIO_BUSES) {
      if (bus === 'master') continue;
      buses[bus] = ctx.createGain();
      buses[bus].connect(bus === 'interface' ? master : this.muffle);
    }
    this.buses = buses;
    this.send = ctx.createGain();
    this.send.gain.value = REVERB_SEND;
    this.reverb = new RoomReverb(() => ctx.createConvolver(), this.send, buses.effects);
    this.music = new Music(ctx, buses.music);
    this.mix();
    this.ahead = this.renderAhead(ctx);
    ctx.onstatechange = () => {
      if (ctx.state === 'running' && this.wanted) {
        const { roomId, ambience, rt60 } = this.wanted;
        this.room(roomId, ambience, rt60);
      }
    };
  }

  /** The buses at the settings' volumes; the world's sounds silent while paused. */
  private mix(): void {
    const buses = this.buses;
    const ctx = this.ctx;
    if (!buses || !ctx) return;
    const { volumes, muted } = this.game;
    for (const bus of AUDIO_BUSES) {
      const world = bus === 'effects' || bus === 'room';
      const level = muted || (world && this.paused) ? 0 : volumes[bus] / 100;
      buses[bus].gain.setTargetAtTime(level, ctx.currentTime, 0.05);
    }
  }

  /** Whether a point is past a sound's reach from the ear (it is not played at all). */
  private beyond(at: Vec3, max: number): boolean {
    const p = this.game.state.player;
    const dy = at[1] - p.position[1] - p.eyeHeight;
    return Math.hypot(at[0] - p.position[0], dy, at[2] - p.position[2]) > max;
  }

  /**
   * Rooms of a scene coming in: their reverb and air made in idle time, one room a callback — made
   * in the frame they were walked into, the hub's took ~20 ms of it (RTX 5070 machine, 2026-11-14).
   */
  prepare(rooms: readonly { roomId: string; ambience: string | null; rt60: number }[]): void {
    // With a worker: their reverbs made there, their air already on its way (renderAhead).
    const ahead = this.ahead;
    if (ahead) {
      for (const { roomId, rt60 } of rooms)
        if (!this.reverbs.has(roomId)) ahead.reverb(roomId, rt60);
      return;
    }
    const later =
      typeof requestIdleCallback === 'function'
        ? (run: () => void) => requestIdleCallback(run, { timeout: 1000 })
        : (run: () => void) => setTimeout(run, 50);
    for (const { roomId, ambience, rt60 } of rooms) {
      later(() => {
        const ctx = this.ctx;
        if (!ctx) return; // not unlocked yet: made when first needed
        this.reverbOf(ctx, roomId, rt60);
        const sound = ambience ? this.sounds.get(ambience) : undefined;
        if (sound) this.buffersOf(sound);
      });
    }
  }

  /** A room's reverb, made the first time. */
  private reverbOf(ctx: AudioContext, roomId: string, rt60: number): AudioBuffer {
    let impulse = this.reverbs.get(roomId);
    if (!impulse) {
      const [left, right] = impulseResponse(rt60, ctx.sampleRate);
      impulse = ctx.createBuffer(2, left.length, ctx.sampleRate);
      impulse.copyToChannel(left, 0);
      impulse.copyToChannel(right, 1);
      this.reverbs.set(roomId, impulse);
    }
    return impulse;
  }

  /**
   * The synthesised sounds rendered in a worker, off the page's thread (2026-12-13, N11 loading;
   * synthAhead.ts); null where no worker can be made (each is then rendered here at its first use).
   */
  private renderAhead(ctx: AudioContext): SynthAhead | null {
    let worker: SynthWorker;
    try {
      worker = new Worker(new URL('./synthWorker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as SynthWorker;
    } catch (error) {
      this.game.log.warn('Sounds are made on the page: no worker', error);
      return null;
    }
    return new SynthAhead(
      worker,
      ctx.sampleRate,
      [...this.sounds.values()],
      (sound) => this.seedOf(sound),
      {
        sound: (id, samples) => {
          if (this.ctx !== ctx || Array.isArray(this.takes.get(id))) return; // made here meanwhile
          const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
          buffer.copyToChannel(samples, 0);
          this.takes.set(id, [buffer]);
          if (this.wanted?.ambience === id) {
            const { roomId, ambience, rt60 } = this.wanted;
            this.room(roomId, ambience, rt60);
          }
        },
        reverb: (roomId, left, right) => {
          if (this.ctx !== ctx || this.reverbs.has(roomId)) return;
          const impulse = ctx.createBuffer(2, left.length, ctx.sampleRate);
          impulse.copyToChannel(left, 0);
          impulse.copyToChannel(right, 1);
          this.reverbs.set(roomId, impulse);
          if (this.wanted?.roomId === roomId) this.reverb?.use(this.wanted.rt60, impulse);
        },
      },
    );
  }

  /** A synthesised sound's noise seed (the same in the worker and here). */
  private seedOf(sound: Sound): number {
    return this.sounds.size + sound.id.length;
  }

  /** A sound's takes, made or loaded on first need (null until they are there). */
  private buffersOf(sound: Sound): AudioBuffer[] | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const known = this.takes.get(sound.id);
    if (Array.isArray(known)) return known;
    if (known) return null;
    if (sound.synth) {
      // A room's air on its way from the worker: started when it is back (wanted); anything else
      // needed now is made here.
      if (sound.bus === 'room' && this.ahead?.pending(sound.id)) return null;
      const samples = renderSynth(sound.synth, ctx.sampleRate, this.seedOf(sound));
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      this.takes.set(sound.id, [buffer]);
      return [buffer];
    }
    this.takes.set(sound.id, 'loading');
    const base = import.meta.env.BASE_URL;
    Promise.all(
      (sound.files ?? []).map(async (file) => {
        const response = await fetch(`${base}audio/${file}`);
        if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
        return ctx.decodeAudioData(await response.arrayBuffer());
      }),
    ).then(
      (buffers) => {
        this.takes.set(sound.id, buffers);
        if (this.wanted?.ambience === sound.id) {
          const { roomId, ambience, rt60 } = this.wanted;
          this.room(roomId, ambience, rt60);
        }
      },
      (error: unknown) => {
        this.takes.set(sound.id, 'failed');
        this.game.log.warn(`Sound "${sound.id}" could not be loaded: ${String(error)}`);
      },
    );
    return null;
  }
}
