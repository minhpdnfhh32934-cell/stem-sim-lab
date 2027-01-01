import { Disposables } from '../core/EventBus';
import { clamp, type Vec3 } from '../core/math';
import type { GameSystem } from '../core/SystemRunner';
import type { Game } from '../game/Game';
import type { InteractionAction } from '../gameplay/interaction/InteractionSystem';
import { MAX_PITCH } from '../gameplay/player/PlayerSystem';
import { simlabGame, type HandPlay, type HandReading, type SimlabHand } from './net/simlabHost';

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
   * closed (`HandReading.hold`).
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
  /** The last reading gone through. */
  private seen: (HandReading & Partial<HandPlay>) | null = null;
  /** The part of the look not yet shown. */
  private readonly owed = { x: 0, y: 0 };
  private walking = false;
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
  /** What `world` was last told from, how often that has changed, and how often as a choice was asked. */
  private state = '';
  private changes = 0;
  private askedAt = 0;
  /** Seconds played, and when a fist was last told that nothing is there. */
  private clock = 0;
  private saidAt = -Infinity;
  private hold: Hold | null = null;
  /** What a fist slid when its hand opened: closed again within a moment, that same fist slides it on. */
  private slid: Hold | null = null;
  private readonly grip = { x: 0, y: 0 };
  private readonly part: Vec3 = [0, 0, 0];
  private readonly undo = new Disposables();

  constructor(
    private readonly game: Game,
    /** A panel other than the choice of this system is open. */
    private readonly panelOpen: () => boolean,
    private readonly simlab: () => Pick<SimlabHand, 'play' | 'watch' | 'stop'> | null = () =>
      simlabGame()?.hand ?? null,
  ) {}

  init(): void {
    // Through a door in the middle of a frame: what a hand pressed was for the room it left.
    this.undo.add(this.game.events.subscribe('SceneEntered', () => this.game.input.dropTaps()));
    // Back in the main menu nobody plays: the camera goes off, as SimLab does when a lesson is left.
    this.undo.add(
      this.game.events.subscribe('SceneLoaded', ({ kind }) => {
        if (kind === 'menu') this.simlab()?.stop();
      }),
    );
  }

  /**
   * Which world is shown now: one more through a door, two more or above after a menu, a panel or a choice
   * (its coming and its going each count; SimLab lets a walk go on through a door only), null while one
   * covers it. What the hands do is for the world shown as it is read: SimLab asks as a reading comes
   * (`HandReading.world`), the game in every frame. It is asked for, not told: a panel (or a pause) that
   * comes and goes with no reading and no frame in between is not seen.
   */
  readonly world = (): number | null => {
    const { sceneId, phase, paused } = this.game.state.session;
    const covered = phase !== 'playing' || paused || this.panelOpen();
    const state = `${sceneId} ${covered} ${this.asked !== null}`;
    if (state !== this.state) this.changes++;
    this.state = state;
    return covered || this.asked ? null : this.changes;
  };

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
    const world = this.world();
    const menu = phase !== 'playing' || paused;
    const simlab = this.simlab();
    simlab?.watch(this.world);
    const play = simlab?.play(menu ? 'menu' : world === null ? 'panel' : 'world') ?? null;
    input.handsOn = play !== null;
    // Asked here, of a hand that plays, and of that person: else what was pressed is forgotten with it.
    const another = (this.seen ?? play)?.person !== play?.person;
    if (!play || another || this.changes !== this.askedAt) this.cancel();
    else if (this.asked) this.answer(this.asked, play);
    if (!play || world === null) {
      // What the hands did meanwhile is not made up for later.
      this.seen = play;
      this.letGo();
      return;
    }
    // Only what was read in this world, of the person who is there now, is for it.
    const ours = (reading: HandReading) =>
      reading.world === world && reading.person === play.person;
    // From where the counts go on: the first reading here, also after the camera stood still.
    this.seen ??= play.readings?.find(ours) ?? play;
    // Through a door the walk goes on until the hands are read there (never long: `play` goes stale).
    if (!ours(this.seen))
      this.letGo(this.seen.world === world - 1 && this.seen.person === play.person);
    if (!this.game.interaction.heldEntity) this.waits = null;
    const slides = this.hold?.state === 'slides';
    // Each reading since the last frame in its turn, so what the hands do is the same at any frame rate.
    for (const next of play.readings ?? [play]) {
      const last = this.seen;
      if (next.n <= last.n) continue;
      this.seen = next;
      // The first one of a world, or of a person, only says from where the counts go on.
      if (ours(last) && ours(next) && this.heed(last, next)) break;
    }
    if (!ours(this.seen)) return;
    if (this.hold || this.asked || input.grip) {
      this.stand();
      if (slides && this.hold) this.pull(this.hold, dt);
      return;
    }
    const now = this.seen;
    if (now.walk !== 0) {
      this.walking = true;
      input.stickX = 0;
      input.stickY = -now.walk;
      input.turnPitch -= state.player.pitch * Math.min(1, LEVEL * dt);
    } else if (this.walking) this.stopWalking();
    // With auto-run the run key walks: it is held for as long as the hands do not run.
    input.handRun = this.game.controls.runMode === 'auto' ? now.walk !== 0 && !now.run : now.run;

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
    if (end !== to) this.owed.y = clamp(this.owed.y, 0, now.fall * LOOK.y);
    // As mouse pixels: the look sensitivity (PlayerSystem) applies to them as to the mouse's.
    const px = 1 / config.input.mouseSensitivity;
    input.addLook((x + now.turn * TURN_RATE * dt) * px, y * px);
  }

  dispose(): void {
    this.undo.dispose();
    this.letGo();
    this.cancel();
  }

  /**
   * What the hands ask for in the reading `now`, the one after `before`. True: the world answers it first
   * (a thing pressed is in the hand from then on), and the readings after it wait for the next frame.
   */
  private heed(before: HandReading, now: HandReading): boolean {
    if (this.hold) return this.follow(this.hold, now);
    if (this.slid && this.slideOn(this.slid, now)) return true;
    const { interaction, inventory, input } = this.game;
    const held = interaction.heldEntity;
    const [thrown, jumped] = [now.throws > before.throws, now.jumps > before.jumps];
    const swung = thrown || jumped || now.items !== before.items;
    let asks = swung;
    for (const i of [0, 1] as const) {
      if (now.usesByHand[i] <= before.usesByHand[i]) continue;
      if (held) this.waits ??= { hand: i, id: now.usesByHand[i], otherOpened: Infinity };
      else if (this.takeHold(i, now)) return asks;
      else {
        this.use();
        asks = true;
      }
    }
    // A swing cancels it: the hand that swung is not told to have opened.
    if (swung) this.waits = null;
    const { waits } = this;
    if (waits) {
      const other = waits.hand === 0 ? 1 : 0;
      const openings = now.opened[other];
      if (now.closed[waits.hand]) waits.otherOpened = openings;
      // Its closing was never read (no frame for over a second): from the other hand's fist on.
      else if (now.closed[other]) waits.otherOpened = Math.min(waits.otherOpened, openings);
      if (now.opened[waits.hand] >= waits.id || openings > waits.otherOpened) {
        this.waits = null;
        this.use();
        asks = true;
      }
    }
    if (this.asked) return true;
    for (let items = now.items - before.items; items !== 0; items -= Math.sign(items)) {
      inventory.step(items > 0 ? 1 : -1);
    }
    if (jumped) input.tap('jump');
    // `throw` is also the left click of empty hands, and the trigger of the fire extinguisher.
    if (thrown && held?.item.physical.throwable) input.tap('throw');
    this.owed.x += (now.lookX - before.lookX) * LOOK.x;
    this.owed.y += (now.lookY - before.lookY) * LOOK.y;
    return asks;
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
      this.world(); // covered from here on, though it may be closed again before the next frame
      this.askedAt = this.changes;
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

  /** Whether hand `i`'s new fist closed on a part worked by dragging: it holds it from now on. */
  private takeHold(i: 0 | 1, { hold, usesByHand }: HandReading): boolean {
    const { interaction } = this.game;
    const target = interaction.focused?.id;
    if (target === undefined || hold?.hand !== i || hold.id !== usesByHand[i]) return false;
    const part = interaction.clickAction(target);
    if (!part?.clickOnly) return false;
    const { id } = hold;
    this.hold = { hand: i, id, target, slide: part.id, x: 0, y: 0, to: hold, state: 'still' };
    return true;
  }

  /** What the fist closed on is still what is aimed at (the mouse turns the view too). */
  private aimedAt({ target, slide }: Hold): boolean {
    const { interaction } = this.game;
    return interaction.focused?.id === target && interaction.clickAction(target)?.id === slide;
  }

  /**
   * A reading of a hand closed on a part: it goes on, takes the part along, or the hand opened (or is lost)
   * and lets go. True: the world answers first.
   */
  private follow(hold: Hold, { hold: now, opened }: HandReading): boolean {
    const { input, interaction } = this.game;
    if (now?.hand !== hold.hand || now.id !== hold.id) {
      this.hold = null;
      if (hold.state === 'slides') {
        // The rest of its way in this frame; the part is let go of as the next one begins.
        this.grip.x = hold.to.x - hold.x;
        this.grip.y = hold.to.y - hold.y;
        this.slid = hold;
      } else if (hold.state === 'still' && opened[hold.hand] >= hold.id && this.aimedAt(hold)) {
        // Nothing else to do there: the mouse's click on the part.
        if (interaction.primaryAction(hold.target)) this.use();
        else input.tap('throw');
      }
      return true;
    }
    hold.to = now;
    if (hold.state !== 'still') return false;
    const far = Math.hypot(now.x, now.y);
    if (far < GRIP_START) return false;
    // Something else is aimed at by now, or the mouse holds its own button: this fist takes nothing.
    if (!this.aimedAt(hold) || input.isHeld('throw')) {
      hold.state = 'over';
      return false;
    }
    hold.x = (now.x * GRIP_START) / far;
    hold.y = (now.y * GRIP_START) / far;
    this.grab(hold);
    return true;
  }

  /** A frame of the part going with the hand, and of the view after it. */
  private pull(hold: Hold, dt: number): void {
    const { input, handles } = this.game;
    const { to } = hold;
    if (!handles.heldAt(this.part)) {
      this.dropHold();
      hold.state = 'over';
      this.hold = hold;
      return;
    }
    const share = Math.min(1, FOLLOW * dt);
    this.grip.x = (to.x - hold.x) * share;
    this.grip.y = (to.y - hold.y) * share;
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

  /** The fist that slid a part is told again after a slip (`HandReading.hold`): it slides it on, if it may. */
  private slideOn(slid: Hold, { hold: now }: HandReading): boolean {
    const { interaction, input } = this.game;
    const { hand, id, target } = slid;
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
  private letGo(walksOn = false): void {
    this.dropHold();
    this.slid = null;
    this.waits = null;
    if (walksOn) this.owed.x = this.owed.y = 0;
    else this.stand();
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
