import { Suspense, lazy, useMemo } from 'react';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import { XYChart } from '@/ui/charts/XYChart';
import { cx } from '@/ui/cx';
import { L, usePublishCard } from '../common';
import { MoreInBasic, Range } from '../ui';
import { useNo3dNotice, useNo3dReason } from '../view3d/support';
import { apparent, rate, type EnzymeParams, type Inhibition } from './enzyme';
import { ENZYME_CARD } from './enzymeCard';
import { useEnzyme, type EnzymeState } from './store';
import { EnzymeChips } from './chips';
import { KIND_NAME, noInhibitor, paramsOf, useEnzymeData } from './data';
import { defaultCursor, frameAt } from './enzyme3d/binding';
import { Enzyme3DSwitch } from './enzyme3d/Enzyme3DSwitch';
import { readout } from './enzyme3d/facts';
import { enzyme3dFor, useEnzyme3D } from './enzyme3d/store';
import '../bio.css';
import { No3dNotice } from '../view3d/No3dNotice';

// three.js and the 3D reaction volume load only when the 3D view is shown.
const Enzyme3DView = lazy(() =>
  import('./enzyme3d/Enzyme3DView').then((m) => ({ default: m.Enzyme3DView })),
);

/**
 * "Động học enzyme": the 3D view (default) or the 2D plots, by the lesson store's saved
 * `view3d`. The 2D page takes over when WebGL is missing or lost, or on the Low quality tier.
 */
export function MichaelisMentenStage() {
  const view3d = useEnzyme((s) => s.view3d);
  const reason = useNo3dReason(useEnzyme3D((s) => s.webglFailed));
  const notice = useNo3dNotice(view3d, reason);
  if (view3d && !reason)
    return (
      <Suspense fallback={<StageSkeleton />}>
        <Enzyme3DView />
      </Suspense>
    );
  return <MichaelisMenten2D notice={notice} />;
}

function MichaelisMenten2D({ notice }: { notice: string | undefined }) {
  usePublishCard(ENZYME_CARD);
  const Lz = useLocalized();
  const st = useEnzyme();
  const inhibited = st.kind !== 'none';
  const { rateData, timeData } = useEnzymeData();
  // The place on the time bar, at which the model gives every number.
  const model = enzyme3dFor(st);
  const x = useEnzyme3D((s) => (st.view === 'time' ? s.t : (s.s ?? defaultCursor(model))));
  const frame = frameAt(model, x);
  const locale = useSettingsStore((s) => s.locale);
  const rateOf = (p: EnzymeParams) => (s: number) => rate(p, s);
  return (
    <div className="bio-view">
      <div className="chem-overlay">
        <EnzymeChips />
        {notice && <No3dNotice text={notice} />}
        <Enzyme3DSwitch />
      </div>
      <div className={cx('bio-stage-chart', st.view !== 'rate' && 'bio-stage-chart--low')}>
        {st.view === 'rate' ? (
          <XYChart
            x={rateData.x}
            series={[
              ...(inhibited
                ? [
                    {
                      label: Lz(L('Không ức chế', 'No inhibitor')),
                      y: rateData.base,
                      at: rateOf(noInhibitor(st)),
                      dash: true,
                    },
                    {
                      label: Lz(KIND_NAME[st.kind]),
                      y: rateData.inh,
                      at: rateOf(paramsOf(st)),
                      color: 3,
                    },
                  ]
                : [
                    {
                      label: Lz(L('v = Vmax[S]/(Km + [S])', 'v = Vmax[S]/(Km + [S])')),
                      y: rateData.base,
                      at: rateOf(noInhibitor(st)),
                    },
                  ]),
              {
                label: 'Vmax',
                y: rateData.x.map(() => st.vmax),
                dash: true,
                color: 2,
              },
            ]}
            marker={frame.x}
            markerY={frame.v}
            xLabel="[S]"
            xUnit="mM"
            yLabel={Lz(L('Tốc độ v', 'Rate v'))}
            yUnit={`mM/${Lz(L('phút', 'min'))}`}
            yMin={0}
            yMax={st.vmax * 1.15}
          />
        ) : (
          <XYChart
            x={timeData.x}
            series={[
              {
                label: Lz(L('Cơ chất [S]', 'Substrate [S]')),
                y: timeData.s,
                at: (t) => frameAt(model, t).S,
              },
              {
                label: Lz(L('Sản phẩm [P]', 'Product [P]')),
                y: timeData.p,
                at: (t) => frameAt(model, t).P,
                color: 3,
              },
            ]}
            marker={frame.x}
            markerY={frame.S}
            xLabel={Lz(L('Thời gian', 'Time'))}
            xUnit={Lz(L('phút', 'min'))}
            yLabel={Lz(L('Nồng độ', 'Concentration'))}
            yUnit="mM"
            yMin={0}
          />
        )}
      </div>
      <p className="bio-caption">
        <strong>
          {Lz(
            readout(frame, {
              int: (v) => formatNumber(locale, v),
              sig: (v, d) => formatNumber(locale, v, { maximumSignificantDigits: d }),
            }),
          )}
        </strong>
        {'. '}
        {Lz(
          st.view === 'rate'
            ? L(
                'Đường thẳng đứng đánh dấu [S] đang xét. Khi [S] = Km (biểu kiến) thì v = Vmax/2 (biểu kiến).',
                'The vertical line marks the [S] looked at. When [S] = (apparent) Km, v = (apparent) Vmax/2.',
              )
            : L(
                'Khi [S] còn lớn hơn Km nhiều thì v ≈ Vmax ([S] giảm gần tuyến tính); khi [S] < Km tốc độ giảm dần.',
                'While [S] is much larger than Km, v ≈ Vmax ([S] falls almost linearly); once [S] < Km the rate slows down.',
              ),
        )}
      </p>
    </div>
  );
}

export function MichaelisMentenPanel() {
  const Lz = useLocalized();
  const st = useEnzyme();
  const initial = useEnzyme.getInitialState();
  const set = (patch: Partial<EnzymeState>) => {
    useEnzyme.setState(patch);
  };
  return (
    <div className="chem-form">
      <Range
        label={L('Vmax', 'Vmax')}
        unit={`mM/${Lz(L('phút', 'min'))}`}
        value={st.vmax}
        min={1}
        max={50}
        step={1}
        onChange={(vmax) => {
          set({ vmax });
        }}
      />
      <Range
        label={L('Km', 'Km')}
        unit="mM"
        value={st.km}
        min={0.1}
        max={20}
        step={0.1}
        onChange={(km) => {
          set({ km });
        }}
      />
      <label>
        <span>{Lz(L('Chất ức chế', 'Inhibitor'))}</span>
        <select
          value={st.kind}
          onChange={(e) => {
            set({ kind: e.target.value as Inhibition });
          }}
        >
          {(Object.keys(KIND_NAME) as Inhibition[]).map((k) => (
            <option key={k} value={k}>
              {Lz(KIND_NAME[k])}
            </option>
          ))}
        </select>
      </label>
      {st.kind !== 'none' && (
        <Range
          label={L('Nồng độ chất ức chế [I]', 'Inhibitor [I]')}
          unit="mM"
          value={st.inhibitor}
          min={0}
          max={20}
          step={0.1}
          onChange={(inhibitor) => {
            set({ inhibitor });
          }}
        />
      )}
      {/* Basic: Kᵢ and the time course's [S]₀ keep their defaults. */}
      <MoreInBasic
        count={st.kind !== 'none' ? 2 : 1}
        changed={st.ki !== initial.ki || st.s0 !== initial.s0}
      >
        {st.kind !== 'none' && (
          <Range
            label={L('Hằng số ức chế Kᵢ', 'Inhibition constant Kᵢ')}
            unit="mM"
            value={st.ki}
            min={0.1}
            max={20}
            step={0.1}
            onChange={(ki) => {
              set({ ki });
            }}
          />
        )}
        <Range
          label={L('[S]₀ cho đồ thị thời gian', '[S]₀ for the time course')}
          unit="mM"
          value={st.s0}
          min={0.5}
          max={100}
          step={0.5}
          onChange={(s0) => {
            set({ s0 });
          }}
        />
      </MoreInBasic>
      <p className="small muted">
        {Lz(
          L(
            'Ức chế cạnh tranh: Km tăng, Vmax không đổi. Không cạnh tranh: Vmax giảm, Km không đổi. Phi cạnh tranh: cả hai giảm cùng tỉ lệ.',
            'Competitive: Km rises, Vmax unchanged. Non-competitive: Vmax falls, Km unchanged. Uncompetitive: both fall by the same factor.',
          ),
        )}
      </p>
    </div>
  );
}

/** Lineweaver–Burk (double-reciprocal) plot. */
export function MichaelisMentenBottom() {
  const Lz = useLocalized();
  const st = useEnzyme();
  const data = useMemo(() => {
    const a0 = apparent(noInhibitor(st));
    const a1 = apparent(paramsOf(st));
    // x from −1/Km (the x-intercept of the uninhibited line) to 1/(0.2 Km).
    const lo = -1.2 / Math.min(a0.km, a1.km);
    const hi = 2 / st.km;
    const x = Array.from({ length: 121 }, (_, i) => lo + ((hi - lo) * i) / 120);
    // Each line stops at its x-intercept −1/Km (1/v would turn negative, which is meaningless).
    const line = (a: { vmax: number; km: number }) => {
      const at = (u: number) => (a.km / a.vmax) * u + 1 / a.vmax;
      return { y: x.map((u) => (u < -1 / a.km ? null : at(u))), at };
    };
    return { x, base: line(a0), inh: line(a1) };
  }, [st]);
  const inhibited = st.kind !== 'none';
  return (
    <div className="gas-bottom gas-bottom--single">
      <XYChart
        x={data.x}
        series={[
          { label: Lz(L('Không ức chế', 'No inhibitor')), ...data.base, dash: inhibited },
          ...(inhibited ? [{ label: Lz(KIND_NAME[st.kind]), ...data.inh, color: 3 }] : []),
        ]}
        marker={0}
        xLabel="1/[S]"
        xUnit="mM⁻¹"
        yLabel="1/v"
        yMin={0}
        yUnit={`${Lz(L('phút', 'min'))}/mM`}
      />
    </div>
  );
}
