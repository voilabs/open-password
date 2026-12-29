import enMessages from '../../public/_locales/en/messages.json';

export type MessageKey = keyof typeof enMessages;

const RTL_LANGS = new Set(['ar', 'fa', 'he', 'iw', 'ur']);

// ---------------------------------------------------------------------------
// Kullanıcının seçtiği dil (Ayarlar → Dil). chrome.i18n çalışma anında dil
// değiştiremediği için seçilen dilin messages.json dosyası yüklenip öncelikli kullanılır.
// ---------------------------------------------------------------------------

export const LANG_KEY = 'cfg:lang';

type LocaleMessages = Record<string, { message: string; placeholders?: Record<string, { content: string }> }>;
let override: LocaleMessages | null = null;
let overrideLang: string | null = null;

/** Seçili dil kodu ('' = tarayıcı dili). */
export function chosenLanguage(): string {
  return overrideLang ?? '';
}

/** Kayıtlı dil tercihini yükler; arayüzü çizmeden önce bir kez çağrılır. */
export async function initI18n(): Promise<void> {
  try {
    const r = await chrome.storage.local.get(LANG_KEY);
    const lang = (r?.[LANG_KEY] as string | undefined) ?? '';
    if (!lang || !/^[a-z]{2,3}(_[A-Za-z0-9]{2,3})?$/.test(lang)) {
      override = null;
      overrideLang = null;
      return;
    }
    const res = await fetch(chrome.runtime.getURL(`_locales/${lang}/messages.json`));
    override = (await res.json()) as LocaleMessages;
    overrideLang = lang;
  } catch {
    override = null;
    overrideLang = null;
  }
}

export async function setLanguage(lang: string): Promise<void> {
  if (lang) await chrome.storage.local.set({ [LANG_KEY]: lang });
  else await chrome.storage.local.remove(LANG_KEY);
}

function format(entry: LocaleMessages[string], args: string[]): string {
  let msg = entry.message.replace(/\$([A-Za-z0-9_@]+)\$/g, (m, name: string) => entry.placeholders?.[name.toLowerCase()]?.content ?? m);
  msg = msg.replace(/\$(\d+)/g, (_, idx: string) => args[Number(idx) - 1] ?? '');
  return msg.replace(/\$\$/g, '$');
}

export function getUILanguage(): string {
  if (overrideLang) return overrideLang.replace('_', '-');
  try {
    const lang = chrome?.i18n?.getUILanguage?.();
    if (lang) return lang;
  } catch {
    /* test or non-extension environment */
  }
  return (typeof navigator !== 'undefined' && navigator.language) || 'en';
}

export function isRtlLocale(lang = getUILanguage()): boolean {
  const base = lang.toLowerCase().split(/[-_]/)[0] ?? '';
  return RTL_LANGS.has(base);
}

export function applyDocumentLocale(): void {
  if (typeof document === 'undefined') return;
  const lang = getUILanguage();
  document.documentElement.lang = lang;
  document.documentElement.dir = isRtlLocale(lang) ? 'rtl' : 'ltr';
}

export function t(key: MessageKey, ...subs: Array<string | number>): string {
  const args = subs.map(String);
  const o = override?.[key];
  if (o) return format(o, args);
  try {
    const msg = chrome?.i18n?.getMessage?.(key, args);
    if (msg) return msg;
  } catch {
    /* fallback to enMessages */
  }
  const template = enMessages[key]?.message ?? String(key);
  return template.replace(/\$(\d+)/g, (_, idx: string) => args[Number(idx) - 1] ?? '');
}

const STRENGTH_KEYS: readonly MessageKey[] = [
  'strengthVeryWeak',
  'strengthWeak',
  'strengthMedium',
  'strengthStrong',
  'strengthVeryStrong',
];

export function strengthLabel(score: 0 | 1 | 2 | 3 | 4): string {
  return t(STRENGTH_KEYS[score]!);
}

/** "3 hours ago"; a plain date after a month. */
export function relTime(at: string | number): string {
  const diff = (new Date(at).getTime() - Date.now()) / 1000;
  const lang = getUILanguage();
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return t('relJustNow');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return new Date(at).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' });
}
