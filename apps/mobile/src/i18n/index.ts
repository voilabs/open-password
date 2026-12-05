/**
 * i18next + react-i18next kurulumu. Dil tercihi AppSettings.lang'da tutulur ('auto' = cihaz dili);
 * <I18nSync/> bu tercihi i18next'e aktarır, ekranlar useT() ile çeviri alır.
 */
import { useEffect } from 'react';
import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { getLocales } from 'expo-localization';
import { FALLBACK_LANG, LANGUAGES, isLang, type Lang, type TKey } from './languages';

export { LANGUAGES, type Lang, type TKey } from './languages';

/** 'auto' → cihazın tercih ettiği ilk desteklenen dil, yoksa İngilizce. */
export function resolveLang(pref: Lang | 'auto'): Lang {
  if (pref !== 'auto') return pref;
  for (const l of getLocales()) {
    const tag = l.languageTag?.replace('_', '-');
    if (isLang(tag)) return tag; // pt-BR, zh-TW…
    const base = l.languageCode === 'zh' ? (l.languageTag?.includes('Hant') || /TW|HK|MO/.test(l.languageTag ?? '') ? 'zh-TW' : 'zh-CN')
      : l.languageCode === 'pt' ? 'pt-PT' : l.languageCode === 'nb' || l.languageCode === 'nn' ? 'no' : l.languageCode;
    if (isLang(base)) return base;
  }
  return FALLBACK_LANG;
}

i18n.use(initReactI18next).init({
  resources: Object.fromEntries(Object.entries(LANGUAGES).map(([k, v]) => [k, { translation: v.messages }])),
  lng: resolveLang('auto'),
  fallbackLng: FALLBACK_LANG,
  interpolation: { escapeValue: false }, // React zaten kaçışlar
  returnNull: false,
});

/** Ayardaki dil tercihini i18next'e uygular; kök layout'ta bir kez render edilir. */
export function I18nSync({ pref }: { pref: Lang | 'auto' }) {
  useEffect(() => {
    const lng = resolveLang(pref);
    if (i18n.language !== lng) i18n.changeLanguage(lng);
  }, [pref]);
  return null;
}

export type TFn = (k: TKey, ...args: (string | number)[]) => string;

/** Tip güvenli çeviri: t('vault'), t('vaultsCount', 3) → {{p1}} yer tutucusu. */
export function useT(): TFn {
  const { t } = useTranslation();
  const tr = t as unknown as (k: string, o?: object) => string;
  return (k, ...args) => tr(k, Object.fromEntries(args.map((a, i) => [`p${i + 1}`, a])));
}

export default i18n;
