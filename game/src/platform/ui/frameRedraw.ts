/**
 * A view drawn again at most once a frame, however many events ask for it. Events only mark it;
 * the view's per-frame `update` draws it once if anything did. A scene's stations attaching
 * publish hundreds of `EntityStateChanged` and `ExperimentStationChanged` in one frame, each of
 * which used to rebuild the HUD's prompt or objective there and then (audit, 2026-12-16).
 */
export class FrameRedraw {
  private dirty = false;

  constructor(private readonly draw: () => void) {}

  /** Something the view shows changed: it is drawn at the next `flush`. */
  mark(): void {
    this.dirty = true;
  }

  /** Whether a drawing is waiting. */
  get pending(): boolean {
    return this.dirty;
  }

  /** Draws once if anything was marked since the last drawing; true when it drew. */
  flush(): boolean {
    if (!this.dirty) return false;
    this.dirty = false; // first: a drawing that marks again is drawn at the next frame
    this.draw();
    return true;
  }
}
