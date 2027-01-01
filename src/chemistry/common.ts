import type { StoryStep } from '@/biology/view3d/primitives/story';
import type { LocalizedText, Source } from '@/core/data/dataset';

export const L = (vi: string, en: string): LocalizedText => ({ vi, en });

/** A step of a lesson's story (#495): its name on the time bar (under 30 letters), what it shows. */
export const step = (seconds: number, name: LocalizedText, text = name): StoryStep => ({
  seconds,
  name,
  text,
});

/** Canvas text on a halo of the stage's colour: a line behind it never crosses its letters. */
export function haloText(
  ctx: CanvasRenderingContext2D,
  halo: string,
  text: string,
  x: number,
  y: number,
) {
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = halo;
  ctx.strokeText(text, x, y);
  ctx.restore();
  ctx.fillText(text, x, y);
}

/**
 * Chemistry bibliography. Editions/pages are confirmed by the reviewing teacher
 * (docs/DATA_REVIEW.md); nothing here is used as a number source except where stated.
 */
export const CSRC = {
  sgk10: {
    id: 'sgk-hh10',
    citation:
      'Sách giáo khoa Hóa học 10 (Chương trình GDPT 2018), NXB Giáo dục Việt Nam — cấu tạo nguyên tử, bảng tuần hoàn, liên kết hóa học',
    en: 'Sách giáo khoa Hóa học 10 (Chương trình GDPT 2018), NXB Giáo dục Việt Nam — atomic structure, the periodic table, chemical bonds',
  },
  sgk11: {
    id: 'sgk-hh11',
    citation:
      'Sách giáo khoa Hóa học 11 (Chương trình GDPT 2018), NXB Giáo dục Việt Nam — cân bằng hóa học, hydrocarbon, dẫn xuất halogen, alcohol, carboxylic acid',
    en: 'Sách giáo khoa Hóa học 11 (Chương trình GDPT 2018), NXB Giáo dục Việt Nam — chemical equilibrium, hydrocarbons, halogen derivatives, alcohols, carboxylic acids',
  },
  sgk12: {
    id: 'sgk-hh12',
    citation:
      'Sách giáo khoa Hóa học 12 (Chương trình GDPT 2018), NXB Giáo dục Việt Nam — ester, pin điện hóa, kim loại',
    en: 'Sách giáo khoa Hóa học 12 (Chương trình GDPT 2018), NXB Giáo dục Việt Nam — esters, electrochemical cells, metals',
  },
  iupacTable: {
    id: 'iupac-pt',
    citation: 'IUPAC Periodic Table of the Elements',
    url: 'https://iupac.org/what-we-do/periodic-table-of-elements/',
  },
  nistAsd: {
    id: 'nist-asd',
    citation: 'NIST Atomic Spectra Database — ground-state configurations and ionization energies',
    url: 'https://physics.nist.gov/asd',
  },
  atkins: {
    id: 'atkins',
    citation:
      "P. Atkins, J. de Paula, J. Keeler — Atkins' Physical Chemistry, Oxford University Press",
  },
  griffiths: {
    id: 'griffiths-qm',
    citation: 'D. J. Griffiths — Introduction to Quantum Mechanics, §4.2 The hydrogen atom',
  },
  clayden: {
    id: 'clayden',
    citation:
      'J. Clayden, N. Greeves, S. Warren — Organic Chemistry, 2nd ed., Oxford University Press',
  },
  gillespie: {
    id: 'gillespie-vsepr',
    citation:
      'R. J. Gillespie, I. Hargittai — The VSEPR Model of Molecular Geometry, Allyn & Bacon 1991',
  },
  rdkit: {
    id: 'rdkit',
    citation: 'RDKit: Open-source cheminformatics (ETKDG conformer + MMFF94 optimisation)',
    url: 'https://www.rdkit.org',
  },
  codata: {
    id: 'codata',
    citation: 'CODATA 2022 (NIST) — hằng số vật lý',
    en: 'CODATA 2022 (NIST) — physical constants',
  },
} satisfies Record<string, Source>;

export { usePublishCard } from '@/modules/usePublishCard';

/** The steps of a picture are one after another only to be seen. */
export const AT_ONCE = L(
  'Minh họa: thật ra các bước này xảy ra cùng lúc',
  'Illustration: in fact these steps happen at the same time',
);
