/**
 * Words of the 3D view of "Đột biến điểm" that carry the model's values (pure): the change chip,
 * the picture's description and the picked part's card. Every base, position, codon and amino
 * acid comes from the lesson's model (`binding.ts`); `fmt` writes whole numbers for the learner's
 * locale (positions are 1-based, as in the panel).
 */
import type { LocalizedText } from '@/core/data/dataset';
import { L } from '../../common';
import type { Codon } from '../dogma';
import { BASE_NAME } from '../dogma3d/components';
import { EFFECT } from '../state';
import {
  beadNames,
  codonAt,
  inBulge,
  lostStop,
  mutationAt,
  prematureStop,
  strandOf,
  type HelixId,
  type MutationModel3D,
} from './binding';
import { HELIX_NAME, type MutationSelection } from './components';

type Fmt = (n: number) => string;

const both = (vi: string, en: string) => L(vi, en);
const baseName = (b: string) => BASE_NAME[b] ?? L(b, b);

/** The change in words: "Thay A bằng T ở vị trí 13", "Thêm GC trước vị trí 13", "Mất 2 …". */
export function changeChip(model: MutationModel3D, fmt: Fmt): LocalizedText {
  const m = model.m;
  const p = fmt(m.pos + 1);
  if (m.kind === 'substitution') {
    const was = model.normal.coding[m.pos] ?? '';
    if (model.effect === 'unchanged')
      return both(
        `Nucleotide mới trùng nucleotide cũ (${was}) ở vị trí ${p}`,
        `The new base is the old one (${was}) at position ${p}`,
      );
    return both(`Thay ${was} bằng ${m.base} ở vị trí ${p}`, `${was} → ${m.base} at position ${p}`);
  }
  if (m.kind === 'insertion')
    return both(`Thêm ${m.bases} trước vị trí ${p}`, `${m.bases} inserted before position ${p}`);
  const lost = model.normal.coding.slice(m.pos, m.pos + m.count);
  return both(
    `Mất ${fmt(m.count)} nucleotide (${lost}) từ vị trí ${p}`,
    `${fmt(m.count)} base(s) (${lost}) deleted from position ${p}`,
  );
}

/** A step of the story, on the time bar. */
export function stepName(model: MutationModel3D, step: number): LocalizedText {
  if (step <= 0) return both('DNA bình thường', 'Normal DNA');
  const read = mutationAt(model, step).mutated.t.codons.length;
  if (step === 1)
    return model.effect === 'unchanged'
      ? both('DNA không đổi', 'The DNA stays the same')
      : both('DNA thay đổi', 'The DNA changes');
  return both(
    `Bộ ba ${read}/${model.mutated.t.codons.length}`,
    `Codon ${read}/${model.mutated.t.codons.length}`,
  );
}

/** What has happened by a step before the last one (after it: `effectOf`). */
export function stepCaption(model: MutationModel3D, step: number, fmt: Fmt): LocalizedText {
  if (step <= 0)
    return both(
      'Hai DNA còn giống nhau: đột biến chưa xảy ra.',
      'The two DNAs are still the same: the mutation has not happened yet.',
    );
  const c = mutationAt(model, step).mutated.t.codons.at(-1);
  if (step === 1 && model.effect === 'unchanged')
    return both(
      'Nucleotide mới giống nucleotide cũ: DNA không đổi.',
      'The new base is the same as the old one: the DNA is unchanged.',
    );
  if (step === 1 || !c)
    return both(
      'DNA đã thay đổi. Tiếp theo, đọc từng bộ ba của mRNA đột biến từ chỗ đó.',
      'The DNA has changed. Next, the mutated mRNA is read codon by codon from there.',
    );
  const r = codonReading(c);
  return both(
    `Bộ ba thứ ${fmt(c.index + 1)} của mRNA đột biến: ${r.vi}.`,
    `Codon ${fmt(c.index + 1)} of the mutated mRNA: ${r.en}.`,
  );
}

/** The picture's description for screen readers. */
export function pictureLabel(model: MutationModel3D, fmt: Fmt): LocalizedText {
  const c = changeChip(model, fmt);
  const a = fmt(beadNames(model.normal.t).length);
  const b = fmt(beadNames(model.mutated.t).length);
  return both(
    `DNA bình thường (${fmt(model.normal.coding.length)} cặp nucleotide) và DNA đột biến (${fmt(model.mutated.coding.length)} cặp): ${c.vi}. Protein bình thường ${a} amino acid, protein đột biến ${b} amino acid.`,
    `Normal DNA (${fmt(model.normal.coding.length)} base pairs) and mutated DNA (${fmt(model.mutated.coding.length)}): ${c.en}. Normal protein ${a} amino acids, mutated protein ${b}.`,
  );
}

export interface PartCard {
  title: LocalizedText;
  lines: LocalizedText[];
}

/** "AUG → Met (Methionine)" or "UAA → bộ ba kết thúc". */
function codonReading(c: Codon): LocalizedText {
  const e = c.entry;
  if (!e) return both(`${c.codon} → ?`, `${c.codon} → ?`);
  if (e.stop) return both(`${c.codon} → bộ ba kết thúc`, `${c.codon} → stop codon`);
  return both(`${c.codon} → ${e.three} (${e.name})`, `${c.codon} → ${e.three} (${e.name})`);
}

function codonLine(model: MutationModel3D, helix: HelixId, i: number, fmt: Fmt): LocalizedText {
  const c = codonAt(model, helix, i);
  const h = HELIX_NAME[helix];
  if (c) {
    const r = codonReading(c);
    return both(
      `Thuộc bộ ba thứ ${fmt(c.index + 1)} của mRNA ${h.vi}: ${r.vi}.`,
      `In codon ${fmt(c.index + 1)} of the ${h.en} mRNA: ${r.en}.`,
    );
  }
  const { start } = strandOf(model, helix).t;
  if (model.reading && helix === 'mutated' && start >= 0 && i >= start)
    return both(
      'mRNA đột biến chưa được đọc tới đây.',
      'The mutated mRNA is not read this far yet.',
    );
  return start < 0
    ? both('mRNA này không có bộ ba mở đầu AUG.', 'This mRNA has no AUG start codon.')
    : both(
        'Nằm ngoài khung đọc: không được dịch mã.',
        'Outside the reading frame: not translated.',
      );
}

/** An amino acid of a chain, or why there is none. */
function residueLine(model: MutationModel3D, helix: HelixId, k: number, fmt: Fmt): LocalizedText {
  const t = strandOf(model, helix).t;
  const list = t.codons.filter((c) => !c.entry?.stop);
  const c = list[k];
  const h = HELIX_NAME[helix];
  const head = both(
    helix === 'normal' ? 'Bình thường' : 'Đột biến',
    helix === 'normal' ? 'Normal' : 'Mutated',
  );
  if (c?.entry) {
    const e = c.entry;
    return both(
      `${head.vi}: ${e.three} (${e.name}), từ bộ ba ${c.codon}.`,
      `${head.en}: ${e.three} (${e.name}), from codon ${c.codon}.`,
    );
  }
  if (model.reading && helix === 'mutated')
    return both(`${head.vi}: chưa dịch mã tới đây.`, `${head.en}: not translated this far yet.`);
  return t.start < 0
    ? both(
        `${head.vi}: không có — mRNA ${h.vi} không có bộ ba mở đầu AUG.`,
        `${head.en}: none — the ${h.en} mRNA has no AUG start codon.`,
      )
    : both(
        `${head.vi}: không có — chuỗi chỉ có ${fmt(list.length)} amino acid.`,
        `${head.en}: none — the chain has only ${fmt(list.length)} amino acids.`,
      );
}

/** Title and lines of the picked part's card. */
export function selectionCard(
  model: MutationModel3D,
  sel: MutationSelection,
  fmt: Fmt,
): PartCard | null {
  switch (sel.kind) {
    case 'pair': {
      const s = strandOf(model, sel.helix);
      const b = s.coding[sel.index];
      const p = s.template[sel.index];
      if (!b || !p) return null;
      const n = fmt(sel.index + 1);
      const lines: LocalizedText[] = [
        both(
          `${baseName(b).vi} (${b}) trên mạch bổ sung, ${baseName(p).vi} (${p}) trên mạch khuôn.`,
          `${baseName(b).en} (${b}) on the coding strand, ${baseName(p).en} (${p}) on the template strand.`,
        ),
      ];
      if (sel.helix === 'normal') {
        lines.unshift(
          both(
            `DNA bình thường · cặp nucleotide thứ ${n}. Đã đặt vị trí đột biến ở đây (vị trí ${n}).`,
            `Normal DNA · base pair ${n}. The mutation site is now here (position ${n}).`,
          ),
        );
        const m = model.m;
        if (m.kind === 'deletion' && sel.index >= m.pos && sel.index < m.pos + m.count)
          lines.push(
            both('Cặp này bị mất ở DNA đột biến.', 'This pair is lost in the mutated DNA.'),
          );
      } else {
        lines.unshift(
          both(
            `DNA đột biến · cặp nucleotide thứ ${n} (đếm trên DNA đột biến).`,
            `Mutated DNA · base pair ${n} (counted on the mutated DNA).`,
          ),
        );
        const m = model.m;
        if (m.kind === 'substitution' && sel.index === m.pos && model.effect !== 'unchanged') {
          const was = model.normal.coding[m.pos] ?? '';
          lines.push(
            both(
              `Cặp bị thay: DNA bình thường có ${was} ở vị trí này.`,
              `The substituted pair: the normal DNA has ${was} here.`,
            ),
          );
        } else if (inBulge(model, sel.index))
          lines.push(
            both(
              'Cặp được thêm vào: DNA bình thường không có cặp này.',
              'An inserted pair: the normal DNA does not have it.',
            ),
          );
      }
      lines.push(codonLine(model, sel.helix, sel.index, fmt));
      return {
        title: both(`Cặp ${b}–${p}`, `Pair ${b}–${p}`),
        lines,
      };
    }
    case 'codon': {
      const s = strandOf(model, sel.helix);
      const c = s.t.codons[sel.codon];
      if (!c) return null;
      const h = HELIX_NAME[sel.helix];
      const lines: LocalizedText[] = [
        both(
          `Bộ ba thứ ${fmt(c.index + 1)} của mRNA ${h.vi}, vị trí ${fmt(c.pos + 1)}–${fmt(c.pos + 3)}.`,
          `Codon ${fmt(c.index + 1)} of the ${h.en} mRNA, positions ${fmt(c.pos + 1)}–${fmt(c.pos + 3)}.`,
        ),
        codonReading(c),
      ];
      const other = strandOf(model, sel.helix === 'normal' ? 'mutated' : 'normal').t.codons[
        sel.codon
      ];
      const oh = HELIX_NAME[sel.helix === 'normal' ? 'mutated' : 'normal'];
      if (other) {
        const r = codonReading(other);
        lines.push(
          both(
            `Bộ ba cùng thứ tự trên mRNA ${oh.vi}: ${r.vi}.`,
            `The codon with the same number on the ${oh.en} mRNA: ${r.en}.`,
          ),
        );
      } else if (model.reading && sel.helix === 'normal')
        lines.push(
          both(
            `Ở bước này, mRNA ${oh.vi} chưa được đọc tới bộ ba thứ ${fmt(c.index + 1)}.`,
            `At this step the ${oh.en} mRNA has not been read as far as codon ${fmt(c.index + 1)}.`,
          ),
        );
      else
        lines.push(
          both(
            `mRNA ${oh.vi} không có bộ ba thứ ${fmt(c.index + 1)} trong khung đọc.`,
            `The ${oh.en} mRNA has no codon ${fmt(c.index + 1)} in its reading frame.`,
          ),
        );
      return { title: both(`Bộ ba ${c.codon}`, `Codon ${c.codon}`), lines };
    }
    case 'bead': {
      const k = sel.index;
      const a = beadNames(model.normal.t)[k];
      const b = beadNames(model.mutated.t)[k];
      if (a === undefined && b === undefined) return null;
      const same = a !== undefined && a === b;
      return {
        title: both(`Amino acid thứ ${fmt(k + 1)}`, `Amino acid ${fmt(k + 1)}`),
        lines: [
          residueLine(model, 'normal', k, fmt),
          residueLine(model, 'mutated', k, fmt),
          ...(model.reading && b === undefined
            ? []
            : [
                same
                  ? both('Hai chuỗi giống nhau ở vị trí này.', 'Both chains are the same here.')
                  : both('Hai chuỗi khác nhau ở vị trí này.', 'The chains differ here.'),
              ]),
        ],
      };
    }
  }
}

/** How many amino acids of `a` gave way to how many of `b` (what both ends share left out). */
function replaced(a: string, b: string): [number, number] {
  const n = Math.min(a.length, b.length);
  let head = 0;
  while (head < n && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < n - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return [a.length - head - tail, b.length - head - tail];
}

/**
 * The effect's name and description, for the 3D view and the 2D page. What a kind of mutation
 * usually does is not always what this one did (a stop codon still read as stop, an amino acid
 * replaced by three added bases, a stop codon created or lost): the words follow the two chains.
 */
export function effectOf(model: MutationModel3D): { name: LocalizedText; desc: LocalizedText } {
  const e = EFFECT[model.effect];
  const { normal, mutated } = model;
  if (model.effect === 'none' && mutated.t.start >= 0)
    return {
      name: both('Tạo bộ ba mở đầu', 'New start codon'),
      desc: both(
        'Trình tự ban đầu không có bộ ba mở đầu AUG; đột biến tạo ra một bộ ba AUG nên dịch mã bắt đầu từ đó.',
        'The original sequence has no AUG start codon; the mutation creates one, so translation starts there.',
      ),
    };
  if (model.effect === 'silent') {
    const codon = codonAt(model, 'normal', model.m.pos);
    if (codon && !codon.entry?.stop) return e;
    return {
      name: e.name,
      desc: codon
        ? both(
            'Bộ ba mới vẫn là bộ ba kết thúc: protein không đổi.',
            'The new codon is still a stop codon: the protein is unchanged.',
          )
        : both(
            'Nucleotide này không thuộc bộ ba nào được dịch mã: protein không đổi.',
            'This base belongs to no codon that is translated: the protein is unchanged.',
          ),
    };
  }
  if (model.effect !== 'inFrameIndel' && model.effect !== 'frameshift') return e;
  const same = model.firstChange < 0;
  const [lost, added] = replaced(normal.t.protein, mutated.t.protein);
  const desc =
    model.effect === 'frameshift' || (!same && (lost === 0 || added === 0))
      ? e.desc
      : same
        ? both(
            'Thêm hoặc mất trọn bộ ba, khung đọc giữ nguyên.',
            'Whole codons inserted or deleted, the frame is kept.',
          )
        : both(
            `Khung đọc phía sau giữ nguyên; so với chuỗi bình thường, ${String(lost)} amino acid bị thay bằng ${String(added)} amino acid khác.`,
            `The frame after the change is kept; compared with the normal chain, ${String(lost)} amino acid${lost === 1 ? ' is' : 's are'} replaced by ${String(added)} different one${added === 1 ? '' : 's'}.`,
          );
  const more =
    same && normal.t.stopIndex < 0 === mutated.t.stopIndex < 0
      ? both(' Protein không đổi.', ' The protein is unchanged.')
      : prematureStop(model) && mutated.t.protein.length < normal.t.protein.length
        ? both(
            ' Đột biến này còn tạo ra bộ ba kết thúc sớm: chuỗi polypeptide bị ngắn lại.',
            ' It also creates a premature stop codon: the polypeptide is cut short.',
          )
        : lostStop(model)
          ? both(
              ' Đột biến này còn làm mất bộ ba kết thúc ban đầu: dịch mã không còn dừng ở chỗ cũ.',
              ' It also removes the original stop codon: translation no longer stops where it did.',
            )
          : null;
  return more ? { name: e.name, desc: both(desc.vi + more.vi, desc.en + more.en) } : { ...e, desc };
}
