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
  | 'floorRuler'
  | 'enlargedShot'
  | 'shotPut'
  | 'throwingCircle'
  | 'sector'
  | 'groundRuler'
  | 'groundOffset';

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
  enlargedShot?: boolean;
  shotPut?: boolean;
  throwingCircle?: boolean;
  sector?: boolean;
  groundRuler?: boolean;
  groundOffset?: boolean;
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
    ...(state.enlargedShot
      ? (['enlargedShot'] as const)
      : state.shotPut
        ? (['shotPut'] as const)
        : []),
    ...(state.throwingCircle ? (['throwingCircle'] as const) : []),
    ...(state.sector ? (['sector'] as const) : []),
    ...(state.groundRuler ? (['groundRuler'] as const) : []),
    ...(state.groundOffset ? (['groundOffset'] as const) : []),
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
