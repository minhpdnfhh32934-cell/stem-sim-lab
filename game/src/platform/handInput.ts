import type { InputAction } from '../core/config';
import { clamp } from '../core/math';
import type { GameSystem } from '../core/SystemRunner';
import type { Game } from '../game/Game';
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
 * Hands before the camera (2026-12-17), read by SimLab around the game: a raised index finger
 * walks, an open hand looks, a fist presses `interact`, and a fist swung forward throws, sideways steps
 * through the hotbar, quickly up jumps — through the same `InputState` as the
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
  /** The hand holds 'run', not a key or the gamepad. */
  private running = false;
  /** What a hand pressed last frame: each sign is one press. */
  private readonly pressed: InputAction[] = [];
  /** Commands that accumulated while a menu or panel was showing are not played after it closes. */
  private hidden = false;
  /**
   * A fist closed on something held waits until it is seen to open: it may be about to swing, and E
   * would put the thing down first. One lost from sight (a quick swing often is) puts nothing down.
   * Its number in `uses`; 0: none.
   */
  private waits = 0;
  /** A fist begun while the world was hidden cannot press use until that hand has opened. */
  private readonly needsOpen: [boolean, boolean] = [false, false];
  /** Whether each hand was already closed in the previous game frame. */
  private readonly wasClosed: [boolean, boolean] = [false, false];

  constructor(
    private readonly game: Game,
    private readonly panelOpen: () => boolean,
    private readonly read: SimlabHand['play'] = (shows) => simlabGame()?.hand?.play(shows) ?? null,
  ) {}

  update(dt: number): void {
    const { input, state, config } = this.game;
    this.release();
    const { phase, paused } = state.session;
    const shows = phase !== 'playing' || paused ? 'menu' : this.panelOpen() ? 'panel' : 'world';
    const play = this.read(shows);
    const returning = this.hidden && shows === 'world';
    if (play) {
      for (const i of [0, 1] as const) {
        if (shows !== 'world' || returning) this.needsOpen[i] = !!play.closed[i];
        else if (!play.closed[i]) this.needsOpen[i] = false;
      }
    }
    if (!play || shows !== 'world') {
      // What the hands did meanwhile is not made up for later.
      this.seen = play;
      if (play) for (const i of [0, 1] as const) this.wasClosed[i] = !!play.closed[i];
      if (shows !== 'world') this.hidden = true;
      this.letGo();
      return;
    }
    const before = this.hidden ? play : (this.seen ?? play);
    const perHandUses = before.fistUses !== undefined && play.fistUses !== undefined;
    const started = [0, 1].map((i) => {
      const beforeUse = before.fistUses?.[i];
      const currentUse = play.fistUses?.[i];
      return beforeUse !== undefined && currentUse !== undefined
        ? currentUse > beforeUse
        : !!play.closed[i] && !this.wasClosed[i];
    });
    this.hidden = false;
    this.seen = play;

    const held = this.game.interaction.heldEntity;
    if (!held) this.waits = 0;
    if (play.uses > before.uses) {
      const allowed = perHandUses
        ? started.some((isNew, i) => isNew && !this.needsOpen[i])
        : !this.needsOpen.some(Boolean);
      if (allowed) {
        if (held) this.waits = play.uses;
        else this.press('interact');
      }
    }
    for (const i of [0, 1] as const) this.wasClosed[i] = !!play.closed[i];
    if (this.waits && play.opened.includes(this.waits)) {
      this.waits = 0;
      this.press('interact');
    }
    for (let items = play.items - before.items; items !== 0; items -= Math.sign(items)) {
      this.game.inventory.step(items > 0 ? 1 : -1);
    }
    if (play.jumps > before.jumps) this.press('jump');
    // `throw` is also the left click of empty hands, and the trigger of the fire extinguisher.
    if (play.throws > before.throws && held?.item.physical.throwable) this.press('throw');
    if (play.walk !== 0) {
      this.walking = true;
      input.stickX = 0;
      input.stickY = -play.walk;
      input.turnPitch -= state.player.pitch * Math.min(1, LEVEL * dt);
    } else if (this.walking) this.stopWalking();
    if (play.run && !input.isHeld('run')) {
      input.press('run');
      this.running = true;
    } else if (!play.run && this.running) {
      input.release('run');
      this.running = false;
    }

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
    this.release();
    this.letGo();
    this.hidden = false;
    this.needsOpen.fill(false);
    this.wasClosed.fill(false);
  }

  private press(action: InputAction): void {
    // Held down by a key, the mouse or the gamepad: it is not the hand's to let go of.
    if (this.game.input.isHeld(action)) return;
    this.game.input.press(action);
    this.pressed.push(action);
  }

  private release(): void {
    for (const action of this.pressed) this.game.input.release(action);
    this.pressed.length = 0;
  }

  /** The camera off, a menu open or the game closing: nothing the hands held stays held. */
  private letGo(): void {
    if (this.walking) this.stopWalking();
    if (this.running) this.game.input.release('run');
    this.running = false;
    this.waits = 0;
    this.owed.x = 0;
    this.owed.y = 0;
  }

  private stopWalking(): void {
    this.walking = false;
    this.game.input.stickX = 0;
    this.game.input.stickY = 0;
  }
}
