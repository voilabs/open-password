/**
 * Desteklenen diller. Dosyalar: src/i18n/locales/<kod>.json
 *
 * Eklentinin 50+ dilini aktarmak / güncellemek: `npm run i18n:import`
 * (eklentideki çevirileri alır ve languages.generated.ts'yi yeniden üretir).
 * Elle yeni dil: locales/<kod>.json oluştur, sonra `npm run i18n:import` ile kayda ekle.
 * Eksik anahtarlar otomatik olarak İngilizceye düşer.
 */
import en from './locales/en.json';
import { GENERATED_LANGUAGES } from './languages.generated';

export const LANGUAGES = GENERATED_LANGUAGES;

export type Lang = keyof typeof LANGUAGES;
export const FALLBACK_LANG: Lang = 'en';
/** Anahtarların kaynağı İngilizce dosyadır. */
export type Messages = typeof en;
export type TKey = keyof Messages;

export const isLang = (x: string | undefined | null): x is Lang => !!x && x in LANGUAGES;
