import { clamp, type Vec3 } from '../core/math';
import type { GameSystem } from '../core/SystemRunner';
import type { Game } from '../game/Game';
import type { InteractionAction } from '../gameplay/interaction/InteractionSystem';
import { MAX_PITCH } from '../gameplay/player/PlayerSystem';
import { simlabGame, type HandPlay, type SimlabHand } from './net/simlabHost';

/** A turn of 1 from the hands turns the view this fast, walking or on the spot (rad/s, at 1×). */
const TURN_RATE = 1.6;
/** An open hand moved across the whole reach turns the view so far (rad, at 1×). */
const LOOK = { x: 2, y: 1.2 };
/** The camera gives some 25 readings a second: the view closes on them at this rate (1/s). */
const FOLLOW = 18;
/** Walking, the view comes back to level at this rate (1/s): the hand that looked has gone down. */
const LEVEL = 1.5;
/**
 * A fist takes hold of a part once its palm has moved so far (of its reach): closing moves it too. The
 * part goes with what the palm moves past that, so a quick pull is as long at any rate of readings. A
 * slow one is longer when readings are few: `HandleSystem.byHand` goes by the speed in each frame.
 */
const GRIP_START = 0.03;
/** The view turns after the part a hand slides at this rate (1/s), as the mouse's would. */
const WATCH = 5;

/**
 * A fist closed on a part worked by dragging (the lead's choice of 28/12/2026, to be confirmed by the user): moved, it slides the part,
 * as the left mouse button held does; opened in place it was a press, like any other fist. Until it
 * opens the hands do nothing else (`over`: the part was taken from it, a run began).
 */
interface Hold {
  readonly hand: 0 | 1;
  readonly id: number;
  readonly target: string;
  /** The action the mouse's click has there: which of the thing's parts it is. */
  readonly slide: string;
  /**
   * How much of the palm's movement the part has made, and how far the palm is, both from where the fist
   * closed (`HandPlay.hold`): the game may read it only when the palm has gone on.
   */
  x: number;
  y: number;
  to: { readonly x: number; readonly y: number };
  state: 'still' | 'slides' | 'over';
}

/** How long (s) after a fist that found nothing the next one is told so again. */
const SAY_EVERY = 5;

/**
 * What a fist can do to a target now: what E, the second key and a click do, each once. What only
 * looks closer counts where E would be refused.
 */
export function fistActions(interaction: Game['interaction'], target: string): InteractionAction[] {
  const first = interaction.primaryAction(target);
  const second = interaction.secondaryAction(target);
  const click = interaction.ownClickAction(target);
  const can = first !== null && interaction.blockedReason(target, first) === null;
  // What swings or runs is caught at once: it is out of the aim before a button can be pressed.
  if (can && first.id === 'catch') return [first];
  return [
    ...(first ? [first] : []),
    ...(second && !(can && second.extra) ? [second] : []),
    ...(click && click.id !== first?.id && click.id !== second?.id ? [click] : []),
  ];
}

/** One thing a fist can do now, in the prompt's words. */
export interface HandOption {
  readonly id: string;
  readonly label: string;
  readonly repeats: boolean;
  run(): void;
}

/**
 * What a fist asks where E, the second key and a click do different things (the lead's choice of
 * 28/12/2026, to be confirmed by the user): shown as buttons (ui/HandChoice.ts) that the hand presses
 * as on any panel. It stands only while the same part is aimed at with the same thing in hand and
 * can do the same (a knob turned over and over keeps its buttons).
 */
export interface HandChoice {
  readonly target: string | null;
  /** Which part of it (`InteractionSystem.focusedPart`): a board's switch is not its rheostat. */
  readonly part: string | null;
  readonly held: string | null;
  readonly options: readonly HandOption[];
}

/**
 * Hands before the camera (2026-12-17), read by SimLab around the game: a raised index finger
 * walks, an open hand looks, a fist presses `interact`, and a fist swung forward throws, sideways steps
 * through the hotbar, quickly up jumps — and one closed on a part worked by dragging holds it until
 * it opens (`Hold`) — through the same `InputState` as the
 * keys, the mouse and the gamepad, which all go on working. Menus and panels are not driven by it:
 * while one is open (`panelOpen`) the hands leave the world alone, and over a panel the hand is a
 * pointer instead (handCursor.ts).
 */
export class HandInput implements GameSystem {
  readonly id = 'hand-input';
  readonly readsInput = true;
  private seen: HandPlay | null = null;
  /** The part of the look not yet shown. */
  private readonly owed = { x: 0, y: 0 };
  private walking = false;
  /** Commands that accumulated while a menu or panel was showing are not played after it closes. */
  private hidden = false;
  /**
   * The fist that waits for its hand to open, to put down what is held. That hand gone (its fist closed no
   * more, nor told to have opened), the other one's next opening does it: `otherOpened` are those before.
   */
  private waits: { hand: 0 | 1; id: number; otherOpened: number } | null = null;

  private asked: HandChoice | null = null;
  /**
   * What was pressed in the choice, done as the next frame begins, like a key, or once what plays has
   * ended; and which hand pressed it (`HandPlay.cursor`; null: none, the mouse): it is not done for
   * another one.
   */
  private picked: { readonly option: HandOption; readonly hand: number | null } | null = null;
  /** Seconds played, and when a fist was last told that nothing is there. */
  private clock = 0;
  private saidAt = -Infinity;
  private hold: Hold | null = null;
  /** What a fist slid when its hand opened: closed again within a moment, that same fist slides it on. */
  private slid: Hold | null = null;
  private readonly grip = { x: 0, y: 0 };
  private readonly part: Vec3 = [0, 0, 0];

  constructor(
    private readonly game: Game,
    /** A panel other than the choice of this system is open. */
    private readonly panelOpen: () => boolean,
    private readonly read: SimlabHand['play'] = (shows) => simlabGame()?.hand?.play(shows) ?? null,
  ) {}

  /** The choice a fist opened, or null. To all others it is a panel. */
  get choice(): HandChoice | null {
    return this.asked;
  }

  /** `hand`: null for the mouse; else the hand that is the pointer now, if one is. */
  pick(option: HandOption, hand = this.seen?.cursor?.revision ?? null): void {
    this.picked = { option, hand };
  }

  cancel(): void {
    this.asked = null;
    this.picked = null;
  }

  update(dt: number): void {
    const { input, state, config } = this.game;
    this.clock += dt;
    // The last of a hold's way was made in the frame before.
    if (!this.hold) input.grip = null;
    const { phase, paused } = state.session;
    const menu = phase !== 'playing' || paused;
    const covered = menu || this.panelOpen();
    const shows = menu ? 'menu' : covered || this.asked ? 'panel' : 'world';
    const play = this.read(shows);
    input.handsOn = play !== null;
    // Asked of a hand that plays, and of that person: else what was pressed is forgotten with it.
    if (!play || covered || (this.seen ?? play).person !== play.person) this.cancel();
    else if (this.asked) this.answer(this.asked, play);
    if (!play || shows !== 'world') {
      // What the hands did meanwhile is not made up for later.
      this.seen = play;
      if (shows !== 'world') this.hidden = true;
      this.letGo();
      return;
    }
    let before = this.hidden ? play : (this.seen ?? play);
    if (before.person !== play.person) {
      // Another person: what the one before asked for last, or still holds, is not theirs.
      this.letGo();
      before = play;
    }
    this.hidden = false;
    this.seen = play;

    if (this.hold) {
      this.slide(this.hold, play, dt);
      return;
    }
    if (this.slid && this.slideOn(this.slid, play)) return;
    const held = this.game.interaction.heldEntity;
    if (!held) this.waits = null;
    for (const i of [0, 1] as const) {
      if (play.usesByHand[i] <= before.usesByHand[i]) continue;
      if (held) {
        this.waits ??= { hand: i, id: play.usesByHand[i], otherOpened: Infinity };
      } else if (this.takeHold(i, play, dt)) return;
      else this.use();
    }
    if (this.waits) {
      const { waits } = this;
      const other = waits.hand === 0 ? 1 : 0;
      const openings = play.opened[other];
      if (play.closed[waits.hand] || before.closed[waits.hand]) waits.otherOpened = openings;
      // Gone before the game saw it closed: from the other hand's fist on.
      else if (play.closed[other]) waits.otherOpened = Math.min(waits.otherOpened, openings);
      if (play.opened[waits.hand] >= waits.id || openings > waits.otherOpened) {
        this.waits = null;
        this.use();
      }
    }
    // A swing cancels it: the hand that swung is not told to have opened.
    if (play.throws > before.throws || play.jumps > before.jumps || play.items !== before.items) {
      this.waits = null;
    }
    if (this.asked) {
      this.stand();
      return;
    }
    for (let items = play.items - before.items; items !== 0; items -= Math.sign(items)) {
      this.game.inventory.step(items > 0 ? 1 : -1);
    }
    if (play.jumps > before.jumps) input.tap('jump');
    // `throw` is also the left click of empty hands, and the trigger of the fire extinguisher.
    if (play.throws > before.throws && held?.item.physical.throwable) input.tap('throw');
    if (play.walk !== 0) {
      this.walking = true;
      input.stickX = 0;
      input.stickY = -play.walk;
      input.turnPitch -= state.player.pitch * Math.min(1, LEVEL * dt);
    } else if (this.walking) this.stopWalking();
    // With auto-run the run key walks: it is held for as long as the hands do not run.
    input.handRun = this.game.controls.runMode === 'auto' ? play.walk !== 0 && !play.run : play.run;

    this.owed.x += (play.lookX - before.lookX) * LOOK.x;
    this.owed.y += (play.lookY - before.lookY) * LOOK.y;
    const part = Math.min(1, FOLLOW * dt);
    const x = this.owed.x * part;
    const sense = (config.input.invertY ? 1 : -1) * this.game.controls.lookSensitivity;
    const { pitch } = state.player;
    const to = pitch + this.owed.y * part * sense;
    const end = clamp(to, -MAX_PITCH, MAX_PITCH);
    const y = (end - pitch) / sense;
    this.owed.x -= x;
    this.owed.y -= y;
    // Past its limit the view does not follow: an arm let down takes back only what was seen.
    if (end !== to) this.owed.y = clamp(this.owed.y, 0, play.fall * LOOK.y);
    // As mouse pixels: the look sensitivity (PlayerSystem) applies to them as to the mouse's.
    const px = 1 / config.input.mouseSensitivity;
    input.addLook((x + play.turn * TURN_RATE * dt) * px, y * px);
  }

  dispose(): void {
    this.letGo();
    this.cancel();
    this.hidden = false;
  }

  /**
   * What a fist does here: the one thing there is, by its own key, or it asks which. With nothing
   * aimed at it is E, which also stands up, puts down and goes on with a talk.
   */
  private use(): void {
    const { interaction, input } = this.game;
    const target = interaction.focused?.id ?? null;
    const options = this.optionsAt(target);
    const [only] = options;
    if (options.length > 1) {
      this.asked = { target, part: interaction.focusedPart, held: interaction.heldId, options };
    } else if (target !== null && only) {
      // By its own key, so that a refusal and a hand that acts are as with the key.
      if (only.id === interaction.primaryAction(target)?.id) input.tap('interact');
      else input.tap(only.id === interaction.secondaryAction(target)?.id ? 'secondary' : 'throw');
    } else {
      input.tap('interact');
      this.sayNothing();
    }
  }

  /** What a fist can do with `target` aimed at (null: nothing is) and what is in the hand. */
  private optionsAt(target: string | null): HandOption[] {
    const { interaction, tablet, phone, texts: t, state, input } = this.game;
    if (tablet.holding && !(target && interaction.primaryAction(target))) {
      return [
        {
          id: 'open-tablet',
          label: t.ui('tablet.open', 'Open the tablet'),
          repeats: false,
          run: () => input.tap('interact'),
        },
        {
          id: 'set-down',
          label: t.ui('hud.setDown', 'Set down'),
          repeats: false,
          run: () => input.tap('secondary'),
        },
      ];
    }
    if (target === null || phone.out || state.player.rest) return [];
    return fistActions(interaction, target).map((action) => ({
      id: action.id,
      label: action.label,
      repeats: action.repeats === true,
      run: () => interaction.perform(target, action.id),
    }));
  }

  /** A fist that found nothing to do says so, but not at every try. */
  private sayNothing(): void {
    const { interaction, phone, papers, actions, state, events, texts: t } = this.game;
    const busy =
      interaction.heldId !== null ||
      phone.out ||
      papers.chosen !== null ||
      actions.busy ||
      state.player.rest ||
      (state.session.conversation ?? null) !== null;
    if (busy || this.clock - this.saidAt < SAY_EVERY) return;
    this.saidAt = this.clock;
    events.publish('GameNotice', {
      text: t.ui('hand.nothing', 'Nothing to hold here yet. Look straight at a thing first.'),
    });
  }

  /** A frame of the choice: what the hand pressed is done; it closes with that, or as it no longer holds. */
  private answer(asked: HandChoice, { pointer }: HandPlay): void {
    const { interaction, actions } = this.game;
    if ((this.picked?.hand ?? pointer) !== pointer) this.picked = null;
    const aimed = () => interaction.focusedPart === asked.part && interaction.heldId === asked.held;
    // Looked away while something plays: what waits for its end is dropped, not kept for a look back.
    if (!aimed()) {
      this.cancel();
      return;
    }
    if (actions.busy) return;
    const option = this.picked?.option;
    this.picked = null;
    const ids = (options: readonly HandOption[]) => options.map((o) => o.id).join();
    const same = () =>
      aimed() &&
      (asked.options.some((o) => o.repeats) ||
        ids(this.optionsAt(asked.target)) === ids(asked.options));
    if (option && same()) option.run();
    if ((option && !option.repeats) || !same()) this.asked = null;
  }

  /**
   * Whether hand `i`'s new fist closed on a part worked by dragging: it holds it from now on, and what it
   * has moved by this first frame counts, as the next one may read that it opened.
   */
  private takeHold(i: 0 | 1, play: HandPlay, dt: number): boolean {
    const { interaction } = this.game;
    const target = interaction.focused?.id;
    const { hold } = play;
    if (target === undefined || hold?.hand !== i || hold.id !== play.usesByHand[i]) return false;
    const part = interaction.clickAction(target);
    if (!part?.clickOnly) return false;
    const { id } = hold;
    this.hold = { hand: i, id, target, slide: part.id, x: 0, y: 0, to: hold, state: 'still' };
    this.slide(this.hold, play, dt);
    return true;
  }

  /** What the fist closed on is still what is aimed at (the mouse turns the view too). */
  private aimedAt({ target, slide }: Hold): boolean {
    const { interaction } = this.game;
    return interaction.focused?.id === target && interaction.clickAction(target)?.id === slide;
  }

  /** A frame of a hand closed on a part: it slides, or the hand opened (or is lost) and lets go. */
  private slide(hold: Hold, play: HandPlay, dt: number): void {
    const { input, handles, interaction } = this.game;
    this.stand();
    const now = play.hold;
    if (now?.hand !== hold.hand || now.id !== hold.id) {
      this.hold = null;
      if (hold.state === 'slides') {
        // The rest of its way in this frame; the part is let go of as the next one begins.
        this.grip.x = hold.to.x - hold.x;
        this.grip.y = hold.to.y - hold.y;
        this.slid = hold;
      } else if (
        hold.state === 'still' &&
        play.opened[hold.hand] >= hold.id &&
        this.aimedAt(hold)
      ) {
        // Nothing else to do there: the mouse's click on the part.
        if (interaction.primaryAction(hold.target)) this.use();
        else input.tap('throw');
      }
      return;
    }
    hold.to = now;
    if (hold.state === 'still') {
      const far = Math.hypot(now.x - hold.x, now.y - hold.y);
      if (far < GRIP_START) return;
      // Something else is aimed at by now, or the mouse holds its own button: this fist takes nothing.
      if (this.aimedAt(hold) && !input.isHeld('throw')) {
        const start = GRIP_START / far;
        hold.x += (now.x - hold.x) * start;
        hold.y += (now.y - hold.y) * start;
        this.grab(hold);
      } else hold.state = 'over';
      return;
    }
    if (hold.state === 'over') return;
    if (!handles.heldAt(this.part)) {
      this.dropHold();
      hold.state = 'over';
      this.hold = hold;
      return;
    }
    const share = Math.min(1, FOLLOW * dt);
    this.grip.x = (now.x - hold.x) * share;
    this.grip.y = (now.y - hold.y) * share;
    hold.x += this.grip.x;
    hold.y += this.grip.y;
    const { position, eyeHeight, yaw, pitch } = this.game.state.player;
    const dx = this.part[0] - position[0];
    const dz = this.part[2] - position[2];
    const turn = Math.atan2(-dx, -dz) - yaw;
    const rise = Math.atan2(this.part[1] - position[1] - eyeHeight, Math.hypot(dx, dz));
    const watch = Math.min(1, WATCH * dt);
    input.turnYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * watch;
    input.turnPitch += (clamp(rise, -MAX_PITCH, MAX_PITCH) - pitch) * watch;
  }

  /** The part goes with the closed hand from here on: taken by the mouse's click, held by the hand. */
  private grab(hold: Hold): void {
    const { input } = this.game;
    hold.state = 'slides';
    this.hold = hold;
    this.grip.x = 0;
    this.grip.y = 0;
    input.grip = this.grip;
    input.tap('throw');
  }

  /** The fist that slid a part is told again after a slip (`HandPlay.hold`): it slides it on, if it may. */
  private slideOn(slid: Hold, play: HandPlay): boolean {
    const { interaction, input } = this.game;
    const { hand, id, target } = slid;
    const now = play.hold;
    if (now?.hand !== hand || now.id !== id) return false;
    this.slid = null;
    const part = this.aimedAt(slid) ? interaction.clickAction(target) : null;
    if (!part || interaction.blockedReason(target, part) || input.isHeld('throw')) return false;
    this.stand();
    this.grab({ ...slid, x: now.x, y: now.y, to: now });
    return true;
  }

  private dropHold(): void {
    this.game.input.grip = null;
    this.hold = null;
  }

  /** The camera off, a menu open or the game closing: nothing the hands held stays held. */
  private letGo(): void {
    this.dropHold();
    this.slid = null;
    this.stand();
    this.waits = null;
  }

  private stand(): void {
    if (this.walking) this.stopWalking();
    this.game.input.handRun = false;
    this.owed.x = 0;
    this.owed.y = 0;
  }

  private stopWalking(): void {
    this.walking = false;
    this.game.input.stickX = 0;
    this.game.input.stickY = 0;
  }
}
