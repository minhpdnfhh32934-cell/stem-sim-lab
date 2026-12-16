import { POSE, type PoseLandmark, type TapFrame } from './types';

type Bone = readonly [number, number];

/** The palm and the five fingers, between MediaPipe's 21 hand joints. */
export const HAND_BONES: readonly Bone[] = [
  ...[1, 5, 9, 13, 17].flatMap((base): Bone[] => [
    [base, base + 1],
    [base + 1, base + 2],
    [base + 2, base + 3],
  ]),
  [0, 1],
  [0, 5],
  [5, 9],
  [9, 13],
  [13, 17],
  [0, 17],
];

const ARM_BONES: readonly Bone[] = [
  [POSE.LEFT_SHOULDER, POSE.RIGHT_SHOULDER],
  [POSE.LEFT_SHOULDER, POSE.LEFT_ELBOW],
  [POSE.LEFT_ELBOW, POSE.LEFT_WRIST],
  [POSE.RIGHT_SHOULDER, POSE.RIGHT_ELBOW],
  [POSE.RIGHT_ELBOW, POSE.RIGHT_WRIST],
];

/** As `armOf`: below this the tracker only guesses where the joint is. */
const MIN_VISIBILITY = 0.5;

/** The bones seen in this frame, as pairs of joints in picture fractions. */
export function bonesOf(frame: TapFrame): [PoseLandmark, PoseLandmark][] {
  const join = (joints: readonly PoseLandmark[], bones: readonly Bone[]) =>
    bones.flatMap(([i, j]): [PoseLandmark, PoseLandmark][] => {
      const a = joints[i];
      const b = joints[j];
      if (!a || !b) return [];
      const seen = Math.min(a.visibility ?? 1, b.visibility ?? 1) >= MIN_VISIBILITY;
      return seen ? [[a, b]] : [];
    });
  return [
    ...join(frame.pose?.image ?? [], ARM_BONES),
    ...frame.hands.flatMap((hand) => join(hand.image, HAND_BONES)),
  ];
}

export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  frame: TapFrame,
  colors: { line: string; halo: string; /** Draws the box of reach too. */ reach?: string },
): void {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  if (colors.reach) {
    const used = frame.boxes.filter((_, i) => frame.tracked[i]);
    ctx.strokeStyle = colors.reach;
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 10]);
    for (const { cx, cy, w, h } of used.length > 0 ? used : [frame.boxes[0]]) {
      ctx.strokeRect((cx - w / 2) * width, (cy - h / 2) * height, w * width, h * height);
    }
    ctx.setLineDash([]);
  }
  const bones = bonesOf(frame);
  ctx.lineCap = 'round';
  // The halo first, so that the bones stay readable on any picture.
  for (const [color, size] of [
    [colors.halo, 10],
    [colors.line, 5],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = size;
    ctx.beginPath();
    for (const [a, b] of bones) {
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
    }
    ctx.stroke();
    ctx.beginPath();
    for (const joint of new Set(bones.flat())) {
      ctx.moveTo(joint.x * width + size, joint.y * height);
      ctx.arc(joint.x * width, joint.y * height, size, 0, 2 * Math.PI);
    }
    ctx.fill();
  }
}
