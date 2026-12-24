import { useCallback } from 'react';
import { useSettingsStore } from '@/app/settings/settingsStore';
import en from './locales/en';
import vi from './locales/vi';
import type { Locale, MessageKey, MessageParams, Messages } from './types';

export type { Locale, MessageKey, MessageParams } from './types';
export { LOCALES } from './types';

const dictionaries: Record<Locale, Messages> = { vi, en };

/**
 * Looks up a dotted key and substitutes `{name}` placeholders.
 * Falls back to Vietnamese, then to the key itself, so a missing string is visible but never crashes.
 */
export function translate(locale: Locale, key: MessageKey, params?: MessageParams): string {
  const raw = lookup(dictionaries[locale], key) ?? lookup(dictionaries.vi, key) ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : formatParam(locale, value);
  });
}

function lookup(dict: unknown, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function formatParam(locale: Locale, value: string | number): string {
  // Vietnamese uses a decimal comma (1,5) — numbers must follow the UI locale.
  return typeof value === 'number' ? formatNumber(locale, value) : value;
}

const MINUS = '\u2212';

/** Making one costs far more than using it, and the panels write their numbers ten times a second. */
const numberFormats = new Map<string, Intl.NumberFormat>();

export function formatNumber(
  locale: Locale,
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  const key = locale + JSON.stringify(options);
  let format = numberFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale === 'vi' ? 'vi-VN' : 'en-US', options);
    numberFormats.set(key, format);
  }
  const text = format.format(value);
  // A rounded −0,0001 is 0, never "−0" (`signDisplay: 'negative'` needs a newer WebView). The minus
  // sign is the true one, as in the formulas (`Intl` writes a hyphen).
  return value <= 0 && !/[1-9]/.test(text) ? format.format(0) : text.replace('-', MINUS);
}

export type TFunction = (key: MessageKey, params?: MessageParams) => string;

/** A `t()` bound to one locale, outside React (e.g. to store a text in both languages). */
export function tFor(locale: Locale): TFunction {
  return (key, params) => translate(locale, key, params);
}

/** A message in both languages, for records that are shown later in the language on screen. */
export function translateBoth(key: MessageKey, params?: MessageParams): Record<Locale, string> {
  return { vi: translate('vi', key, params), en: translate('en', key, params) };
}

/** React hook returning a `t()` bound to the current UI locale. */
export function useT(): TFunction {
  const locale = useSettingsStore((s) => s.locale);
  return useCallback((key, params) => translate(locale, key, params), [locale]);
}

/** For tests and tooling: every locale's raw dictionary. */
export function getDictionary(locale: Locale): Messages {
  return dictionaries[locale];
}
