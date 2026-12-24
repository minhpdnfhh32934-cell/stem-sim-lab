import { describe, expect, it } from 'vitest';

/** Every biology source file (the lessons' texts are inline LocalizedText); tests excluded. */
const SOURCES = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/**
 * One spelling per term across the biology lessons (UI audit UI-45), the one of the KNTT textbook
 * (audit 24/12/2026): other spelling → the one kept.
 */
const OTHER_SPELLINGS: readonly [RegExp, string][] = [
  [/[Cc]r[oô]matit/, 'chromatid'],
  [/\bADN\b/, 'DNA'],
  [/\b[mtr]?ARN\b/, 'RNA, mRNA, tRNA, rRNA'],
  [/[Nn]uclêô/, 'nucleotide'],
  [/[Pp]ôli/, 'polymerase, polypeptide'],
  [/[Aa]xit amin/, 'amino acid'],
  [/[Kk]iểu gen(?!e)/, 'kiểu gene'],
  [/(?:[Vv]ốn|[Bb]ản sao|di nhập|[Mm]ỗi) gen(?!e)/, 'gene'],
  [/(?:hai|2|một|số) alen/, 'allele'],
  [/[Ee]nzim/, 'enzyme'],
  [/[Rr]ibôxôm/, 'ribosome (SGK, bài Tế bào)'],
  [/[Mm]inh hoạ/, 'minh họa'],
];

describe('biology terms', () => {
  it('reads the source files', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(50);
  });

  it.each(OTHER_SPELLINGS)('no lesson writes %s (kept: %s)', (other) => {
    const hits = Object.entries(SOURCES)
      // Comments may name an older spelling; the learner reads the strings.
      .filter(([, text]) => other.test(text.replace(/\/\*[\s\S]*?\*\//g, '')))
      .map(([file]) => file);
    expect(hits).toEqual([]);
  });
});
