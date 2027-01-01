import { describe, expect, it } from 'vitest';
import {
  analyzeMutation,
  codingToMrna,
  mutate,
  mutatedTranslation,
  translate,
  type Mutation,
} from '../dogma';
import { EFFECT } from '../state';
import {
  beadNames,
  changedBeads,
  changedCodons,
  codonSpan,
  mutationAt,
  mutationModel3d,
  prematureStop,
  proteinText,
  windowFor,
} from './binding';
import { effectOf, selectionCard } from './facts';

/** The lesson's default gene: ATG GCT TTC AAA GGC TGG TAA after "TAC". */
const CODING = 'TACATGGCTTTCAAAGGCTGGTAAGC';

const sub = (pos: number, base: string): Mutation => ({ kind: 'substitution', pos, base });
const ins = (pos: number, bases: string): Mutation => ({ kind: 'insertion', pos, bases });
const del = (pos: number, count: number): Mutation => ({ kind: 'deletion', pos, count });

describe('3D point-mutation model', () => {
  it('the outline is at the mutation: 1 pair, the inserted pairs, or the deleted pairs', () => {
    expect(mutationModel3d(CODING, sub(12, 'T')).marks).toEqual([{ helix: 'mutated', index: 12 }]);
    expect(mutationModel3d(CODING, ins(9, 'GC')).marks).toEqual([
      { helix: 'mutated', index: 9 },
      { helix: 'mutated', index: 10 },
    ]);
    expect(mutationModel3d(CODING, del(9, 3)).marks).toEqual([
      { helix: 'normal', index: 9 },
      { helix: 'normal', index: 10 },
      { helix: 'normal', index: 11 },
    ]);
    for (const m of [sub(4, 'C'), ins(7, 'ATGCA'), del(20, 2), ins(0, 'G'), del(0, 1)]) {
      const model = mutationModel3d(CODING, m);
      const n = m.kind === 'substitution' ? 1 : m.kind === 'insertion' ? m.bases.length : m.count;
      expect(model.marks, JSON.stringify(m)).toHaveLength(n);
      expect(model.marks[0]?.index).toBe(m.pos);
    }
  });

  it('the mutated helix is mutate(); its translation is mutatedTranslation()', () => {
    for (const m of [sub(12, 'T'), sub(8, 'C'), ins(9, 'G'), ins(9, 'GCA'), del(9, 1), del(3, 3)]) {
      const model = mutationModel3d(CODING, m);
      expect(model.normal.coding).toBe(CODING);
      expect(model.mutated.coding).toBe(mutate(CODING, m));
      const mt = mutatedTranslation(CODING, m);
      expect(model.mutated.mrna).toBe(mt.mrna);
      expect(model.mutated.t).toEqual(mt.t);
      const a = analyzeMutation(CODING, m);
      expect(model.effect).toBe(a.effect);
      expect(model.firstChange).toBe(a.firstChange);
    }
  });

  it('unchanged base pairs keep their slot; inserted bases bulge between neighbours; deletions leave a gap', () => {
    const i = mutationModel3d(CODING, ins(9, 'GC'));
    expect(Array.from(i.mutated.slot.slice(0, 9))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(i.mutated.slot[9]).toBeCloseTo(8 + 1 / 3);
    expect(i.mutated.slot[10]).toBeCloseTo(8 + 2 / 3);
    expect(Array.from(i.mutated.slot.slice(11))).toEqual(
      Array.from({ length: CODING.length - 9 }, (_, k) => 9 + k),
    );
    expect(i.bulge).toEqual({ from: 9, to: 11 });
    const d = mutationModel3d(CODING, del(9, 2));
    expect(d.gap).toEqual({ from: 9, to: 11 });
    expect(d.mutated.slot[8]).toBe(8);
    expect(d.mutated.slot[9]).toBe(11);
    // Every unchanged base sits under the same base of the normal DNA.
    for (let j = 0; j < d.mutated.coding.length; j++)
      expect(d.mutated.coding[j]).toBe(CODING[d.mutated.slot[j] ?? -1]);
  });

  it('the changed-codon highlight starts at the first changed amino acid', () => {
    for (const m of [sub(12, 'T'), sub(6, 'A'), ins(9, 'G'), del(9, 1), del(9, 3)]) {
      const model = mutationModel3d(CODING, m);
      const hot = changedCodons(model);
      if (model.firstChange < 0) expect(hot).toEqual([]);
      else {
        // Never before firstChange, stop codons excepted.
        expect(hot[0] ?? model.firstChange).toBe(model.firstChange);
        expect(hot.every((c) => c >= model.firstChange)).toBe(true);
        expect(hot.some((c) => model.mutated.t.codons[c]?.entry?.stop)).toBe(false);
      }
    }
  });

  it('a codon the normal mRNA has too is not highlighted while the frame is kept', () => {
    const hot = (m: Mutation) => changedCodons(mutationModel3d(CODING, m));
    expect(hot(sub(12, 'G'))).toEqual([3]); // AAA → GAA: GGC and UGG after it are the same
    expect(hot(ins(12, 'AAA'))).toEqual([3]); // the inserted codon only
    expect(hot(ins(12, 'GGG'))).toEqual([3]);
    expect(hot(del(9, 3))).toEqual([]); // UUC is gone, nothing left is new
    expect(hot(del(11, 3))).toEqual([2]); // UUC AAA → UUA, a codon the normal mRNA does not have
    // A frameshift still marks every codon from the first change on.
    const shift = mutationModel3d(CODING, ins(9, 'G'));
    expect(changedCodons(shift)).toEqual(
      shift.mutated.t.codons.filter((c) => c.index >= 2 && !c.entry?.stop).map((c) => c.index),
    );
  });

  it('whole codons added or lost: a new or a lost stop codon is said in the effect', () => {
    const desc = (m: Mutation) => {
      const model = mutationModel3d(CODING, m);
      expect(model.effect).toBe('inFrameIndel');
      return effectOf(model).desc;
    };
    expect(desc(ins(12, 'TAA')).vi).toContain('kết thúc sớm');
    expect(desc(ins(12, 'TAA')).en).toContain('premature stop');
    expect(desc(del(21, 3)).vi).toContain('mất bộ ba kết thúc ban đầu');
    expect(desc(del(21, 3)).en).toContain('removes the original stop codon');
    expect(desc(del(18, 6)).vi).toContain('mất bộ ba kết thúc ban đầu');
    // Ordinary changes keep the plain sentence: TTC lost, TGG + TAA joined into TAA, GCA added.
    for (const m of [del(9, 3), del(19, 3), ins(9, 'GCA')])
      expect(desc(m), JSON.stringify(m)).toEqual(EFFECT.inFrameIndel.desc);
    // The same six amino acids: none is added or lost, whether a stop codon is left or not.
    for (const m of [ins(21, 'TGA'), ins(18, 'TGGTAA')]) {
      expect(desc(m).vi, JSON.stringify(m)).toMatch(/Protein không đổi\.$/);
      expect(desc(m).en, JSON.stringify(m)).toMatch(/The protein is unchanged\.$/);
    }
    expect(desc(del(21, 3)).vi).not.toContain('thêm/mất amino acid');
  });

  it('whole codons added or lost: “cut short” and “unchanged” only when the chain is so', () => {
    const bases = ['A', 'C', 'G', 'T'];
    const codons = bases.flatMap((a) => bases.flatMap((b) => bases.map((c) => a + b + c)));
    // The default gene, and one whose stop codon is followed by another one.
    for (const coding of [CODING, 'TACATGGCTTTCAAAGGCTGGTAATAGC']) {
      const at = Array.from({ length: coding.length }, (_, i) => i);
      const changes = [
        ...at.flatMap((pos) => codons.map((c) => ins(pos, c))),
        ...['GGGTAA', 'TGGTAA', 'CTATAG'].map((b) => ins(18, b)),
        ...at.flatMap((pos) =>
          [3, 6].flatMap((n) => (pos + n <= coding.length ? del(pos, n) : [])),
        ),
      ];
      let seen = 0;
      for (const m of changes) {
        const model = mutationModel3d(coding, m);
        if (model.effect !== 'inFrameIndel') continue;
        seen++;
        const { vi } = effectOf(model).desc;
        const tag = `${JSON.stringify(m)}: ${vi}`;
        const [a, b] = [model.normal.t.protein, model.mutated.t.protein];
        // A deletion can also shorten the chain without a new stop codon.
        if (m.kind === 'insertion') expect(vi.includes('ngắn lại'), tag).toBe(b.length < a.length);
        else if (vi.includes('ngắn lại')) expect(b.length, tag).toBeLessThan(a.length);
        expect(vi.includes('Protein không đổi'), tag).toBe(
          a === b && model.mutated.t.stopIndex >= 0,
        );
        expect(/thêm\/mất amino acid|bị thay bằng/.test(vi), tag).toBe(a !== b);
      }
      expect(seen).toBeGreaterThan(1000);
    }
  });

  it('three bases inside a codon can replace an amino acid: none is added or lost', () => {
    const model = mutationModel3d('ATGCAATAA', ins(4, 'TGT'));
    expect([model.normal.t.protein, model.mutated.t.protein]).toEqual(['MQ', 'ML']);
    const { vi, en } = effectOf(model).desc;
    expect(vi).toContain('1 amino acid bị thay bằng 1 amino acid khác');
    expect(en).toContain('1 amino acid is replaced by 1 different one');
    expect(vi).not.toContain('thêm/mất amino acid');
  });

  it('every kind of change: the sentence says what the two chains show', () => {
    const bases = ['A', 'C', 'G', 'T'];
    const longer = (list: string[]) => list.flatMap((s) => bases.map((b) => s + b));
    const pieces = [bases, longer(bases), longer(longer(bases)), ['ATGCAA', 'CAAT', 'TAACAT']];
    /** Shared start and end of the chains taken away: what was replaced by what. */
    const difference = (a: string, b: string) => {
      let p = 0;
      while (p < Math.min(a.length, b.length) && a[p] === b[p]) p++;
      let q = 0;
      while (q < Math.min(a.length, b.length) - p && a.at(-1 - q) === b.at(-1 - q)) q++;
      return [a.length - p - q, b.length - p - q] as const;
    };
    const wrong = new Set<string>();
    const met = new Set<string>();
    // The default gene; the reviewers'; repeats around both ends; no stop codon; no start codon.
    for (const coding of [
      CODING,
      'ATGCAATAA',
      'ATGAAATAAATGAAATAA',
      'AATGATGAAATAATAAG',
      'CATGAAACC',
      'ATGTTTCAATG',
      'ACGCAATAA',
    ]) {
      const changes: Mutation[] = [];
      for (let pos = 0; pos < coding.length; pos++) {
        for (const b of bases) changes.push(sub(pos, b));
        for (const b of pieces.flat()) changes.push(ins(pos, b));
        for (let n = 1; pos + n <= coding.length; n++) changes.push(del(pos, n));
      }
      for (const m of changes) {
        const model = mutationModel3d(coding, m);
        const { t: n } = model.normal;
        const { t } = model.mutated;
        const { desc } = effectOf(model);
        const both = `${desc.vi} | ${desc.en}`;
        met.add(model.effect);
        const check = (ok: boolean, what: string) => {
          if (!ok)
            wrong.add(
              `${what}: ${coding} ${JSON.stringify(m)} ${model.effect} ${n.protein}→${t.protein} ${desc.vi}`,
            );
        };
        const says = (vi: RegExp, en: RegExp, holds: boolean, always = false) => {
          check(vi.test(desc.vi) === en.test(desc.en), `languages ${String(vi)}`);
          const said = vi.test(desc.vi);
          check(always ? said === holds : !said || holds, String(vi));
        };
        const [lost, added] = difference(n.protein, t.protein);
        const codon = n.codons.find((c) => m.pos >= c.pos && m.pos < c.pos + 3);
        const now = t.codons.find((c) => m.pos >= c.pos && m.pos < c.pos + 3);
        // The chain shown is the lesson's own rule: from the first AUG.
        check(t.protein === translate(codingToMrna(model.mutated.coding)).protein, 'first AUG');
        const kept = n.protein === t.protein && n.start >= 0 && n.stopIndex < 0 === t.stopIndex < 0;
        says(
          /[Pp]rotein không đổi|không đổi trình tự protein/,
          /protein (sequence )?is unchanged/,
          kept,
          !['unchanged', 'none', 'startGain', 'startLoss'].includes(model.effect),
        );
        says(/thêm\/mất amino acid/, /amino acids are added\/lost/, (lost === 0) !== (added === 0));
        says(/^Một amino acid bị thay/, /^One amino acid is replaced/, lost === 1 && added === 1);
        const swap = /(\d+) amino acid bị thay bằng (\d+)/.exec(desc.vi);
        if (swap) check(Number(swap[1]) === lost && Number(swap[2]) === added, 'numbers replaced');
        says(/ngắn lại/, /shortened|cut short/, t.protein.length < n.protein.length);
        says(/kéo dài/, /extended/, t.protein.length > n.protein.length);
        says(
          /cùng amino acid/,
          /same amino acid/,
          !!codon && !!now && !now.entry?.stop && codon.entry?.aa === now.entry?.aa,
        );
        says(
          /vẫn là bộ ba kết thúc/,
          /still a stop codon/,
          !!codon?.entry?.stop && !!now?.entry?.stop,
        );
        const none = n.start < 0 && model.effect !== 'unchanged';
        says(/không có bộ ba mở đầu/, /no AUG start codon/, none, true);
        says(/tạo ra một bộ ba AUG/, /creates one/, none && t.start >= 0, true);
        check(!/undefined|NaN/.test(both), 'text');
        // With all from the ATG on still there (AATG without either A), the start codon is not lost.
        if (model.effect === 'startLoss')
          check(!model.mutated.coding.endsWith(coding.slice(n.start)), 'start');
      }
    }
    expect([...wrong].slice(0, 12), `${String(wrong.size)} wrong`).toEqual([]);
    expect([...met].sort()).toEqual(Object.keys(EFFECT).sort());
  });

  it('silent: identical chains, nothing highlighted', () => {
    // GCT → GCC (Ala → Ala).
    const model = mutationModel3d(CODING, sub(8, 'C'));
    expect(model.effect).toBe('silent');
    expect(beadNames(model.mutated.t)).toEqual(beadNames(model.normal.t));
    expect(changedBeads(model, 'normal')).toEqual([]);
    expect(changedBeads(model, 'mutated')).toEqual([]);
    expect(changedCodons(model)).toEqual([]);
  });

  it('nonsense: the mutated chain is as long as the mutated translation; the lost tail is marked', () => {
    // AAA → TAA at position 13: the lesson's default.
    const model = mutationModel3d(CODING, sub(12, 'T'));
    expect(model.effect).toBe('nonsense');
    expect(beadNames(model.mutated.t)).toHaveLength(model.mutated.t.protein.length);
    expect(proteinText(model.mutated.t)).toBe('Met–Ala–Phe');
    expect(proteinText(model.normal.t)).toBe('Met–Ala–Phe–Lys–Gly–Trp');
    expect(changedBeads(model, 'normal')).toEqual([3, 4, 5]);
    expect(changedBeads(model, 'mutated')).toEqual([]);
  });

  it('missense: only the swapped amino acid is marked, on both chains', () => {
    // GGC → AGC at position 16 (Gly → Ser); Trp after it is the same on both chains.
    const model = mutationModel3d(CODING, sub(15, 'A'));
    expect(model.effect).toBe('missense');
    expect(proteinText(model.normal.t)).toBe('Met–Ala–Phe–Lys–Gly–Trp');
    expect(proteinText(model.mutated.t)).toBe('Met–Ala–Phe–Lys–Ser–Trp');
    expect(changedBeads(model, 'normal')).toEqual([model.firstChange]);
    expect(changedBeads(model, 'mutated')).toEqual([model.firstChange]);
    expect(model.firstChange).toBe(4);
  });

  it('marked beads are exactly those that differ from the other chain at the same number', () => {
    for (const m of [
      sub(12, 'T'),
      sub(15, 'A'),
      del(9, 1),
      del(9, 3),
      ins(9, 'G'),
      ins(10, 'AT'),
    ]) {
      const model = mutationModel3d(CODING, m);
      const a = beadNames(model.normal.t);
      const b = beadNames(model.mutated.t);
      const diff = (own: string[], other: string[]): number[] =>
        own.flatMap((x, k) => (k >= model.firstChange && x !== other[k] ? [k] : []));
      expect(changedBeads(model, 'normal')).toEqual(diff(a, b));
      expect(changedBeads(model, 'mutated')).toEqual(diff(b, a));
    }
  });

  it('frameshift: brackets after the first change sit elsewhere than the normal ones', () => {
    for (const m of [del(9, 1), ins(9, 'G'), ins(10, 'AT')]) {
      const model = mutationModel3d(CODING, m);
      expect(model.effect).toBe('frameshift');
      const f = model.firstChange;
      for (let c = 0; c < f; c++)
        expect(codonSpan(model, 'mutated', c)).toEqual(codonSpan(model, 'normal', c));
      const after = model.mutated.t.codons.filter((c) => c.index >= f).map((c) => c.index);
      expect(after.length).toBeGreaterThan(0);
      for (const c of after) {
        const a = codonSpan(model, 'mutated', c);
        const b = codonSpan(model, 'normal', c);
        expect(a, `codon ${String(c)}`).not.toEqual(b);
      }
    }
    // In frame: brackets after the indel line up again with the normal ones.
    const inFrame = mutationModel3d(CODING, del(9, 3));
    expect(inFrame.effect).toBe('inFrameIndel');
    expect(codonSpan(inFrame, 'mutated', 3)).toEqual(codonSpan(inFrame, 'normal', 4));
  });

  it('premature stop: decided by where the stop codon sits, not by the chain length', () => {
    const cases: [Mutation, string, boolean][] = [
      [sub(12, 'T'), 'nonsense', true], // AAA → TAA
      [sub(8, 'C'), 'silent', false],
      [sub(15, 'A'), 'missense', false],
      [del(9, 3), 'inFrameIndel', false], // TTC removed: shorter chain, same stop
      [del(6, 6), 'inFrameIndel', false], // GCT TTC removed
      [del(19, 3), 'inFrameIndel', false], // TGG + TAA joined into TAA: Trp lost, same stop
      [ins(12, 'TAA'), 'inFrameIndel', true], // a stop codon inserted in frame
      [ins(21, 'TGA'), 'inFrameIndel', false], // stop right in front of TAA: same protein
      [ins(12, 'TA'), 'frameshift', true], // … TTC TAA: the new frame stops at once
      [del(7, 1), 'frameshift', false], // the new frame has no stop
    ];
    for (const [m, effect, cut] of cases) {
      const model = mutationModel3d(CODING, m);
      const tag = `${m.kind} at ${String(m.pos)}`;
      expect(model.effect, tag).toBe(effect);
      expect(prematureStop(model), tag).toBe(cut);
      // A cut chain never keeps every amino acid of the normal one.
      if (cut) expect(model.mutated.t.protein.startsWith(model.normal.t.protein), tag).toBe(false);
    }
    // ins(21, 'TGA') keeps the normal protein: nothing is cut.
    const same = mutationModel3d(CODING, ins(21, 'TGA'));
    expect(same.mutated.t.protein).toBe(same.normal.t.protein);
  });

  it('a long sequence draws a window around the site', () => {
    expect(windowFor(26, 12, 600)).toEqual({ from: 0, to: 26 });
    const w = windowFor(3000, 1500, 600);
    expect(w.to - w.from).toBe(600);
    expect(w.from).toBeLessThanOrEqual(1500);
    expect(w.to).toBeGreaterThan(1500);
    expect(windowFor(3000, 2990, 600)).toEqual({ from: 2400, to: 3000 });
  });
});

it('a codon the mutated mRNA has not been read to yet is not said to be missing', () => {
  const model = mutationModel3d('ATGGCTTGCAAATAA', sub(3, 'G'));
  const says = (step: number, kind: 'codon' | 'bead') =>
    selectionCard(
      mutationAt(model, step),
      kind === 'codon' ? { kind, helix: 'normal', codon: 1 } : { kind, helix: 'normal', index: 1 },
      String,
    )
      ?.lines.map((l) => l.vi)
      .join(' ');
  expect(says(1, 'codon')).toContain('chưa được đọc tới bộ ba thứ 2');
  expect(says(1, 'codon')).not.toContain('không có bộ ba');
  expect(says(2, 'codon')).toContain('GCU');
  expect(says(1, 'bead')).toContain('chưa dịch mã tới đây');
  expect(says(1, 'bead')).not.toContain('khác nhau');
  expect(says(2, 'bead')).toContain('giống nhau');
  // Nor a base pair of the mutated DNA ahead of it.
  const pair = (step: number) =>
    selectionCard(mutationAt(model, step), { kind: 'pair', helix: 'mutated', index: 9 }, String)
      ?.lines.map((l) => l.vi)
      .join(' ');
  expect(pair(1)).toContain('chưa được đọc tới đây');
  expect(pair(1)).not.toContain('ngoài khung đọc');
  expect(
    selectionCard(model, { kind: 'pair', helix: 'mutated', index: 9 }, String)
      ?.lines.map((l) => l.vi)
      .join(' '),
  ).toContain('Thuộc bộ ba thứ 4');
});
