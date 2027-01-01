import type { InputAction } from '../../core/config';

/**
 * Device-independent input for one frame: which actions are held, which were pressed this
 * frame, and accumulated look delta. The platform layer writes it (keyboard/mouse today,
 * gamepad/VR later); gameplay only reads it.
 */
export class InputState {
  private readonly held = new Set<InputAction>();
  private readonly pressed = new Set<InputAction>();
  private readonly taps = new Set<InputAction>();
  lookDeltaX = 0;
  lookDeltaY = 0;
  /**
   * An analog stick for walking (a touch screen's, a gamepad's): right and down, −1…1 each; 0, 0
   * when none is pushed (the walking keys then). Held as written: the device sets it back.
   */
  stickX = 0;
  stickY = 0;
  /** The run key as the hands before the camera hold it: letting it go never lets go of a real key. */
  handRun = false;
  /**
   * How far a closed hand before the camera drew the part it holds this frame, right and down, in
   * widths and heights of its reach (HandleSystem); null: no hand holds one, a part follows the view.
   * It holds the part by itself, not by the mouse's button, which stays the mouse's to press.
   */
  grip: { x: number; y: number } | null = null;
  /** Hands before the camera play now: what they aim at may lie a little beside (InteractionSystem). */
  handsOn = false;
  /** Turns this frame in radians, as the device turned (a gyroscope): left and up positive. */
  turnYaw = 0;
  turnPitch = 0;

  press(action: InputAction): void {
    if (!this.held.has(action)) this.pressed.add(action);
    this.held.add(action);
    this.taps.delete(action);
  }

  /** A press of a hand before the camera: nothing holds it, so nothing of a real key is let go of. */
  tap(action: InputAction): void {
    // A key pressed in this frame stays the key's, also when it was let go of again.
    if (this.held.has(action) || this.pressed.has(action)) return;
    this.pressed.add(action);
    this.taps.add(action);
  }

  /** Forgets what a hand pressed in this frame. */
  dropTaps(): void {
    for (const action of this.taps) this.pressed.delete(action);
  }

  release(action: InputAction): void {
    this.held.delete(action);
  }

  addLook(dx: number, dy: number): void {
    this.lookDeltaX += dx;
    this.lookDeltaY += dy;
  }

  isHeld(action: InputAction): boolean {
    return this.held.has(action);
  }

  wasPressed(action: InputAction): boolean {
    return this.pressed.has(action);
  }

  /** Called once after all systems updated: clears per-frame edges and look delta. */
  endFrame(): void {
    this.pressed.clear();
    this.taps.clear();
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.turnYaw = 0;
    this.turnPitch = 0;
  }

  /** Drops everything, e.g. when the window loses focus, so no key stays stuck down. */
  reset(): void {
    this.held.clear();
    this.stickX = 0;
    this.stickY = 0;
    this.handRun = false;
    this.grip = null;
    this.handsOn = false;
    this.endFrame();
  }
}
