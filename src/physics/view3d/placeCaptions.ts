export type ThrowPlaceCaptionPart =
  | 'tower'
  | 'enlargedBall'
  | 'enlargedMarble'
  | 'enlargedDeliverySet'
  | 'velocityArrow'
  | 'accelerationArrow'
  | 'drone'
  | 'parcel'
  | 'landingMat'
  | 'bench'
  | 'floorRuler';

export type FluidPlaceCaptionPart =
  | 'tower'
  | 'enlargedBall'
  | 'enlargedBalls'
  | 'glassTube'
  | 'glassTubes'
  | 'liquidColumn'
  | 'pump'
  | 'vacuum';

export type RulerPlaceCaptionPart = 'hands' | 'people';

export function rulerPlaceCaptionParts(state: { people: boolean }): RulerPlaceCaptionPart[] {
  return [state.people ? 'people' : 'hands'];
}

export function throwPlaceCaptionParts(state: {
  tower: boolean;
  enlargedBall: boolean;
  enlargedMarble?: boolean;
  enlargedDeliverySet?: boolean;
  velocityArrow: boolean;
  accelerationArrow: boolean;
  drone?: boolean;
  parcel?: boolean;
  landingMat?: boolean;
  bench?: boolean;
  floorRuler?: boolean;
}): ThrowPlaceCaptionPart[] {
  return [
    ...(state.tower ? (['tower'] as const) : []),
    ...(state.enlargedBall ? (['enlargedBall'] as const) : []),
    ...(state.enlargedMarble ? (['enlargedMarble'] as const) : []),
    ...(state.enlargedDeliverySet ? (['enlargedDeliverySet'] as const) : []),
    ...(state.velocityArrow ? (['velocityArrow'] as const) : []),
    ...(state.accelerationArrow ? (['accelerationArrow'] as const) : []),
    ...(state.drone ? (['drone'] as const) : []),
    ...(state.parcel ? (['parcel'] as const) : []),
    ...(state.landingMat ? (['landingMat'] as const) : []),
    ...(state.bench ? (['bench'] as const) : []),
    ...(state.floorRuler ? (['floorRuler'] as const) : []),
  ];
}

export function fluidPlaceCaptionParts(state: {
  tubes: readonly ('liquid' | 'vacuum')[];
  enlarged: boolean;
}): FluidPlaceCaptionPart[] {
  const hasLiquid = state.tubes.includes('liquid');
  const hasVacuum = state.tubes.includes('vacuum');
  return [
    'tower',
    ...(state.tubes.length === 1
      ? (['glassTube'] as const)
      : state.tubes.length > 1
        ? (['glassTubes'] as const)
        : []),
    ...(hasLiquid ? (['liquidColumn'] as const) : []),
    ...(hasVacuum ? (['pump', 'vacuum'] as const) : []),
    ...(state.enlarged ? [hasVacuum ? ('enlargedBalls' as const) : ('enlargedBall' as const)] : []),
  ];
}
