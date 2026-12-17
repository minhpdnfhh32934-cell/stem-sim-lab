import type { GameSystem } from '../core/SystemRunner';
import type { Game } from '../game/Game';
import { simlabGame, type HandPlay } from './net/simlabHost';

/** The arm moved all the way sideways turns the view this fast while walking (rad/s, at 1×). */
const TURN_RATE = 1.6;
/** An open hand moved across the whole reach turns the view so far (rad, at 1×). */
const LOOK = { x: 2, y: 1.2 };
/** The camera gives some 25 readings a second: the view closes on them at this rate (1/s). */
const FOLLOW = 18;
/** Walking, the view comes back to level at this rate (1/s): the hand that looked has gone down. */
const LEVEL = 1.5;

/**
 * Hands before the camera (2026-12-17), read by SimLab around the game: a raised index finger
 * walks, an open hand looks, a fist presses `interact` — through the same `InputState` as the
 * keys, the mouse and the gamepad, which all go on working. Menus and panels are not driven by it:
 * while one is open (`panelOpen`) the hands do nothing.
 */
export class HandInput implements GameSystem {
  readonly id = 'hand-input';
  readonly readsInput = true;
  private seen: HandPlay | null = null;
  /** The part of the look not yet shown. */
  private readonly owed = { x: 0, y: 0 };
  private walking = false;
  private running = false;
  private using = false;

  constructor(
    private readonly game: Game,
    private readonly panelOpen: () => boolean,
    private readonly read: (heard: boolean) => HandPlay | null = (heard) =>
      simlabGame()?.hand?.play(heard) ?? null,
  ) {}

  update(dt: number): void {
    const { input, state, config } = this.game;
    if (this.using) input.release('interact');
    this.using = false;
    const { phase, paused } = state.session;
    const heard = phase === 'playing' && !paused && !this.panelOpen();
    const play = this.read(heard);
    if (!play || !heard) {
      // What the hands did meanwhile is not made up for later.
      this.seen = play;
      this.letGo();
      return;
    }
    const before = this.seen ?? play;
    this.seen = play;

    if (play.uses > before.uses) {
      input.press('interact');
      this.using = true;
    }
    if (play.walk !== 0) {
      this.walking = true;
      input.stickX = 0;
      input.stickY = -play.walk;
      input.turnPitch -= state.player.pitch * Math.min(1, LEVEL * dt);
    } else if (this.walking) this.stopWalking();
    if (play.run !== this.running) {
      if (play.run) input.press('run');
      else input.release('run');
      this.running = play.run;
    }

    this.owed.x += (play.lookX - before.lookX) * LOOK.x;
    this.owed.y += (play.lookY - before.lookY) * LOOK.y;
    const part = Math.min(1, FOLLOW * dt);
    const x = this.owed.x * part;
    const y = this.owed.y * part;
    this.owed.x -= x;
    this.owed.y -= y;
    // As mouse pixels: the look sensitivity (PlayerSystem) applies to them as to the mouse's.
    const px = 1 / config.input.mouseSensitivity;
    input.addLook((x + play.turn * TURN_RATE * dt) * px, y * px);
  }

  dispose(): void {
    if (this.using) this.game.input.release('interact');
    this.letGo();
  }

  /** The camera off, a menu open or the game closing: nothing the hands held stays held. */
  private letGo(): void {
    if (this.walking) this.stopWalking();
    if (this.running) this.game.input.release('run');
    this.running = false;
    this.owed.x = 0;
    this.owed.y = 0;
  }

  private stopWalking(): void {
    this.walking = false;
    this.game.input.stickX = 0;
    this.game.input.stickY = 0;
  }
}
