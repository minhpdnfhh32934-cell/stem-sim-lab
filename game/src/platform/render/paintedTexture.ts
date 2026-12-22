import * as THREE from 'three';

/**
 * A picture painted when the card first asks for it, its canvas let go once the card has its copy:
 * a label nobody has come near costs neither time nor memory (the Physics Lab's 230 labels took
 * 0.7 s of its entry, 4 s with the CPU slowed 4×, and 317 MB of canvases; 2026-12-22, #481). Asked
 * for again (a lost context, or `needsUpdate` once its words changed), it is painted again.
 */
export class PaintedTexture extends THREE.CanvasTexture {
  /** The version the card has, and the one on the canvas (-1: empty). */
  private copied = 0;
  private painted = -1;

  constructor(
    private readonly w: number,
    private readonly h: number,
    private readonly paint: (canvas: HTMLCanvasElement) => void,
  ) {
    super(document.createElement('canvas'));
    this.colorSpace = THREE.SRGBColorSpace;
    this.empty();
    this.onUpdate = () => {
      this.copied = this.version;
      this.empty();
    };
  }

  /** Read by three as it uploads the texture. */
  override get image(): HTMLCanvasElement {
    this.fill();
    return this.source.data;
  }

  /** Painted now, ahead of its upload; nothing if the card has it already. */
  prepare(): void {
    if (this.copied !== this.version) this.fill();
  }

  private fill(): void {
    const canvas = this.source.data;
    if (this.painted === this.version) return; // (its words may change before its upload)
    canvas.width = this.w;
    canvas.height = this.h;
    this.paint(canvas);
    this.painted = this.version;
  }

  private empty(): void {
    this.painted = -1;
    this.source.data.width = 0;
    this.source.data.height = 0;
  }
}
