import { lazy } from 'react';
import { DIM } from '@/core/units';
import { L, gravityParam } from '../../common/scene-helpers';
import { SRC, sgk10 } from '../../common/sources';
import { texQty } from '../../common/tex';
import type {
  Answer,
  BodyDef,
  GraphDef,
  Params,
  PhysicsScene,
  Solution,
  WorldBounds,
} from '../../types';
import { DYNAMICS_CART } from '../../view3d/dynamicsDimensions';
import { COURSE_HEIGHTS, drawCargoTow } from '../../view3d/dynamicsDrawing';
import { numericEnd } from '../scenes';
import { IS } from '../engine';
import {
  CARGO_TOW_DEFAULTS,
  EMPTY_CART_MASS,
  EMPTY_CART_REFERENCE_FORCE,
  cargoArrival,
  cargoEngineParams,
  cargoInput,
  emptyReferenceArrival,
} from './variants';

export function numericArrivalGap(
  p: Params,
  integrate: (input: ReturnType<typeof cargoInput>) => ReturnType<typeof numericEnd> = numericEnd,
): number | null {
  const loaded = integrate(cargoInput(p));
  const empty = integrate(cargoInput({ ...p, m: EMPTY_CART_MASS, F: EMPTY_CART_REFERENCE_FORCE }));
  return loaded && empty ? Math.abs(loaded.t - empty.t) : null;
}

const forceParam = {
  key: 'F',
  label: L('Lực kéo ngang của tời', 'Horizontal winch pull'),
  symbol: 'F',
  kind: 'number' as const,
  dim: DIM.force,
  unit: 'N',
  min: 0,
  max: 200,
  step: 1,
};
const totalMassParam = {
  key: 'm',
  label: L('Khối lượng toàn bộ xe và hàng', 'Total cart and cargo mass'),
  symbol: 'm',
  kind: 'number' as const,
  dim: DIM.mass,
  unit: 'kg',
  min: 12,
  max: 100,
  step: 1,
};
const lengthParam = {
  key: 'length',
  label: L('Quãng đường đến vạch đích', 'Distance to the finish line'),
  symbol: 'L',
  kind: 'number' as const,
  dim: DIM.length,
  unit: 'm',
  min: 2,
  max: 6,
  step: 0.5,
};

export function cargoView(p: Params): WorldBounds {
  const length = p.length ?? CARGO_TOW_DEFAULTS.length;
  return { xMin: -1.1, xMax: length + 1, ...COURSE_HEIGHTS };
}

const body: BodyDef = {
  id: 'cart',
  label: L('Xe chở hàng', 'Loaded cart'),
  position: (s) => ({ x: (s[IS.s] ?? 0) - DYNAMICS_CART.length / 2, y: 0.2 }),
  radius: () => DYNAMICS_CART.length / 2,
  draggable: false,
  properties: (s, p) => [
    {
      label: L('Khối lượng tổng', 'Total mass'),
      symbol: 'm',
      value: p.m ?? CARGO_TOW_DEFAULTS.m,
      unit: 'kg',
    },
    { label: L('Vị trí', 'Position'), symbol: 'x', value: s[IS.s] ?? 0, unit: 'm' },
    { label: L('Tốc độ', 'Speed'), symbol: 'v', value: s[IS.v] ?? 0, unit: 'm/s' },
  ],
};

const graphs: GraphDef[] = [
  {
    id: 'position',
    title: L('Vị trí theo thời gian', 'Position over time'),
    yLabel: L('Vị trí (m)', 'Position (m)'),
    series: [{ id: 's', label: L('x', 'x'), value: (s) => s[IS.s] ?? 0 }],
  },
  {
    id: 'velocity',
    title: L('Tốc độ theo thời gian', 'Speed over time'),
    yLabel: L('Tốc độ (m/s)', 'Speed (m/s)'),
    series: [{ id: 'v', label: L('v', 'v'), value: (s) => s[IS.v] ?? 0 }],
  },
];

function solve(p: Params, locale: 'vi' | 'en'): Solution {
  const q = cargoInput(p);
  const loadedTime = cargoArrival(p);
  const emptyTime = emptyReferenceArrival(p);
  const check = numericEnd(q);
  const gapCheck = loadedTime !== null && emptyTime !== null ? numericArrivalGap(p) : null;
  const acceleration = q.F / q.m;
  const endSpeed = loadedTime === null ? 0 : acceleration * loadedTime;
  const work = q.F * q.length;
  const kinetic = 0.5 * q.m * endSpeed ** 2;
  const answers: Answer[] = [
    {
      id: 'acceleration',
      label: L('Gia tốc xe đầy', 'Loaded cart acceleration'),
      value: acceleration,
      unit: 'm/s^2',
    },
  ];
  if (loadedTime !== null) {
    answers.push(
      // The first three are what the explanation card shows.
      {
        id: 'time_end',
        label: L('Thời gian xe đầy đến vạch', 'Loaded cart arrival time'),
        value: loadedTime,
        unit: 's',
        ...(check ? { check: check.t } : {}),
      },
      {
        id: 'speed_end',
        label: L('Tốc độ tại vạch', 'Speed at the line'),
        value: endSpeed,
        unit: 'm/s',
        ...(check ? { check: check.v } : {}),
      },
      { id: 'work', label: L('Công của lực kéo', 'Work by the pull'), value: work, unit: 'J' },
      {
        id: 'kinetic_end',
        label: L('Động năng tại vạch', 'Kinetic energy at the line'),
        value: kinetic,
        unit: 'J',
        ...(check ? { check: 0.5 * q.m * check.v ** 2 } : {}),
      },
    );
  }
  if (emptyTime !== null)
    answers.push({
      id: 'empty_time',
      label: L('Thời gian xe rỗng ở lực kéo mặc định', 'Empty cart time at the default pull'),
      value: emptyTime,
      unit: 's',
    });
  if (loadedTime !== null && emptyTime !== null)
    answers.push({
      id: 'arrival_gap',
      label: L('Độ lệch thời gian đến vạch', 'Arrival-time difference'),
      value: Math.abs(loadedTime - emptyTime),
      unit: 's',
      ...(gapCheck !== null ? { check: gapCheck } : {}),
    });
  // F = m·a with the acceleration of the empty cart; checked with its time of arrival by DOPRI5.
  const samePull = (q.m * EMPTY_CART_REFERENCE_FORCE) / EMPTY_CART_MASS;
  if (loadedTime !== null) {
    const empty = numericEnd(
      cargoInput({ ...p, m: EMPTY_CART_MASS, F: EMPTY_CART_REFERENCE_FORCE }),
    );
    answers.push({
      id: 'pull_same_time',
      label: L('Lực kéo để đến vạch cùng lúc với xe rỗng', 'Pull that arrives with the empty cart'),
      value: samePull,
      unit: 'N',
      ...(empty ? { check: (2 * q.length * q.m) / empty.t ** 2 } : {}),
    });
  }
  const N = (value: number, unit: string) => texQty(locale, value, unit);
  return {
    answers,
    steps: [
      {
        text: L(
          'Đường ngang nhẵn; lực kéo không đổi là hợp lực ngang.',
          'The level track is smooth; the constant pull is the net horizontal force.',
        ),
        tex: `a=F/m=${N(q.F, 'N')}/${N(q.m, 'kg')}=${N(acceleration, 'm/s^2')}`,
      },
      ...(loadedTime === null
        ? [
            {
              text: L(
                'Khi F = 0, xe chở hàng đứng yên nên không đến vạch trong thời gian hữu hạn.',
                'With F = 0, the loaded cart stays at rest and does not reach the line in finite time.',
              ),
              tex: String.raw`F=0\;\Rightarrow\;a=0,\quad x(t)=x_0`,
            },
            ...(emptyTime !== null
              ? [
                  {
                    text: L(
                      'Xe rỗng tham chiếu vẫn dùng lực kéo mặc định của tời và đến vạch sau:',
                      'The empty reference cart still uses the winch’s default pull and reaches the line after:',
                    ),
                    tex: `t_{\\mathrm{empty}}=${N(emptyTime, 's')}`,
                  },
                ]
              : []),
          ]
        : [
            {
              text: L(
                'Xe xuất phát từ nghỉ và gia tốc đều đến vạch.',
                'The cart starts from rest and accelerates uniformly to the line.',
              ),
              tex: `t=\\sqrt{\\frac{2L}{a}}=${N(loadedTime, 's')}`,
            },
            ...(emptyTime !== null
              ? [
                  {
                    text: L(
                      'Mốc xe rỗng dùng cùng quãng đường và lực kéo mặc định của tời.',
                      'The empty-cart reference uses the same distance and the winch’s default pull.',
                    ),
                    tex: `t_{\\mathrm{empty}}=${N(emptyTime, 's')},\\qquad\\Delta t=|t_{\\mathrm{loaded}}-t_{\\mathrm{empty}}|=${N(Math.abs(loadedTime - emptyTime), 's')}`,
                  },
                ]
              : []),
            {
              text: L(
                'Muốn đến vạch cùng lúc, hai xe phải có cùng gia tốc: lực kéo tăng bao nhiêu lần thì vừa đúng bấy nhiêu lần khối lượng.',
                'To arrive together, both carts need the same acceleration: the pull must grow as many times as the mass.',
              ),
              tex: `F'=m\\,\\frac{F_{0}}{m_{0}}=${N(q.m, 'kg')}\\cdot\\frac{${N(EMPTY_CART_REFERENCE_FORCE, 'N')}}{${N(EMPTY_CART_MASS, 'kg')}}=${N(samePull, 'N')}`,
            },
            {
              text: L(
                'Công của lực kéo bằng độ tăng động năng trong mô hình không ma sát.',
                'The pull’s work equals the kinetic-energy increase in the frictionless model.',
              ),
              tex: `FL=${N(work, 'J')},\\qquad\\frac{1}{2}mv^2=${N(kinetic, 'J')}`,
            },
          ]),
    ],
  };
}

const view3d = lazy(() => import('./View3D'));

export const cargoTow: PhysicsScene = {
  id: 'cargoTow',
  title: L('Tời kéo xe chở hàng', 'Winch pulling a loaded cart'),
  engineId: 'phys.incline',
  required: ['m', 'F', 'length'],
  usesGravity: true,
  params: [totalMassParam, forceParam, lengthParam, gravityParam],
  defaults: CARGO_TOW_DEFAULTS,
  engineParams: cargoEngineParams,
  validate: (p) =>
    (p.m ?? 0) > 0 && (p.length ?? 0) > 0
      ? []
      : [L('Khối lượng và quãng đường phải dương.', 'Mass and distance must be positive.')],
  scienceCard: () => ({
    title: L('Định luật II Newton', "Newton's second law"),
    model: L(
      'Một tời kéo xe chở hàng trên đường ngang; lực kéo không đổi từ lúc nghỉ đến vạch đích.',
      'A winch pulls a loaded cart along a level track with constant force from rest to the finish line.',
    ),
    equations: [
      { tex: 'a=F/m', label: L('Định luật II Newton', "Newton's second law") },
      {
        tex: 'x=x_0+\\tfrac{1}{2}at^2,\\quad v=at',
        label: L('Chuyển động nhanh dần đều', 'Uniform acceleration'),
      },
      {
        tex: 'F(x-x_0)=\\tfrac{1}{2}mv^2',
        label: L('Công và động năng', 'Work and kinetic energy'),
      },
    ],
    assumptions: [
      L(
        'Dây nằm ngang, lực kéo không đổi; bỏ qua ma sát, cản khí và khối lượng dây.',
        'The rope is horizontal and the pull is constant; friction, air drag and rope mass are omitted.',
      ),
      L(
        'Xe rỗng tham chiếu có khối lượng minh họa 12 kg, đang chờ giáo viên xác nhận; kiện hàng, kích thước và bề mặt cũng là giả định minh họa.',
        'The empty reference cart has an illustrative mass of 12 kg, pending teacher review; cargo, dimensions and surface appearance are also illustrative assumptions.',
      ),
    ],
    validity: L(
      'm > 0, F ≥ 0, đường ngang nhẵn, lực kéo cùng chiều chuyển động.',
      'm > 0, F ≥ 0, smooth level track, and the pull is along the motion.',
    ),
    confidence: 'exact',
    confidenceNote: L(
      'Nghiệm đóng được so với engine phys.incline và tích phân DOPRI5 cho sự kiện đến vạch.',
      'The closed form is compared with the phys.incline engine and a DOPRI5 finish-line event.',
    ),
    method: L(
      'Engine dùng bước gia tốc không đổi chính xác; xe dừng tại mép đường.',
      'The engine uses exact constant-acceleration steps and stops at the track edge.',
    ),
    userIntervened: false,
    sources: [sgk10(15), SRC.halliday],
  }),
  solve,
  graphs,
  bodies: [body],
  view: cargoView,
  draw: drawCargoTow,
  trail: (s) => [{ x: s[IS.s] ?? 0, y: 0.48 }],
  view3d,
};
