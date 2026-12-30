import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  createTexts,
  decimal,
  ENGLISH,
  fill,
  type Language,
  localized,
  placeholders,
} from './i18n';

const catalogs = { vi: { hello: 'Xin chào', count: '{name}: {n} lần chạy' } };

describe('texts', () => {
  it('gives the chosen language’s text for a key, else the English written with it', () => {
    let language: Language = 'vi';
    const texts = createTexts(catalogs, () => language);
    expect(texts.ui('hello', 'Hello')).toBe('Xin chào');
    expect(texts.ui('missing', 'Only in English')).toBe('Only in English');
    language = 'en'; // one instance follows a change of language
    expect(texts.ui('hello', 'Hello')).toBe('Hello');
  });

  it('fills placeholders in each language’s own order; an unknown one stays as written', () => {
    const vi = createTexts(catalogs, () => 'vi');
    expect(ENGLISH.ui('count', '{n} runs of {name}', { n: 3, name: 'free fall' })).toBe(
      '3 runs of free fall',
    );
    expect(vi.ui('count', '{n} runs of {name}', { n: 3, name: 'rơi tự do' })).toBe(
      'rơi tự do: 3 lần chạy',
    );
    expect(fill('{n} runs of {name}', { n: 3 })).toBe('3 runs of {name}');
  });

  it('writes a decimal number with the language’s mark: a placeholder’s value, or a formatted one', () => {
    const vi = createTexts({ vi: { at: 'dừng ở t = {t} s', 'number.decimal': ',' } }, () => 'vi');
    expect(vi.ui('at', 'stopped at t = {t} s', { t: '0.50' })).toBe('dừng ở t = 0,50 s');
    expect(vi.ui('at', 'stopped at t = {t} s', { t: -1.5 })).toBe('dừng ở t = -1,5 s');
    expect(ENGLISH.ui('at', 'stopped at t = {t} s', { t: '0.50' })).toBe('stopped at t = 0.50 s');
    // Only a number: an address, a version or a text of the content stays as it is.
    for (const kept of ['192.168.1.5', '0.13.2', 'v1.5', '3']) {
      expect(vi.ui('at', '{t}', { t: kept })).toBe(`dừng ở t = ${kept} s`);
    }
    // Two players may be called "3.14" and "3,14".
    expect(vi.ui('who', '{name} · {t}', { name: '3.14', t: '3.14' })).toBe('3.14 · 3,14');
    expect(decimal('−2.50 m', vi)).toBe('−2,50 m');
    expect(decimal('−2.50 m', ENGLISH)).toBe('−2.50 m');
  });

  it('reads content’s own translation of a field, else its English', () => {
    const moon = { label: 'Moon', value: 1.62, vi: { label: 'Mặt Trăng' } };
    const earth = { label: 'Earth', value: 9.81 };
    const vi = createTexts({}, () => 'vi');
    expect(vi.of(moon, 'label')).toBe('Mặt Trăng');
    expect(vi.of(earth, 'label')).toBe('Earth');
    expect(ENGLISH.of(moon, 'label')).toBe('Moon');
  });

  it('lists placeholders sorted, so two languages of one text can be compared', () => {
    expect(placeholders('{n} runs of {name}')).toEqual(['n', 'name']);
    expect(placeholders('{name}: {n} lần chạy')).toEqual(['n', 'name']);
    expect(placeholders('No placeholder')).toEqual([]);
  });

  it('validates content translations: optional, non-empty, only of the fields named', () => {
    const Preset = z.object({ label: z.string(), value: z.number(), ...localized('label') });
    expect(Preset.safeParse({ label: 'Moon', value: 1.62 }).success).toBe(true);
    expect(Preset.parse({ label: 'Moon', value: 1.62, vi: { label: 'Mặt Trăng' } }).vi).toEqual({
      label: 'Mặt Trăng',
    });
    expect(Preset.safeParse({ label: 'Moon', value: 1.62, vi: { label: '' } }).success).toBe(false);
    expect(Preset.safeParse({ label: 'Moon', value: 1.62, vi: { lable: 'x' } }).success).toBe(
      false,
    );
  });
});
