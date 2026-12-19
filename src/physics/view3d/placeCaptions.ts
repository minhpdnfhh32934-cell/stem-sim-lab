export type ThrowPlaceCaptionPart =
  'tower' | 'enlargedBall' | 'velocityArrow' | 'accelerationArrow';

export type FluidPlaceCaptionPart =
  'tower' | 'enlargedBall' | 'enlargedBalls' | 'glassTube' | 'liquidColumn' | 'pump' | 'vacuum';

export function throwPlaceCaptionParts(state: {
  tower: boolean;
  enlargedBall: boolean;
  velocityArrow: boolean;
}): ThrowPlaceCaptionPart[] {
  return [
    ...(state.tower ? (['tower'] as const) : []),
    ...(state.enlargedBall ? (['enlargedBall'] as const) : []),
    ...(state.velocityArrow ? (['velocityArrow'] as const) : []),
    'accelerationArrow',
  ];
}

export function fluidPlaceCaptionParts(state: {
  compared: boolean;
  isLiquid: boolean;
  enlarged: boolean;
}): FluidPlaceCaptionPart[] {
  return [
    'tower',
    ...(state.compared || state.isLiquid ? (['glassTube'] as const) : []),
    ...(state.isLiquid ? (['liquidColumn'] as const) : []),
    ...(state.compared ? (['pump', 'vacuum'] as const) : []),
    ...(state.enlarged
      ? [state.compared ? ('enlargedBalls' as const) : ('enlargedBall' as const)]
      : []),
  ];
}
