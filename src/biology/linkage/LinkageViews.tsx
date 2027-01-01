import { lazy, Suspense } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { formatNumber } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { StageSkeleton } from '@/app/sim/StageSkeleton';
import type { LocalizedText } from '@/core/data/dataset';
import { Bio3DToolbar } from '@/biology/view3d/switch';
import { useShow3d } from '@/biology/view3d/support';
import { BarList, type Bar } from '@/ui/charts/BarList';
import { LabeledNumber } from '@/ui/ModuleControls';
import { L, usePublishCard } from '../common';
import { LINKAGE_CARD, LINKAGE_TITLE } from '../heredityCards';
import { Segmented } from '../ui';
import { shown, stepAt, storyTime } from '../view3d/primitives/story';
import { MOTION } from '../view3d/texts';
import { linkageClock, linkageStory } from './clock';
import { rising } from './linkage3d/layout';
import { MeiosisPicture } from './MeiosisPicture';
import {
  COUNT_LABELS,
  GAMETES,
  ONE_CROSSOVER,
  ONE_EGG,
  PARENTAL,
  PHENOTYPE,
  frequencyFromCells,
  frequencyFromCounts,
  gameteShares,
  verdictFromCounts,
} from './model';
import { LINKAGE_TABS, restoreLinkage, useLinkage, type LinkageTab } from './store';
import '../bio.css';
import '../heredity.css';

const Linkage3DView = lazy(() =>
  import('./linkage3d/Linkage3DView').then((m) => ({ default: m.Linkage3DView })),
);

const TAB_NAME: Record<LinkageTab, LocalizedText> = {
  testcross: L('Lai phân tích', 'Testcross'),
  counts: L('Câu 2 tr. 59', 'Question 2, p. 59'),
};

/** The parents of the testcross (Fa is the name of their offspring). */
const crossText = (parent: 'male' | 'female') =>
  parent === 'male' ? '♂ F1 BV/bv × ♀ bv/bv' : '♀ F1 BV/bv × ♂ bv/bv';

function TestcrossView() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const { parent, cells, course } = useLinkage();
  const f = parent === 'male' ? 0 : frequencyFromCells(cells);
  const shares = gameteShares(f);
  const pct = (x: number) => `${formatNumber(locale, 100 * x, { maximumSignificantDigits: 4 })} %`;
  const story = linkageStory({ parent, cells });
  const t = storyTime(story, course);
  // The bars grow together, so they always keep the ratio of the shares; the numbers come last.
  const risen = rising(t);
  const done = risen === 1;
  const bars: Bar[] = GAMETES.filter((g) => shares[g] > 0).map((g) => ({
    id: g,
    label: `${g}/bv · ${Lz(PHENOTYPE[g])}`,
    value: shares[g] * risen,
    text: done ? pct(shares[g]) : '',
    strong: !PARENTAL.includes(g),
  }));
  return (
    <div className="bio-scroll heredity">
      <p className="heredity__cross">{crossText(parent)}</p>
      <div className="heredity__meiosis">
        <MeiosisPicture f={f} t={t} label={Lz(story[stepAt(story, course)]?.text ?? L('', ''))} />
        <BarList
          bars={bars}
          max={1}
          label={Lz(L('Tỉ lệ kiểu hình ở Fa', 'Shares of the Fa classes'))}
        />
      </div>
      <p className="heredity__verdict" style={shown(done ? 1 : 0)}>
        {parent === 'male'
          ? Lz(
              L(
                'Liên kết gene hoàn toàn: hai kiểu hình giống bố mẹ, mỗi loại 50 %.',
                'Complete linkage: two parental classes, 50 % each.',
              ),
            )
          : Lz(
              L(
                `Tần số hoán vị gene f = ${pct(cells)} : 2 = ${pct(f)} (tổng hai kiểu tái tổ hợp, thanh màu cam).`,
                `Recombination frequency f = ${pct(cells)} : 2 = ${pct(f)} (the two recombinant classes, orange bars).`,
              ),
            )}
      </p>
      <p className="heredity__note">
        {parent === 'female' && `${Lz(ONE_EGG)} `}
        {f > 0 && `${Lz(ONE_CROSSOVER)} `}
        {Lz(
          L(
            'Ở phép lai phân tích, cá thể bv/bv chỉ cho một loại giao tử bv, nên tỉ lệ kiểu hình ở Fa bằng tỉ lệ các loại giao tử của cá thể F1. Tần số hoán vị gene luôn nhỏ hơn hoặc bằng 50 %.',
            'In a testcross the bv/bv parent gives only bv gametes, so the Fa shares equal the F1 parent’s gamete shares. The recombination frequency is never above 50 %.',
          ),
        )}{' '}
        {Lz(MOTION)}
      </p>
    </div>
  );
}

/** What the frequency of two linked genes says (tr. 54–57): complete linkage or crossing over. */
const CONCLUSION = (f: number): LocalizedText =>
  f === 0
    ? L(
        'Không thấy con tái tổ hợp nào: phù hợp với liên kết hoàn toàn.',
        'No recombinant was seen: consistent with complete linkage.',
      )
    : L('Hai gene liên kết, có hoán vị gene.', 'The genes are linked, with crossing over.');

/** Counts that show no two linked genes: the recombinants cannot be named, so no f is given. */
const NOT_LINKED = {
  independent: L(
    'Hai kiểu hình đầu và hai kiểu hình sau có tổng số con chưa khác nhau rõ rệt (kiểm định χ², α = 0,05): chưa có bằng chứng hai gene liên kết.',
    'The totals of the first two classes and of the last two do not differ significantly (χ² test, α = 0.05): there is no evidence of linkage.',
  ),
  noFit: L(
    'Số liệu này không khớp phép lai phân tích: hai kiểu hình khác nhau ở cả hai tính trạng phải có số con gần bằng nhau, ở đây chúng lệch quá mức ngẫu nhiên (kiểm định χ², α = 0,01). Hãy kiểm tra lại số con.',
    'These counts do not fit a testcross: two classes that differ in both traits should have about equal numbers, and here they differ by more than chance explains (χ² test, α = 0.01). Please check the numbers.',
  ),
} as const;

function CountsView() {
  const Lz = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const counts = useLinkage((s) => s.counts);
  const f = frequencyFromCounts(counts);
  const verdict = verdictFromCounts(counts);
  const total = counts.reduce((s, c) => s + c, 0);
  const [a = 0, b = 0, c = 0, d = 0] = counts;
  const fewer = a + b < c + d ? L('đầu', 'first') : L('sau', 'last');
  const bars: Bar[] = counts.map((c, i) => ({
    id: String(i),
    label: Lz(COUNT_LABELS[i] ?? L('', '')),
    value: c,
    text: formatNumber(locale, c),
  }));
  return (
    <div className="bio-scroll heredity">
      <p className="heredity__cross">
        {Lz(
          L(
            'Ruồi cái dị hợp tử thân xám, mắt đỏ × ruồi đực thân đen, mắt tím (câu 2 tr. 59)',
            'Heterozygous grey-body red-eye female × black-body purple-eye male (question 2, p. 59)',
          ),
        )}
      </p>
      <BarList bars={bars} label={Lz(L('Số con mỗi kiểu hình', 'Flies per class'))} />
      <p className="heredity__verdict">
        {verdict === null || f === null
          ? Lz(L('Hãy nhập số con của mỗi kiểu hình.', 'Enter the number of flies in each class.'))
          : verdict === 'tooFew'
            ? Lz(
                L(
                  `Mới có ${formatNumber(locale, total)} con, chưa đủ để kết luận.`,
                  `Flies counted: ${formatNumber(locale, total)}. Too few to conclude.`,
                ),
              )
            : verdict !== 'linked'
              ? Lz(NOT_LINKED[verdict])
              : Lz(
                  L(
                    `Hai kiểu hình ${fewer.vi} có tổng số con ít hơn rõ rệt (kiểm định χ², α = 0,05) nên là kiểu tái tổ hợp: f = ${formatNumber(locale, Math.round(f * total))} : ${formatNumber(locale, total)} ≈ ${formatNumber(locale, 100 * f, { maximumFractionDigits: 1 })} %. ${CONCLUSION(f).vi}`,
                    `The ${fewer.en} two classes have significantly fewer flies in total (χ² test, α = 0.05), so they are the recombinants: f = ${formatNumber(locale, Math.round(f * total))} : ${formatNumber(locale, total)} ≈ ${formatNumber(locale, 100 * f, { maximumFractionDigits: 1 })} %. ${CONCLUSION(f).en}`,
                  ),
                )}
      </p>
    </div>
  );
}

export function LinkageStage() {
  const Lz = useLocalized();
  const tab = useLinkage((s) => s.tab);
  const parent = useLinkage((s) => s.parent);
  usePublishCard(LINKAGE_CARD);
  const { show3d } = useShow3d('geneLinkage');
  const chips = (
    <>
      <span className="chem-chip">
        <strong className="stage__hud-title">{Lz(LINKAGE_TITLE)}</strong>
      </span>
      <span className="chem-chip">{Lz(TAB_NAME[tab])}</span>
    </>
  );
  // Only the testcross has a 3D picture; the counts tab is a table of numbers (stays 2D).
  if (show3d && tab === 'testcross')
    return (
      <Suspense fallback={<StageSkeleton />}>
        <Linkage3DView
          label={`${Lz(TAB_NAME.testcross)}: ${crossText(parent)}`}
          top={
            <>
              {chips}
              <span className="chem-chip mono">{crossText(parent)}</span>
            </>
          }
        />
      </Suspense>
    );
  return (
    <div className="bio-view">
      <div className="chem-overlay">
        {chips}
        {tab === 'testcross' && <Bio3DToolbar lesson="geneLinkage" />}
      </div>
      {tab === 'testcross' ? <TestcrossView /> : <CountsView />}
    </div>
  );
}

export function LinkagePanel() {
  const Lz = useLocalized();
  // Not the moment of the story: the panel stands still while it plays (#481).
  const { tab, parent, cells, counts } = useLinkage(
    useShallow(({ tab, parent, cells, counts }) => ({ tab, parent, cells, counts })),
  );
  return (
    <div className="chem-form">
      <Segmented<LinkageTab>
        label={L('Phần bài học', 'Part')}
        value={tab}
        options={LINKAGE_TABS.map((t) => ({ id: t, label: TAB_NAME[t] }))}
        onChange={(t) => {
          restoreLinkage({ tab: t });
          linkageClock.open();
        }}
      />
      {tab === 'testcross' ? (
        <>
          <div className="heredity-field">
            <span className="heredity-field__label">
              {Lz(L('Cá thể F1 đem lai phân tích', 'F1 parent of the testcross'))}
            </span>
            <Segmented<'male' | 'female'>
              label={L('Cá thể F1 đem lai phân tích', 'F1 parent of the testcross')}
              value={parent}
              options={[
                { id: 'male', label: L('Đực (Hình 11.1)', 'Male (Fig. 11.1)') },
                { id: 'female', label: L('Cái (Hình 11.2)', 'Female (Fig. 11.2)') },
              ]}
              onChange={(p) => {
                restoreLinkage({ parent: p });
                linkageClock.open();
              }}
            />
          </div>
          {parent === 'female' && (
            <LabeledNumber
              label={Lz(L('Tỉ lệ tế bào có trao đổi chéo (%)', 'Cells with a crossover (%)'))}
              value={Number((cells * 100).toPrecision(12))}
              step={1}
              min={0}
              max={100}
              onChange={(v) => {
                restoreLinkage({ cells: v / 100 });
              }}
            />
          )}
        </>
      ) : (
        counts.map((c, i) => (
          <LabeledNumber
            key={i}
            label={Lz(COUNT_LABELS[i] ?? L('', ''))}
            value={c}
            integer
            step={1}
            min={0}
            max={100000}
            onChange={(v) => {
              restoreLinkage({ counts: counts.map((x, j) => (j === i ? v : x)) });
            }}
          />
        ))
      )}
    </div>
  );
}
