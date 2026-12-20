/**
 * The 3D view of the throw lessons (Rơi tự do, Ném ngang, Ném xiên; three.js side, loaded when the
 * learner picks 3D): the scene's own launch (`engineParams`, as the engine runs it), the
 * predicted path from the closed form, and the ball where the engine is (`sim.renderState`).
 */
import { useMemo, useState } from 'react';
import { formatNumber, useT, type MessageKey } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useResolvedMotion } from '@/app/theme/useApplyTheme';
import { Crosshair, Focus } from 'lucide-react';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { effectiveTier, usePerfStore } from '@/perf/perfStore';
import { Bio3DView } from '@/biology/view3d/Bio3DView';
import type { SceneKit } from '@/biology/view3d/kit';
import type { Bio3DLesson } from '@/biology/view3d/prefs';
import { IconButton } from '@/ui/IconButton';
import type { Vec3 } from '@/ui/three/camera';
import { throwPlaceCaptionParts, type ThrowPlaceCaptionPart } from '../view3d/placeCaptions';
import { L } from '../common/scene-helpers';
import { fmtQty } from '../common/tex';
import { EYE, usePlace } from '../view3d/place';
import { projectile, type ProjectileInput } from './analytic';
import {
  setThrowFollowTarget,
  throwLessonCameraMode,
  THROW_DRONE_FOLLOW_OFFSET,
  THROW_FOLLOW_OFFSET,
  THROW_TABLE_FOLLOW_OFFSET,
  type ThrowLessonId,
} from './camera';
import { PS } from './engine';
import { buildThrowScene } from './scene3d';
import { basketDopriAnalysis, basketDragPath, basketNoDragAnalysis } from './basketPhysics';
import {
  drawnThrowBallRadius,
  drawnThrowObjectRadius,
  hasThrowTower,
  isThrowObjectEnlarged,
  throwDeliveryIllustrationScale,
  THROW_MARBLE_RADIUS_SHARE,
  throwDotCoverage,
  type ThrowDrawingState,
} from './drawing';
import { throw3d } from './projectile3d';
import {
  BASKET_COURT,
  BASKETBALL,
  BASKET_SHOT_DISTANCE,
  DRONE_BOX,
  GLASS_MARBLE,
  SHOT_PUT,
  SHOT_PUT_GROUND_MARK_STEP,
} from './variants';

const readThrowBall = (out: Vec3) => setThrowFollowTarget(sim.renderState, out);

const CAPTION = {
  dots: L(
    'Các chấm là vị trí tính trước bằng công thức, cách nhau những khoảng thời gian bằng nhau.',
    'The dots are positions computed beforehand from the formulas, equal times apart.',
  ),
  dotsDown: L(
    'Các chấm là vị trí lúc rơi xuống, tính trước bằng công thức, cách nhau những khoảng thời gian bằng nhau.',
    'The dots are positions on the way down, computed beforehand from the formulas, equal times apart.',
  ),
  dotsUpAndDown: L(
    'Các chấm là vị trí tính trước bằng công thức trên cả chiều đi lên và chiều rơi xuống.',
    'The formula dots show positions on both the way up and the way down.',
  ),
  basketDragDots: L(
    'Các chấm trên quỹ đạo có cản được tính bằng tích phân DOPRI5, cách nhau theo các bước thích nghi.',
    'The drag-path dots come from DOPRI5 integration at adaptive time steps.',
  ),
  ball: L(
    'Quả bóng ở vị trí do app tính tại thời điểm t.',
    'The ball is where the app computes it at time t.',
  ),
  velocity: L(
    'Các mũi tên xanh biểu diễn vận tốc và những thành phần khác 0.',
    'The blue arrows show the velocity and its nonzero components.',
  ),
  acceleration: L('Mũi tên cam biểu diễn gia tốc.', 'The orange arrow shows acceleration.'),
  platform: L('Bục ném chỉ để minh họa.', 'The launch platform is an illustration.'),
  ground: L('Mặt đất chỉ để minh họa.', 'The ground is an illustration.'),
};
/** In a real place: only the sentences true of what is drawn. */
const IN_PLACE = {
  ...CAPTION,
  // `rest` in scene3d.ts: a ball that size would be half under the grass.
  low: L('Sát đất, bóng được vẽ cao hơn một chút.', 'Near the ground it is drawn a little higher.'),
  photo: L('Cảnh là ảnh chụp thật.', 'The place is a real photo.'),
  photoTower: L(
    'Cảnh là ảnh chụp thật; tháp chỉ để minh họa.',
    'The place is a real photo; the tower is an illustration.',
  ),
} as const;

const FULL_CAPTION_KEYS = {
  drone: 'sim3d.placeCaption.drone',
  parcel: 'sim3d.placeCaption.parcel',
  landingMat: 'sim3d.placeCaption.landingMat',
  bench: 'sim3d.placeCaption.table',
  floorRuler: 'sim3d.placeCaption.floorRuler',
  shotPut: 'sim3d.placeCaption.short.shotPut',
  throwingCircle: 'sim3d.placeCaption.throwingCircle',
  sector: 'sim3d.placeCaption.sector',
  groundRuler: 'sim3d.placeCaption.groundRuler',
  basketball: 'sim3d.placeCaption.basketball',
  backboard: 'sim3d.placeCaption.backboard',
  hoop: 'sim3d.placeCaption.hoop',
  pole: 'sim3d.placeCaption.pole',
  net: 'sim3d.placeCaption.net',
  freeThrowLine: 'sim3d.placeCaption.freeThrowLine',
  distanceMarks: 'sim3d.placeCaption.distanceMarks',
  comparisonPath: 'sim3d.placeCaption.comparisonPath',
} as const;

const SHORT_CAPTION_KEYS: Record<Exclude<ThrowPlaceCaptionPart, 'groundOffset'>, MessageKey> = {
  tower: 'sim3d.placeCaption.short.tower',
  enlargedBall: 'sim3d.placeCaption.short.enlargedBall',
  enlargedMarble: 'sim3d.placeCaption.short.enlargedMarble',
  enlargedDeliverySet: 'sim3d.placeCaption.short.enlargedDeliverySet',
  velocityArrow: 'sim3d.placeCaption.short.velocityArrow',
  accelerationArrow: 'sim3d.placeCaption.short.accelerationArrow',
  drone: 'sim3d.placeCaption.short.drone',
  parcel: 'sim3d.placeCaption.short.parcel',
  landingMat: 'sim3d.placeCaption.short.landingMat',
  bench: 'sim3d.placeCaption.short.bench',
  floorRuler: 'sim3d.placeCaption.short.floorRuler',
  enlargedShot: 'sim3d.placeCaption.short.enlargedShot',
  shotPut: 'sim3d.placeCaption.short.shotPut',
  throwingCircle: 'sim3d.placeCaption.short.throwingCircle',
  sector: 'sim3d.placeCaption.short.sector',
  groundRuler: 'sim3d.placeCaption.short.groundRuler',
  basketball: 'sim3d.placeCaption.short.basketball',
  backboard: 'sim3d.placeCaption.short.backboard',
  hoop: 'sim3d.placeCaption.short.hoop',
  pole: 'sim3d.placeCaption.short.pole',
  net: 'sim3d.placeCaption.short.net',
  freeThrowLine: 'sim3d.placeCaption.short.freeThrowLine',
  distanceMarks: 'sim3d.placeCaption.short.distanceMarks',
  comparisonPath: 'sim3d.placeCaption.short.comparisonPath',
} as const;

export default function Throw3DView() {
  const translate = useT();
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const reducedMotion = useResolvedMotion() === 'reduce';
  const tier = usePerfStore(effectiveTier);
  const scene = useSimStore((s) => s.scene);
  const params = useSimStore((s) => s.params);
  const intervened = useSimStore((s) => s.intervened);
  const scrub = useSimStore((s) => s.scrubTime);
  const frame = useSimStore((s) => s.tick);
  const simTime = useWorkspaceStore((s) => s.simTime);
  const playing = useWorkspaceStore((s) => s.playing);
  const [overviewRequested, setOverviewRequested] = useState(false);
  const [followRequested, setFollowRequested] = useState(false);
  const [drawingState, setDrawingState] = useState<
    (ThrowDrawingState & { buildKey: string }) | null
  >(null);
  const isBasketShot = scene?.id === 'basketShot' || scene?.id === 'basketShotDrag';
  const isBasketDrag = scene?.id === 'basketShotDrag';
  const placeId = scene?.id === 'tableEdge' ? 'workshop' : isBasketShot ? 'court' : 'field';
  const place = usePlace(placeId);
  const p = scene?.engineParams?.(params) ?? params;
  const v0 = p.v0 ?? 0;
  const angle = p.angle ?? 0;
  const h0 = p.h0 ?? 0;
  const g = p.g ?? 9.81;
  const inp: ProjectileInput = { v0, angle, h0, g };
  const T = useMemo(() => throw3d({ v0, angle, h0, g }), [angle, g, h0, v0]);
  const basketAnalysis = useMemo(() => {
    if (!isBasketShot) return null;
    const input = { v0, angle, h0, g };
    return isBasketDrag ? basketDopriAnalysis(input) : basketNoDragAnalysis(input);
  }, [angle, g, h0, isBasketDrag, isBasketShot, v0]);
  if (!scene) return null;
  if (place === undefined || (place !== null && place.id !== placeId)) return <StageSkeleton />;
  // The launch the engine runs (Ném ngang: α = 0; Rơi tự do: ±90° from the signed v₀).
  const r = projectile(inp);
  const showHeight =
    r.maxHeight > 0 && (r.apexTime > 0 || scene.id === 'droneDrop' || scene.id === 'tableEdge');
  const deg = formatNumber(locale, Number(((inp.angle * 180) / Math.PI).toPrecision(4)));
  const header = [
    // As typed: a ball thrown down has v₀ < 0.
    `v₀ = ${fmtQty(locale, params.v0 ?? 0, 'm/s', 4)}`,
    ...(scene.id === 'obliqueProjectile' || scene.id === 'shotPut' || isBasketShot
      ? [`α = ${deg}°`]
      : []),
    `h₀ = ${fmtQty(locale, inp.h0, 'm', 4)}`,
    `g = ${fmtQty(locale, inp.g, 'm/s^2', 4)}`,
  ].join(', ');
  const t = scrub ?? simTime;
  const renderTime = scrub ?? sim.latest?.renderTime ?? t;
  const isFreeFall = scene.id === 'freeFall';
  const isDroneDrop = scene.id === 'droneDrop';
  const isTableEdge = scene.id === 'tableEdge';
  const isShotPut = scene.id === 'shotPut';
  const hasFollowView = isFreeFall || isDroneDrop || isTableEdge;
  const cameraMode = throwLessonCameraMode(
    scene.id as ThrowLessonId,
    playing,
    renderTime,
    reducedMotion,
    tier === 'low',
    overviewRequested,
    followRequested,
  );
  const canToggleCamera =
    hasFollowView && !reducedMotion && tier !== 'low' && (playing || renderTime !== 0);
  const renderState = sim.renderState;
  const basketResultText =
    !intervened &&
    basketAnalysis !== null &&
    (basketAnalysis.crossing
      ? renderTime >= basketAnalysis.crossing.time
      : (renderState?.[PS.landed] ?? 0) > 0.5)
      ? basketAnalysis.scores
        ? translate('sim3d.placeCaption.result.made')
        : translate(
            basketAnalysis.outcome < 0
              ? 'sim3d.placeCaption.result.short'
              : 'sim3d.placeCaption.result.long',
            {
              distance: formatNumber(locale, Math.abs(basketAnalysis.signedMiss) * 100, {
                maximumFractionDigits: 1,
              }),
            },
          )
      : null;
  const velocityArrow = renderState
    ? Math.hypot(renderState[PS.vx] ?? 0, renderState[PS.vy] ?? 0) > 1e-9
    : Math.abs(inp.v0) > 1e-9;
  const buildKey = JSON.stringify([scene.id, inp, intervened, locale, place !== null]);
  const activeDrawingState =
    drawingState?.buildKey === buildKey && drawingState.cameraMode === cameraMode
      ? drawingState
      : null;
  const followWindowHeight = cameraMode === 'follow' ? 1 : 0;
  const actualBallRadius = isTableEdge
    ? GLASS_MARBLE.diameter / 2
    : isDroneDrop
      ? DRONE_BOX.height / 2
      : isShotPut
        ? SHOT_PUT.diameter / 2
        : isBasketShot
          ? BASKETBALL.diameter / 2
          : 0.02;
  const deliverySetScale =
    activeDrawingState?.deliverySetScale ??
    (isDroneDrop
      ? throwDeliveryIllustrationScale(DRONE_BOX.height, T.s, cameraMode, followWindowHeight)
      : 1);
  const defaultBallRadius = isTableEdge
    ? drawnThrowObjectRadius(
        actualBallRadius,
        T.s,
        cameraMode,
        followWindowHeight,
        THROW_MARBLE_RADIUS_SHARE,
      )
    : isShotPut
      ? drawnThrowObjectRadius(
          actualBallRadius,
          T.s,
          cameraMode,
          followWindowHeight,
          THROW_MARBLE_RADIUS_SHARE,
        )
      : isBasketShot
        ? actualBallRadius
        : isDroneDrop
          ? (DRONE_BOX.height * deliverySetScale) / 2
          : drawnThrowBallRadius(T.s, cameraMode, followWindowHeight);
  const ballScale = activeDrawingState?.ballScale ?? defaultBallRadius / actualBallRadius;
  const groundMarkStep = activeDrawingState?.groundMarkStep ?? SHOT_PUT_GROUND_MARK_STEP;
  const ax = renderState?.[PS.ax] ?? 0;
  const ay = renderState?.[PS.ay] ?? -inp.g;
  const accelerationArrow =
    activeDrawingState?.accelerationArrow ?? Math.hypot(ax * T.ka, ay * T.ka) > 1e-9;
  const pathCoverage = throwDotCoverage({
    showPath: !intervened,
    place: place !== null,
    vertical: T.vertical,
    upward: r.apexTime > 0,
  });
  const captionParts = throwPlaceCaptionParts({
    tower: hasThrowTower(inp.h0, scene.id),
    enlargedBall:
      place !== null &&
      !isDroneDrop &&
      !isTableEdge &&
      !isShotPut &&
      isThrowObjectEnlarged(actualBallRadius * ballScale, actualBallRadius),
    enlargedMarble:
      place !== null &&
      isTableEdge &&
      isThrowObjectEnlarged(actualBallRadius * ballScale, actualBallRadius),
    enlargedDeliverySet:
      place !== null && isDroneDrop && isThrowObjectEnlarged(deliverySetScale, 1),
    enlargedShot:
      isShotPut && isThrowObjectEnlarged(actualBallRadius * ballScale, actualBallRadius),
    velocityArrow,
    accelerationArrow,
    drone: isDroneDrop,
    parcel: isDroneDrop,
    landingMat: isDroneDrop,
    bench: isTableEdge,
    floorRuler: isTableEdge,
    shotPut: isShotPut,
    throwingCircle: isShotPut,
    sector: isShotPut,
    groundRuler: isShotPut,
    basketball: isBasketShot,
    backboard: isBasketShot,
    hoop: isBasketShot,
    pole: isBasketShot,
    net: isBasketShot,
    freeThrowLine: isBasketShot,
    distanceMarks: isBasketShot,
    comparisonPath: isBasketDrag && !intervened,
    groundOffset: activeDrawingState?.groundOffset ?? false,
  });
  const basketCaptionParams = (part: keyof typeof FULL_CAPTION_KEYS) => {
    const fixed = (value: number) =>
      formatNumber(locale, value, { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    if (part === 'groundRuler') return { spacing: formatNumber(locale, groundMarkStep) };
    if (part === 'distanceMarks')
      return {
        distance: fixed(BASKET_SHOT_DISTANCE),
        releaseToEnd: fixed(BASKET_COURT.freeThrowFromEndLine),
        basketToEnd: fixed(BASKET_COURT.basketFromEndLine),
      };
    if (part === 'backboard')
      return {
        width: fixed(BASKET_COURT.backboardWidth),
        height: fixed(BASKET_COURT.backboardHeight),
        bottom: fixed(BASKET_COURT.backboardBottom),
      };
    if (part === 'hoop')
      return {
        diameter: fixed(BASKET_COURT.ringInnerDiameter),
        height: fixed(BASKET_COURT.ringHeight),
      };
    return undefined;
  };
  const dots =
    pathCoverage === 'none'
      ? null
      : pathCoverage === 'down'
        ? IN_PLACE.dotsDown
        : pathCoverage === 'up-and-down'
          ? CAPTION.dotsUpAndDown
          : CAPTION.dots;
  const enlargementCaptions = [
    ...(captionParts.includes('enlargedBall')
      ? [translate('sim3d.placeCaption.enlargement.ball', { factor: ballScale })]
      : []),
    ...(captionParts.includes('enlargedMarble')
      ? [
          translate('sim3d.placeCaption.enlargement.marble', {
            factor: formatNumber(locale, Number(ballScale.toPrecision(2))),
          }),
        ]
      : []),
    ...(captionParts.includes('enlargedShot')
      ? [
          translate('sim3d.placeCaption.enlargement.shot', {
            factor: formatNumber(locale, Number(ballScale.toPrecision(2))),
          }),
        ]
      : []),
    ...(captionParts.includes('enlargedDeliverySet')
      ? [
          translate('sim3d.placeCaption.enlargement.deliverySet', {
            factor: formatNumber(locale, Number(deliverySetScale.toPrecision(2))),
          }),
        ]
      : []),
  ];
  const plainStageVariantCaption = isDroneDrop
    ? [
        translate('sim3d.placeCaption.drone'),
        translate('sim3d.placeCaption.parcel'),
        translate('sim3d.placeCaption.parcelMotion'),
        translate('sim3d.placeCaption.landingMat'),
        translate('sim3d.placeCaption.enlargement.deliverySet', {
          factor: formatNumber(locale, Number(deliverySetScale.toPrecision(2))),
        }),
      ]
    : isTableEdge
      ? [
          translate('sim3d.placeCaption.table'),
          translate('sim3d.placeCaption.marbleMotion'),
          translate('sim3d.placeCaption.floorRuler'),
          ...(isThrowObjectEnlarged(actualBallRadius * ballScale, actualBallRadius)
            ? [
                translate('sim3d.placeCaption.enlargement.marble', {
                  factor: formatNumber(locale, Number(ballScale.toPrecision(2))),
                }),
              ]
            : []),
        ]
      : isShotPut
        ? [
            translate('sim3d.placeCaption.shotMotion'),
            ...captionParts
              .filter((part): part is keyof typeof FULL_CAPTION_KEYS => part in FULL_CAPTION_KEYS)
              .map((part) => translate(FULL_CAPTION_KEYS[part], basketCaptionParams(part))),
            ...enlargementCaptions,
          ]
        : isBasketShot
          ? captionParts
              .filter((part): part is keyof typeof FULL_CAPTION_KEYS => part in FULL_CAPTION_KEYS)
              .map((part) => translate(FULL_CAPTION_KEYS[part], basketCaptionParams(part)))
          : [CAPTION.ball, ...(inp.h0 > 0 ? [CAPTION.platform] : [])];
  const fullCaption = place
    ? [
        ...(dots ? [isBasketDrag ? CAPTION.basketDragDots : dots] : []),
        ...(!isBasketShot
          ? [
              isDroneDrop
                ? translate('sim3d.placeCaption.parcelMotion')
                : isTableEdge
                  ? translate('sim3d.placeCaption.marbleMotion')
                  : isShotPut
                    ? translate('sim3d.placeCaption.shotMotion')
                    : IN_PLACE.ball,
            ]
          : []),
        ...(captionParts.includes('velocityArrow') ? [IN_PLACE.velocity] : []),
        ...(captionParts.includes('accelerationArrow') ? [IN_PLACE.acceleration] : []),
        ...captionParts
          .filter((part): part is keyof typeof FULL_CAPTION_KEYS => part in FULL_CAPTION_KEYS)
          .map((part) => translate(FULL_CAPTION_KEYS[part], basketCaptionParams(part))),
        ...enlargementCaptions,
        ...(captionParts.includes('groundOffset') ? [IN_PLACE.low] : []),
        ...(r.maxHeight > 0 && !isDroneDrop && !isTableEdge && !isShotPut && !isBasketShot
          ? [IN_PLACE.low]
          : []),
        captionParts.includes('tower') ? IN_PLACE.photoTower : IN_PLACE.photo,
      ]
    : [
        ...(dots ? [isBasketDrag ? CAPTION.basketDragDots : dots] : []),
        ...plainStageVariantCaption,
        ...(velocityArrow ? [CAPTION.velocity] : []),
        ...(captionParts.includes('accelerationArrow') ? [CAPTION.acceleration] : []),
        CAPTION.ground,
      ];
  const shortCaption = isBasketShot
    ? translate(
        isBasketDrag && !intervened
          ? 'sim3d.placeCaption.short.basketCourtDrag'
          : 'sim3d.placeCaption.short.basketCourt',
      )
    : [
        `${translate('sim3d.placeCaption.short.illustration')} ${captionParts
          .filter(
            (part): part is Exclude<ThrowPlaceCaptionPart, 'groundOffset'> =>
              part !== 'groundOffset' &&
              !(
                (part === 'drone' && captionParts.includes('enlargedDeliverySet')) ||
                (part === 'parcel' && captionParts.includes('enlargedDeliverySet')) ||
                (part === 'landingMat' && captionParts.includes('enlargedDeliverySet'))
              ),
          )
          .map((part) =>
            translate(SHORT_CAPTION_KEYS[part], {
              factor:
                part === 'enlargedBall'
                  ? formatNumber(locale, Number(ballScale.toPrecision(2)))
                  : part === 'enlargedMarble'
                    ? formatNumber(locale, Number(ballScale.toPrecision(2)))
                    : part === 'enlargedShot'
                      ? formatNumber(locale, Number(ballScale.toPrecision(2)))
                      : formatNumber(locale, Number(deliverySetScale.toPrecision(2))),
              spacing: formatNumber(locale, groundMarkStep),
            }),
          )
          .join(', ')}`,
        ...(captionParts.includes('groundOffset') ? [Lz(IN_PLACE.low)] : []),
        translate('sim3d.placeCaption.short.background'),
      ].join(' · ');
  return (
    <Bio3DView
      lesson={scene.id as Bio3DLesson}
      className={place ? 'phys3d phys3d--place' : 'phys3d'}
      scene={{
        build: (kit: SceneKit) =>
          buildThrowScene(kit, {
            inp,
            object: isBasketShot
              ? 'basketball'
              : isDroneDrop
                ? 'parcel'
                : isTableEdge
                  ? 'marble'
                  : isShotPut
                    ? 'shot'
                    : 'sphere',
            sceneId: scene.id,
            showPath: !intervened,
            pathCoverage,
            ...(isBasketDrag
              ? {
                  path: basketDragPath(inp),
                  comparisonPath: T.path.map(([x, y]) => ({ x, y })),
                }
              : {}),
            texts: {
              H: showHeight && !isBasketShot ? `H = ${fmtQty(locale, r.maxHeight, 'm', 4)}` : null,
              L:
                !isBasketShot && Math.abs(r.vx0) > 1e-9 * Math.max(1, inp.v0)
                  ? `L = ${fmtQty(locale, r.range, 'm', 4)}`
                  : null,
              v: 'v',
              a: 'a',
            },
            fmtX: (x) => fmtQty(locale, x, 'm', 3),
            read: () => sim.renderState,
            readTime: () => useSimStore.getState().scrubTime ?? sim.latest?.renderTime ?? 0,
            place,
            onDrawingState: (state) => {
              setDrawingState({ buildKey, ...state });
            },
          }),
        buildKey,
        label: Lz(
          L(`${Lz(scene.title)} trong 3D: ${header}`, `${Lz(scene.title)} in 3D: ${header}`),
        ),
        time: renderTime,
        frame,
        running: playing,
        ...(hasFollowView
          ? {
              cameraMode,
              followCamera: {
                readTarget: readThrowBall,
                offset: isFreeFall
                  ? THROW_FOLLOW_OFFSET
                  : isDroneDrop
                    ? THROW_DRONE_FOLLOW_OFFSET
                    : THROW_TABLE_FOLLOW_OFFSET,
              },
            }
          : {}),
        viewDir: [0, 0, 1],
        ...(place ? { eye: EYE } : {}),
      }}
      top={
        <>
          <span className="chem-chip mono">{header}</span>
          <span className="chem-chip mono">t = {fmtQty(locale, renderTime, 's', 4)}</span>
          {basketResultText ? (
            <span
              className="chem-chip"
              role="status"
              aria-live="polite"
              data-testid="basket-result"
            >
              {basketResultText}
            </span>
          ) : null}
        </>
      }
      tools={
        hasFollowView ? (
          <IconButton
            icon={cameraMode === 'follow' ? Crosshair : Focus}
            size="lg"
            label={translate('sim3d.camera.follow')}
            active={cameraMode === 'follow'}
            disabled={!canToggleCamera}
            onClick={() => {
              if (isFreeFall) setOverviewRequested((requested) => !requested);
              else setFollowRequested((requested) => !requested);
            }}
          />
        ) : undefined
      }
      caption={fullCaption
        .map((sentence) => (typeof sentence === 'string' ? sentence : Lz(sentence)))
        .join(' ')}
      captionSummary={
        place && (isFreeFall || isDroneDrop || isTableEdge || isShotPut || isBasketShot)
          ? shortCaption
          : undefined
      }
    />
  );
}
