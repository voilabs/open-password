import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isRtlLocale, t } from '../src/shared/i18n';

const CHROMIUM_LOCALES = [
  'am', 'ar', 'bg', 'bn', 'ca', 'cs', 'da', 'de', 'el', 'en',
  'en_AU', 'en_GB', 'en_US', 'es', 'es_419', 'et', 'fa', 'fi', 'fil', 'fr',
  'gu', 'he', 'hi', 'hr', 'hu', 'id', 'it', 'ja', 'kn', 'ko',
  'lt', 'lv', 'ml', 'mr', 'ms', 'nl', 'no', 'pl', 'pt_BR', 'pt_PT',
  'ro', 'ru', 'sk', 'sl', 'sr', 'sv', 'sw', 'ta', 'te', 'th',
  'tr', 'uk', 'vi', 'zh_CN', 'zh_TW',
] as const;

describe('extension i18n', () => {
  const localesDir = path.resolve(__dirname, '../public/_locales');
  const en = JSON.parse(fs.readFileSync(path.join(localesDir, 'en/messages.json'), 'utf8')) as Record<string, { message: string }>;
  const enKeys = Object.keys(en);

  it('includes all 55 Chromium-supported locales with complete keys and placeholders', () => {
    expect(CHROMIUM_LOCALES).toHaveLength(55);
    for (const locale of CHROMIUM_LOCALES) {
      const file = path.join(localesDir, locale, 'messages.json');
      expect(fs.existsSync(file), `missing ${locale}/messages.json`).toBe(true);
      const data = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, { message: string }>;
      for (const key of enKeys) {
        expect(typeof data[key]?.message, `${locale} missing key ${key}`).toBe('string');
        expect(data[key]!.message.length, `${locale} empty key ${key}`).toBeGreaterThan(0);
        if (en[key]!.message.includes('$1')) {
          expect(data[key]!.message, `${locale} missing $1 in ${key}`).toContain('$1');
        }
      }
    }
  });

  it('interpolates substitutions in fallback t()', () => {
    expect(t('extName')).toBe('Open Password');
    expect(t('healthAnalyzedCount', 42)).toBe('42 entries with passwords analyzed');
  });

  it('detects RTL locales', () => {
    expect(isRtlLocale('ar')).toBe(true);
    expect(isRtlLocale('fa-IR')).toBe(true);
    expect(isRtlLocale('he')).toBe(true);
    expect(isRtlLocale('tr')).toBe(false);
    expect(isRtlLocale('en-US')).toBe(false);
  });
});
