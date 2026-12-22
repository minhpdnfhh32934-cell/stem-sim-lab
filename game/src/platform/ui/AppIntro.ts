import { Logger } from '../../core/Logger';
import type { SaveStorage } from '../../persistence/SaveSystem';
import {
  graphicsQualityChosen,
  loadGraphicsQuality,
  loadMenuBackground,
} from '../../persistence/settings';
import { type OpeningSound, playOpening } from '../audio/opening';
import { bootGraphicsQuality } from '../render/qualityWatch';
import { webgl2Gpu } from '../render/RendererHost';
import { createBrowserStorage } from '../storage';
import { el, svg } from './dom';
import { EMBLEM } from './emblemShape';
import { emblem } from './menuArt';

/** When the opening starts to leave (its last motion begins) and when it has gone. */
export interface IntroPhases {
  readonly leaving: Promise<void>;
  readonly gone: Promise<void>;
  /**
   * The opening is the live wallpaper's rocket prologue (Phú 2026-11-18): the live menu plays it,
   * this only covers the page until it can.
   */
  readonly prologue: boolean;
  /** The cover goes: the prologue is drawing. Whether the player asked to skip meanwhile. */
  release(): boolean;
  /** The player changed the volumes: the opening's own sound follows (0–100 each). */
  volume(master: number, music: number, muted: boolean): void;
}

/**
 * How long after the game is ready the cover waits for the prologue to draw before falling back
 * to uncovering on its own (ms). Kept at 15 s (lead review of a Claude Pro finding, N11 2026-12-14):
 * the cover now goes up only where the prologue will really come (rocketWanted follows the preset
 * the boot picks), and a key, a click or the still menu ends it, so the wait only bounds a slow
 * first build of the live menu on a capable GPU; 3 s cut that build short and lost the prologue.
 */
export const COVER_WAIT_MS = 15000;

/** Inputs to `AppIntro.rocketWanted` (defaults read the browser's URL, media query, storage and GPU). */
export interface RocketWantedOptions {
  readonly gpu?: string | null;
  readonly search?: string;
  readonly reducedMotion?: boolean;
  readonly storage?: SaveStorage;
}
/** The opening runs at least this long (ms), then ends once the game is ready. */
const MIN_MS = 3600;
const MIN_MS_STILL = 700;
/** Its fade into the menu, when the logo cannot fly there (ms); with reduced motion. */
const LEAVE_MS = 700;
const LEAVE_MS_STILL = 300;
/** The logo's flight into the menu's own emblem and name (ms), and its ease. */
const FLY_MS = 900;
const FLY_EASE = 'cubic-bezier(0.65, 0, 0.35, 1)';

interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * The translation that, with `scale` about an element's top-left corner `box`, carries the point
 * `from` (on the element) onto `to` — a FLIP from where it is drawn to where the menu draws it.
 */
export const flipOffset = (box: Point, from: Point, to: Point, scale: number): Point => ({
  x: to.x - box.x - scale * (from.x - box.x),
  y: to.y - box.y - scale * (from.y - box.y),
});

/**
 * The app's own opening (2026-11-12, Phú: an opening animation that is SimLab's own), over the
 * page while the game loads: the emblem's rings come spinning in and settle into their orbits
 * (the dial, its ticks, the inner ring, the satellite), a ball flies in on a parabola and lands
 * on the trajectory's top — the measured flight the emblem draws — the strobe images light, the
 * letters of SIMLAB rise one by one with a light sweeping across, then the emblem and the name
 * fly to where the menu draws its own (Phú: slide over, seamless with the menu) while the dark
 * around them fades and the menu appears (a fade instead when the menu's are not on screen or the
 * window is narrow). A click, a tap or a key skips it (as soon as the game is ready) to that
 * flight; with reduced motion it is a short still and a cross-fade. No text but the name (it runs before the game's language is known). Automated
 * browsers (the tests) do not get it unless asked: `?intro=1`; `?intro=0` turns it off.
 */
export class AppIntro {
  private readonly root = el('div', 'app-intro');
  private readonly art = emblem();
  private readonly word = el('div', 'app-intro-word');
  private started = performance.now();
  /**
   * The rocket's opening instead (Phú 2026-11-18), when the menu's background is live: the live
   * menu plays it in the wallpaper's world (wallpaper/prologue/); this is the cover over the page
   * until it can draw (released), or a while after the game is ready (it could not).
   */
  private covering = false;
  private released = false;
  private coverTimer: number | null = null;
  private ready = false;
  private skipped = false;
  private ending = false;
  /** Its sound (audio/opening.ts), when the browser lets it play before a click. */
  private sound: OpeningSound | null = null;
  /** The menu's own emblem and name, hidden while this one flies onto them. */
  private readonly covered: (HTMLElement | SVGElement)[] = [];
  /**
   * Its phases, for what must wait for it (the menu's live background: built while the opening
   * plays, its work froze the opening's motions; Phú 2026-11-18). Both at once without it.
   */
  readonly phases: IntroPhases;
  private leaveNow: () => void = () => undefined;
  private goneNow: () => void = () => undefined;
  private readonly skip = (event: Event) => {
    event.stopPropagation();
    event.preventDefault();
    this.skipped = true;
    // A key press, click or tap while the opening cover is up ends it right away instead of
    // leaving the cover stuck until the prologue draws or the fallback timer expires (N11, 2026-12-14).
    if (this.covering) {
      this.uncover();
      return;
    }
    this.maybeEnd();
  };

  constructor(parent: HTMLElement, gpu?: string | null) {
    const prologue =
      AppIntro.wanted() && AppIntro.rocketWanted(gpu === undefined ? undefined : { gpu });
    this.phases = {
      leaving: new Promise((resolve) => (this.leaveNow = resolve)),
      gone: new Promise((resolve) => (this.goneNow = resolve)),
      prologue,
      release: () => this.uncover(),
      volume: (master, music, muted) => this.sound?.volume(master, music, muted),
    };
    if (!AppIntro.wanted()) {
      this.leaveNow();
      this.goneNow();
      return;
    }
    if (prologue) this.startCover(parent);
    else this.startEmblem(parent);
  }

  /** The cover while the live menu builds the rocket prologue: its sky, the name, a loading line. */
  private startCover(parent: HTMLElement): void {
    this.covering = true;
    this.root.classList.add('app-intro-cover');
    this.root.setAttribute('aria-hidden', 'true');
    this.root.append(
      el('div', 'app-intro-cover-sky'),
      el('div', 'app-intro-cover-word', 'SIMLAB'),
      el('div', 'app-intro-cover-bar'),
    );
    parent.append(this.root);
    window.addEventListener('keydown', this.skip, true);
    this.root.addEventListener('pointerdown', this.skip);
  }

  /** The prologue is drawing, known not to come, or skipped: the cover fades off (once). */
  private uncover(): boolean {
    if (!this.covering || this.released) return this.skipped;
    this.released = true;
    this.clearCoverTimer();
    this.leaveNow();
    this.release();
    const fade = this.root.animate([{ opacity: 0 }], {
      duration: 600,
      easing: 'ease-out',
      fill: 'forwards',
    });
    this.root.classList.add('leaving');
    this.leave(600, [fade]);
    return this.skipped;
  }

  private clearCoverTimer(): void {
    if (this.coverTimer !== null) {
      window.clearTimeout(this.coverTimer);
      this.coverTimer = null;
    }
  }

  /** The emblem's opening. */
  private startEmblem(parent: HTMLElement): void {
    this.root.setAttribute('aria-hidden', 'true');
    const { art, word } = this;
    art.classList.remove('menu-emblem');
    art.classList.add('app-intro-emblem');
    art.append(...flight());
    ['S', 'I', 'M', 'L', 'A', 'B'].forEach((letter, i) => {
      const span = el('span', undefined, letter);
      span.style.setProperty('--i', String(i));
      word.append(span);
    });
    this.root.append(
      el('div', 'app-intro-back'),
      el('div', 'app-intro-ripple'),
      el('div', 'app-intro-ripple late'),
      art,
      word,
      el('div', 'app-intro-bar'),
    );
    parent.append(this.root);
    window.addEventListener('keydown', this.skip, true);
    this.root.addEventListener('pointerdown', this.skip);
    this.sound = playOpening(matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /** Off for automated browsers unless asked for; the address can turn it on or off. */
  static wanted(): boolean {
    const asked = new URLSearchParams(location.search).get('intro');
    if (asked === '0') return false;
    if (asked === '1' || asked === 'rocket' || asked === 'emblem') return true;
    return !navigator.webdriver;
  }

  /**
   * The rocket's when the menu's background is live and the preset the boot actually picks is not
   * Low (N11, 2026-12-14: a first start on an integrated GPU or software renderer starts at Low,
   * which shows the still menu and never draws the rocket prologue), with motion allowed;
   * `?intro=rocket` or `?intro=emblem` asks for one.
   */
  static rocketWanted(options?: RocketWantedOptions): boolean {
    const asked = new URLSearchParams(options?.search ?? location.search).get('intro');
    if (asked === 'rocket') return true;
    const reduced =
      options?.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (asked === 'emblem' || reduced) return false;
    const storage = options?.storage ?? createBrowserStorage().storage;
    const log = Logger.create('warn').child('opening');
    if (loadMenuBackground(storage, log) !== 'live') return false;
    const stored = loadGraphicsQuality(storage, log);
    const chosen = graphicsQualityChosen(storage);
    const gpu = chosen ? '' : options && 'gpu' in options ? (options.gpu ?? null) : webgl2Gpu();
    if (!chosen && gpu === null) return false;
    return bootGraphicsQuality(stored, chosen, gpu) !== 'low';
  }

  /** The game is ready: the opening ends when it has run its course (or was skipped). */
  done(): void {
    this.ready = true;
    if (this.covering) {
      if (this.released) return;
      // Not released in time (the live menu could not build its world): the cover goes anyway.
      this.coverTimer = window.setTimeout(() => this.uncover(), COVER_WAIT_MS);
      return;
    }
    this.root.classList.add('ready');
    this.maybeEnd();
  }

  /** The game could not start: the opening goes at once (the error is shown instead). */
  fail(): void {
    this.clearCoverTimer();
    this.sound?.fade();
    this.release();
    this.remove();
  }

  private maybeEnd(): void {
    // The cover ends when the prologue draws (release), not here.
    if (this.covering || !this.ready || this.ending || !this.root.isConnected) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const left = (still ? MIN_MS_STILL : MIN_MS) - (performance.now() - this.started);
    if (this.skipped || left <= 0) this.end();
    else window.setTimeout(() => this.maybeEnd(), left);
  }

  private end(): void {
    if (this.ending) return;
    this.ending = true;
    this.leaveNow();
    // Skipped: its sound goes with the picture; run its course, the chord rings on into the menu.
    if (this.skipped) this.sound?.fade();
    this.release();
    this.root.classList.add('leaving');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const fade = this.root.animate([{ opacity: 0 }], {
        duration: LEAVE_MS_STILL,
        fill: 'forwards',
      });
      this.leave(LEAVE_MS_STILL, [fade]);
    } else if (!this.fly()) {
      const fade = this.root.animate(
        [{ opacity: 0, transform: 'scale(1.08)', filter: 'blur(4px)' }],
        {
          duration: LEAVE_MS,
          easing: 'ease-in',
          fill: 'forwards',
        },
      );
      this.leave(LEAVE_MS, [fade]);
    }
  }

  /**
   * The emblem and the name fly onto the menu's (a FLIP: measured, then moved and scaled there),
   * the dark around them fading; false when the menu's are not where the flight could end.
   */
  private fly(): boolean {
    const brand = document.querySelector('.menu-brand');
    const emblemTo = brand?.querySelector<SVGSVGElement>('.menu-emblem');
    const title = brand?.querySelector<HTMLElement>('.menu-title');
    const titleText = title?.firstChild;
    const letter = this.word.firstElementChild?.firstChild;
    // Stacked (a narrow window): the brand is not beside the controls; the old fade there.
    const panel = brand?.parentElement;
    if (!emblemTo || !title || !titleText || !letter || !panel) return false;
    if (getComputedStyle(panel).flexDirection.startsWith('column')) return false;
    // A skip: the opening's own (finite) motions jump to their end, so what flies is the logo.
    if (this.skipped) {
      for (const motion of this.root.getAnimations({ subtree: true })) {
        const end = motion.effect?.getComputedTiming().endTime;
        if (typeof end === 'number' && Number.isFinite(end)) motion.finish();
      }
    }
    const artBox = this.art.getBoundingClientRect();
    const artTo = emblemTo.getBoundingClientRect();
    const wordBox = this.word.getBoundingClientRect();
    // The first letter's glyph (not its line box): both names' letters are spaced alike in em.
    const from = firstGlyph(letter);
    const to = firstGlyph(titleText);
    if (!onScreen(artTo) || !onScreen(to) || artBox.width <= 0 || from.height <= 0) return false;
    const wordScale =
      parseFloat(getComputedStyle(title).fontSize) /
      parseFloat(getComputedStyle(this.word).fontSize);
    if (!(wordScale > 0)) return false;

    const timing: KeyframeAnimationOptions = {
      duration: FLY_MS,
      easing: FLY_EASE,
      fill: 'forwards',
    };
    const move = (
      target: HTMLElement | SVGElement,
      box: DOMRect,
      at: DOMRect,
      dest: DOMRect,
      scale: number,
    ) => {
      const { x, y } = flipOffset(
        { x: box.left, y: box.top },
        { x: at.left, y: at.top },
        { x: dest.left, y: dest.top },
        scale,
      );
      target.style.transformOrigin = '0 0';
      return target.animate([{ transform: `translate(${x}px, ${y}px) scale(${scale})` }], timing);
    };
    syncMotion(this.art, emblemTo);
    this.covered.push(emblemTo, title);
    for (const element of this.covered) element.style.visibility = 'hidden';
    const flights = [
      move(this.art, artBox, artBox, artTo, artTo.width / artBox.width),
      move(this.word, wordBox, from, to, wordScale),
    ];
    for (const child of this.root.children) {
      if (child === this.art || child === this.word) continue;
      child.animate([{ opacity: 0 }], { ...timing, duration: FLY_MS * 0.7, easing: 'ease-out' });
    }
    this.leave(FLY_MS, flights);
    return true;
  }

  /** Removes the overlay when its last motion ends (or a little after, whatever happens). */
  private leave(ms: number, motions: Animation[]): void {
    void Promise.allSettled(motions.map((motion) => motion.finished)).then(() => this.remove());
    window.setTimeout(() => this.remove(), ms + 1000);
  }

  /** The menu's emblem and name back, in the same frame as the overlay goes: one logo always. */
  private remove(): void {
    for (const element of this.covered) element.style.visibility = '';
    this.covered.length = 0;
    this.root.remove();
    this.leaveNow();
    this.goneNow();
  }

  private release(): void {
    window.removeEventListener('keydown', this.skip, true);
    this.root.removeEventListener('pointerdown', this.skip);
  }
}

/** The box of a text's first character as drawn (its glyph's em box, independent of line height). */
function firstGlyph(text: Node): DOMRect {
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, 1);
  return range.getBoundingClientRect();
}

/**
 * The menu's emblem takes up the opening's endless motions where they are (the satellite, the
 * strobe sweep, the dashes), so nothing jumps when the two swap: the same drawing, so the same
 * elements in the same order (the opening's flight is appended after them).
 */
function syncMotion(from: Element, to: Element): void {
  const sources = [...from.querySelectorAll('*')];
  const targets = [...to.querySelectorAll('*')];
  for (const motion of to.getAnimations({ subtree: true })) {
    if (!(motion instanceof CSSAnimation) || !(motion.effect instanceof KeyframeEffect)) continue;
    const source = sources[targets.indexOf(motion.effect.target as Element)];
    const twin = source
      ?.getAnimations()
      .find(
        (other) => other instanceof CSSAnimation && other.animationName === motion.animationName,
      );
    const time = twin?.currentTime;
    if (typeof time !== 'number' || !twin?.effect) continue;
    // Same phase: each one's time past its own delay.
    motion.currentTime =
      time - (twin.effect.getTiming().delay ?? 0) + (motion.effect.getTiming().delay ?? 0);
  }
}

const onScreen = (box: DOMRect) =>
  box.width > 0 &&
  box.height > 0 &&
  box.right > 0 &&
  box.bottom > 0 &&
  box.left < innerWidth &&
  box.top < innerHeight;

/**
 * The ball's flight into the emblem (in its view box, drawn past its edges): a long parabola from
 * off to the left, landing on the trajectory's top where the emblem's ball rests; its trail drawn
 * behind it.
 */
function flight(): SVGElement[] {
  const { ball, colors } = EMBLEM;
  const path = `M -360 300 Q -120 -240 ${ball.x} ${ball.y}`;
  const trail = svg('path', {
    d: path,
    class: 'app-intro-trail',
    stroke: colors.warm,
    'stroke-width': 3,
    'stroke-linecap': 'round',
    fill: 'none',
    pathLength: 1,
  });
  const comet = svg('g', { class: 'app-intro-comet' });
  comet.append(
    svg('circle', { r: ball.glow * 1.4, fill: colors.warm, 'fill-opacity': 0.25 }),
    svg('circle', { r: ball.r + 1, fill: '#fff4dc' }),
    svg('animateMotion', {
      path,
      dur: '1.15s',
      begin: '1.05s',
      fill: 'freeze',
      keyPoints: '0;1',
      keyTimes: '0;1',
      calcMode: 'spline',
      keySplines: '0.35 0 0.25 1',
    }),
  );
  return [trail, comet];
}
