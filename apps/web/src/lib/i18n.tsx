// The client-safe half of the translations: types, the page context and URL helpers. No file system.
// Every page loads its language's dictionary in getStaticProps (see i18n-server.ts) and hands it to
// _app as pageProps.i18n; components read it from here instead of carrying their own copy.
import { createContext, type ReactNode, useContext } from "react";
import type TrTools from "../../content/site/tr/tools.json";
import type TrUi from "../../content/site/tr/ui.json";
import type TrDownload from "../../content/site/tr/download.json";
import type { Art } from "@/content/site";
import { hreflang, SITE_LOCALES } from "@/content/locales";

export type Ui = typeof TrUi;
export type ToolStrings = typeof TrTools;
export type DownloadStrings = typeof TrDownload;

/* the slice of every group the menus and the footer need on every page */
export type NavItem = { slug: string; title: string; short: string };
export type NavGroup = { slug: string; title: string; menuIntro: string; art: Art; items: NavItem[] };

export type I18n = { locale: string; ui: Ui; nav: NavGroup[]; tools?: ToolStrings; download?: DownloadStrings };

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ value, children }: { value?: I18n; children: ReactNode }) {
  return <Ctx.Provider value={value ?? null}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("This page did not load its translations (pageProps.i18n is missing).");
  return v;
}
export const useUi = () => useI18n().ui;
export function useDownloadStrings(): DownloadStrings {
  const d = useI18n().download;
  if (!d) throw new Error("Download strings were not loaded for this page.");
  return d;
}
export function useTools(): ToolStrings {
  const t = useI18n().tools;
  if (!t) throw new Error("Tool strings were not loaded for this page.");
  return t;
}

/* Turkish lives at the root, every other language under /<code> */
export const lp = (locale: string, path: string) => (locale === "tr" ? path : path === "/" ? `/${locale}` : `/${locale}${path}`);
export const useLp = () => {
  const { locale } = useI18n();
  return (path: string) => lp(locale, path);
};

/* "{n} karakter" + {n: 12} → "12 karakter" */
export const fmt = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

export const siteAlternates = (path: string) => [
  ...SITE_LOCALES.map((l) => ({ lang: hreflang(l.code), path: lp(l.code, path) })),
  { lang: "x-default", path },
];

export const siteLangLinks = (path: string): Record<string, string> =>
  Object.fromEntries(SITE_LOCALES.map((l) => [l.code, lp(l.code, path)]));
