import type { Game } from '../../game/Game';
import { el, svg } from './dom';
import { replay } from './settings';

/** The 3-minute promo (Phú 2026-11-19), fetched only when it is played. */
export const PROMO_VIDEO = 'video/simlab3d-gioi-thieu.mp4';

/** A skip by a button, J/L or a double tap on a side (s); the arrow keys skip half of it. */
const SKIP_S = 10;
const ARROW_S = 5;
/** Two taps on a side within this (ms) skip; one alone shows or hides the controls. */
const DOUBLE_TAP_MS = 300;
/** Skipping by taps, each further tap on that side within this (ms) skips again (YouTube's). */
const CHAIN_MS = 800;
/** Playing, the controls go after this long (ms) without the pointer moving. */
const IDLE_MS = 2500;

/** "m:ss", or "h:mm:ss" from an hour (YouTube's times); 0:00 for a time not known yet. */
export function formatTime(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export type KeyCommand =
  | { readonly kind: 'toggle' }
  | { readonly kind: 'skip'; readonly by: number }
  | { readonly kind: 'jump'; readonly fraction: number }
  | { readonly kind: 'mute' }
  | { readonly kind: 'fullscreen' };

/** YouTube's keys: Space/K play or pause, ←/→ 5 s, J/L 10 s, 0–9 a tenth of the way, Home/End, M, F. */
export function keyCommand(key: string): KeyCommand | null {
  switch (key.toLowerCase()) {
    case ' ':
    case 'k':
      return { kind: 'toggle' };
    case 'arrowleft':
      return { kind: 'skip', by: -ARROW_S };
    case 'arrowright':
      return { kind: 'skip', by: ARROW_S };
    case 'j':
      return { kind: 'skip', by: -SKIP_S };
    case 'l':
      return { kind: 'skip', by: SKIP_S };
    case 'home':
      return { kind: 'jump', fraction: 0 };
    case 'end':
      return { kind: 'jump', fraction: 1 };
    case 'm':
      return { kind: 'mute' };
    case 'f':
      return { kind: 'fullscreen' };
    default:
      return /^[0-9]$/.test(key) ? { kind: 'jump', fraction: Number(key) / 10 } : null;
  }
}

/** Icons drawn in the text's colour: filled shapes, or lines (`line`). */
const ICONS = {
  play: { d: 'M8 5.5v13l10.5-6.5z', line: false },
  pause: { d: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', line: false },
  back: { d: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 3.5v4h4', line: true },
  forward: { d: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 3.5v4h-4', line: true },
  replay: { d: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 3.5v4h4', line: true },
  volume: {
    d: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
    line: true,
  },
  muted: { d: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5', line: true },
  fullscreen: { d: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', line: true },
  exitFullscreen: { d: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5', line: true },
} as const;
type IconName = keyof typeof ICONS;

function icon(name: IconName): SVGSVGElement {
  const { d, line } = ICONS[name];
  const node = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'promo-icon' });
  node.append(
    svg(
      'path',
      line
        ? {
            d,
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': 2,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          }
        : { d, fill: 'currentColor' },
    ),
  );
  return node;
}

/**
 * The promo video from a small button on the main menu: a modal dialog (the page's own `<dialog>`:
 * focus kept inside, Esc closes it). It starts when opened and stops where it is when closed; the
 * menu's own music is quiet meanwhile (`onPlaying`).
 *
 * Its player as YouTube's (Phú 2026-11-30, "tua đến và lui"): a bar under the picture — the time
 * line (what is loaded, what is played; the pointer's time over it; clicked or dragged, it goes
 * there), play/pause, back and forward 10 s, the sound, the time, full screen — that goes while it
 * plays and the pointer rests. A click on the picture plays or pauses, a double click goes full
 * screen; on a touch screen a tap shows the bar, a double tap on the left or right skips 10 s
 * back or on (more taps, more). The keys are YouTube's (`keyCommand`).
 */
export class PromoVideo {
  readonly root = el('dialog', 'promo-dialog');
  private readonly player = el('div', 'promo-player');
  private readonly video = el('video', 'promo-video');
  private readonly flash = el('div', 'promo-flash');
  private readonly skipBack = el('div', 'promo-skip back');
  private readonly skipOn = el('div', 'promo-skip on');
  private readonly seek = el('div', 'promo-seek');
  private readonly buffered = el('div', 'promo-seek-buffered');
  private readonly played = el('div', 'promo-seek-played');
  private readonly thumb = el('div', 'promo-seek-thumb');
  private readonly tip = el('div', 'promo-seek-tip');
  private readonly playButton = el('button', 'promo-button');
  private readonly backButton = el('button', 'promo-button promo-skip-button');
  private readonly onButton = el('button', 'promo-button promo-skip-button');
  private readonly muteButton = el('button', 'promo-button');
  private readonly volume = el('input', 'promo-volume');
  private readonly time = el('span', 'promo-time');
  private readonly fullButton = el('button', 'promo-button promo-full');
  private scrubbing = false;
  private wasPlaying = false;
  private idleTimer = 0;
  private tapTimer = 0;
  /** The last click on the picture was a finger's (its double tap skips, not full screen). */
  private byFinger = false;
  private lastTap = { at: -Infinity, side: 0 };
  /** Seconds skipped by the taps in a row (shown as one count, as YouTube's "30 seconds"). */
  private tapSkipped = 0;

  constructor(
    private readonly game: Game,
    show: (element: HTMLElement, text: () => string) => HTMLElement,
    /** The menu's music quiet (true) while the video is open, back after. */
    private readonly onPlaying: (playing: boolean) => void,
  ) {
    const t = game.texts;
    const title = show(el('h2', 'promo-title'), () => t.ui('promo.title', 'SimLab 3D trailer'));
    title.id = 'promo-title';
    this.root.setAttribute('aria-labelledby', title.id);
    const close = show(el('button', 'menu-button promo-close'), () =>
      t.ui('controls.close', 'Close'),
    );
    close.addEventListener('click', () => this.root.close());
    const head = el('header', 'promo-head');
    head.append(title, close);
    this.video.preload = 'none';
    this.video.playsInline = true;

    // The time line: loaded, played, the thumb; the time under the pointer above it.
    const track = el('div', 'promo-seek-track');
    track.append(this.buffered, this.played, this.thumb);
    this.seek.append(track, this.tip);
    this.seek.tabIndex = 0;
    this.seek.setAttribute('role', 'slider');
    this.seek.setAttribute('aria-valuemin', '0');
    this.flash.setAttribute('aria-hidden', 'true');
    this.skipBack.setAttribute('aria-hidden', 'true');
    this.skipOn.setAttribute('aria-hidden', 'true');

    for (const button of [
      this.playButton,
      this.backButton,
      this.onButton,
      this.muteButton,
      this.fullButton,
    ]) {
      button.type = 'button';
    }
    this.backButton.append(icon('back'), el('span', 'promo-skip-number', String(SKIP_S)));
    this.onButton.append(icon('forward'), el('span', 'promo-skip-number', String(SKIP_S)));
    this.volume.type = 'range';
    this.volume.min = '0';
    this.volume.max = '1';
    this.volume.step = '0.05';
    const left = el('div', 'promo-controls-left');
    left.append(
      this.playButton,
      this.backButton,
      this.onButton,
      this.muteButton,
      this.volume,
      this.time,
    );
    const buttons = el('div', 'promo-controls');
    buttons.append(left, this.fullButton);
    const bar = el('div', 'promo-bar');
    bar.append(this.seek, buttons);
    this.player.append(this.video, this.flash, this.skipBack, this.skipOn, bar);
    this.root.append(head, this.player);

    this.wire(bar);
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root) this.root.close();
    });
    this.root.addEventListener('close', () => {
      this.video.pause();
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      this.onPlaying(false);
    });
  }

  get open(): boolean {
    return this.root.open;
  }

  show(): void {
    if (this.root.open) return;
    if (!this.video.src) this.video.src = PROMO_VIDEO;
    const { master } = this.game.volumes;
    this.video.volume = Math.min(1, Math.max(0, master));
    this.video.muted = this.game.muted;
    this.onPlaying(true);
    this.root.showModal();
    this.paint();
    this.wake();
    void this.video.play().catch(() => {
      // Not allowed to start by itself (or not loaded yet): the play button starts it.
    });
  }

  private wire(bar: HTMLElement): void {
    const v = this.video;
    for (const type of ['play', 'pause', 'ended', 'volumechange', 'durationchange'] as const) {
      v.addEventListener(type, () => {
        this.paint();
        this.wake();
      });
    }
    v.addEventListener('timeupdate', () => this.paintTime());
    v.addEventListener('progress', () => this.paintTime());

    this.playButton.addEventListener('click', () => this.toggle());
    this.backButton.addEventListener('click', () => this.skip(-SKIP_S));
    this.onButton.addEventListener('click', () => this.skip(SKIP_S));
    this.muteButton.addEventListener('click', () => (v.muted = !v.muted));
    this.volume.addEventListener('input', () => {
      v.volume = Number(this.volume.value);
      v.muted = v.volume === 0;
    });
    this.fullButton.addEventListener('click', () => this.fullscreen());
    document.addEventListener('fullscreenchange', () => this.paint());

    // The time line, clicked or dragged (the video paused while it is held, as YouTube's).
    const at = (event: PointerEvent) => {
      const r = this.seek.getBoundingClientRect();
      return r.width > 0 ? Math.min(1, Math.max(0, (event.clientX - r.left) / r.width)) : 0;
    };
    this.seek.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      this.seek.setPointerCapture(event.pointerId);
      this.scrubbing = true;
      this.wasPlaying = !v.paused;
      v.pause();
      this.seek.classList.add('held');
      this.goTo(at(event));
    });
    this.seek.addEventListener('pointermove', (event) => {
      const f = at(event);
      this.tip.textContent = formatTime(f * this.duration());
      this.tip.style.left = `${f * 100}%`;
      if (this.scrubbing) this.goTo(f);
    });
    const release = () => {
      if (!this.scrubbing) return;
      this.scrubbing = false;
      this.seek.classList.remove('held');
      if (this.wasPlaying) void v.play().catch(() => undefined);
      this.wake();
    };
    this.seek.addEventListener('pointerup', release);
    this.seek.addEventListener('pointercancel', release);

    // The picture: a click plays or pauses, a double click is full screen; a finger taps.
    v.addEventListener('click', (event) => {
      this.byFinger = event.pointerType === 'touch';
      if (this.byFinger) this.tap(event);
      else {
        this.toggle();
        this.flashIcon(v.paused ? 'pause' : 'play');
      }
    });
    v.addEventListener('dblclick', () => {
      if (!this.byFinger) this.fullscreen();
    });

    // The pointer moving shows the bar; it stays while the pointer is over it.
    this.player.addEventListener('pointermove', () => this.wake());
    bar.addEventListener('pointerenter', () => this.player.classList.add('over-bar'));
    bar.addEventListener('pointerleave', () => this.player.classList.remove('over-bar'));

    this.root.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      // The sound's slider keeps its own arrows.
      if (event.target === this.volume && event.key.startsWith('Arrow')) return;
      const command = keyCommand(event.key);
      if (!command) return;
      event.preventDefault();
      this.wake();
      switch (command.kind) {
        case 'toggle':
          this.toggle();
          this.flashIcon(v.paused ? 'pause' : 'play');
          break;
        case 'skip':
          this.skip(command.by);
          break;
        case 'jump':
          this.goTo(command.fraction);
          break;
        case 'mute':
          v.muted = !v.muted;
          this.flashIcon(v.muted ? 'muted' : 'volume');
          break;
        case 'fullscreen':
          this.fullscreen();
          break;
      }
    });
  }

  private duration(): number {
    const d = this.video.duration;
    return Number.isFinite(d) ? d : 0;
  }

  private toggle(): void {
    if (this.video.paused) void this.video.play().catch(() => undefined);
    else this.video.pause();
  }

  /** On or back by `by` seconds, within the video; the side's mark says how far. */
  private skip(by: number, shown = Math.abs(by)): void {
    const d = this.duration();
    this.video.currentTime = Math.min(d, Math.max(0, this.video.currentTime + by));
    const mark = by < 0 ? this.skipBack : this.skipOn;
    mark.textContent =
      (by < 0 ? '« ' : '') +
      this.game.texts.ui('promo.seconds', '{n} seconds', { n: shown }) +
      (by < 0 ? '' : ' »');
    replay(mark, 'show');
    this.paintTime();
  }

  private goTo(fraction: number): void {
    this.video.currentTime = fraction * this.duration();
    this.paintTime();
  }

  /**
   * A finger's tap on the picture: two quick ones on the left or right third skip back or on (and
   * each further one on that side while skipping, 10 s more); one alone shows the bar, or hides it while playing.
   */
  private tap(event: MouseEvent): void {
    const r = this.video.getBoundingClientRect();
    const x = (event.clientX - r.left) / r.width;
    const side = x < 1 / 3 ? -1 : x > 2 / 3 ? 1 : 0;
    const now = event.timeStamp; // when the finger touched, not when this ran (a busy page runs late)
    const sameSide = side !== 0 && side === this.lastTap.side;
    const since = now - this.lastTap.at;
    const again = sameSide && (since < DOUBLE_TAP_MS || (this.tapSkipped > 0 && since < CHAIN_MS));
    this.lastTap = { at: now, side };
    window.clearTimeout(this.tapTimer);
    if (again) {
      this.tapSkipped += SKIP_S;
      this.skip(side * SKIP_S, this.tapSkipped);
      return;
    }
    this.tapSkipped = 0;
    this.tapTimer = window.setTimeout(() => {
      if (this.player.classList.contains('idle') || this.video.paused) this.wake();
      else this.player.classList.add('idle');
    }, DOUBLE_TAP_MS);
  }

  private fullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void this.player.requestFullscreen().catch(() => undefined);
  }

  /** The bar shown; gone again after a rest while playing (not while held or pointed at). */
  private wake(): void {
    this.player.classList.remove('idle');
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      if (!this.video.paused && !this.scrubbing && !this.player.classList.contains('over-bar')) {
        this.player.classList.add('idle');
      }
    }, IDLE_MS);
  }

  /** A large play, pause or sound mark in the middle for a moment (a click or a key). */
  private flashIcon(name: IconName): void {
    this.flash.replaceChildren(icon(name));
    replay(this.flash, 'show');
  }

  /** The buttons as the video is: their icons and their names (the tooltips, as YouTube's). */
  private paint(): void {
    const t = this.game.texts;
    const v = this.video;
    const label = (button: HTMLButtonElement, text: string) => {
      button.setAttribute('aria-label', text);
      button.title = text;
    };
    const play = v.ended ? 'replay' : v.paused ? 'play' : 'pause';
    this.playButton.replaceChildren(icon(play));
    label(
      this.playButton,
      play === 'replay'
        ? t.ui('promo.replay', 'Replay')
        : play === 'play'
          ? t.ui('promo.play', 'Play (k)')
          : t.ui('promo.pause', 'Pause (k)'),
    );
    label(this.backButton, t.ui('promo.back', 'Back 10 seconds (j)'));
    label(this.onButton, t.ui('promo.forward', 'Forward 10 seconds (l)'));
    const silent = v.muted || v.volume === 0;
    this.muteButton.replaceChildren(icon(silent ? 'muted' : 'volume'));
    label(
      this.muteButton,
      silent ? t.ui('promo.unmute', 'Unmute (m)') : t.ui('promo.mute', 'Mute (m)'),
    );
    this.volume.value = String(silent ? 0 : v.volume);
    this.volume.setAttribute('aria-label', t.ui('promo.volume', 'Volume'));
    const full = document.fullscreenElement === this.player;
    this.fullButton.replaceChildren(icon(full ? 'exitFullscreen' : 'fullscreen'));
    label(
      this.fullButton,
      full
        ? t.ui('promo.exitFullscreen', 'Exit full screen (f)')
        : t.ui('promo.fullscreen', 'Full screen (f)'),
    );
    this.seek.setAttribute('aria-label', t.ui('promo.seek', 'Seek'));
    this.player.classList.toggle('paused', v.paused);
    this.paintTime();
  }

  /** The time line and the time, as the video stands. */
  private paintTime(): void {
    const v = this.video;
    const d = this.duration();
    const now = Math.min(d, v.currentTime);
    const f = d > 0 ? now / d : 0;
    let loaded = 0;
    for (let i = 0; i < v.buffered.length; i++) {
      if (v.buffered.start(i) <= now + 0.5) loaded = Math.max(loaded, v.buffered.end(i));
    }
    this.played.style.transform = `scaleX(${f})`;
    this.buffered.style.transform = `scaleX(${d > 0 ? loaded / d : 0})`;
    this.thumb.style.left = `${f * 100}%`;
    this.time.textContent = `${formatTime(now)} / ${formatTime(d)}`;
    this.seek.setAttribute('aria-valuemax', String(Math.round(d)));
    this.seek.setAttribute('aria-valuenow', String(Math.round(now)));
    this.seek.setAttribute('aria-valuetext', `${formatTime(now)} / ${formatTime(d)}`);
  }
}
