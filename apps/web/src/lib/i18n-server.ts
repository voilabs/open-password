// Server-only translation loader: reads content/site/<locale>/*.json in getStaticProps.
import fs from "node:fs";
import path from "node:path";
import { SITE_LOCALES } from "@/content/locales";
import { GROUP_ART, GROUP_SLUGS, type Group } from "@/content/site";
import type { DownloadStrings, I18n, NavGroup, ToolStrings, Ui } from "@/lib/i18n";

const SITE_ROOT = path.join(process.cwd(), "content", "site");

const parse = <T,>(locale: string, rel: string): T | undefined => {
  const file = path.join(SITE_ROOT, locale, rel);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as T) : undefined;
};

/* a translation counts only while it has the same shape as the Turkish source: same top-level keys,
   and for groups the same page slugs. A stale one (written before the source changed) would link to
   pages that no longer exist, so it gives way to English, then Turkish, until it is re-translated. */
function readJson<T>(locale: string, rel: string, sig: (v: T) => string = (v) => Object.keys(v as object).sort().join()): T {
  const source = parse<T>("tr", rel) as T;
  const want = sig(source);
  for (const l of [locale, "en"]) {
    const v = parse<T>(l, rel);
    if (v && sig(v) === want) return v;
  }
  return source;
}


export const loadUi = (locale: string): Ui => readJson<Ui>(locale, "ui.json");

/* deep overlay: every key of `base` stays, `over` replaces what it has */
function overlay<T>(base: T, over: unknown): T {
  if (Array.isArray(base) || typeof base !== "object" || base === null) return (over ?? base) as T;
  if (typeof over !== "object" || over === null) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const k of Object.keys(out)) out[k] = overlay(out[k], (over as Record<string, unknown>)[k]);
  return out as T;
}

/* tool strings grow one key at a time as the tools improve; a translation that predates a key
   keeps its own text and shows English (then Turkish) only for the keys it does not have yet */
export function loadTools(locale: string): ToolStrings {
  const want = (v: object) => Object.keys(v).sort().join();
  const tr = parse<ToolStrings>("tr", "tools.json") as ToolStrings;
  let out = tr;
  for (const l of ["en", locale]) {
    const v = parse<ToolStrings>(l, "tools.json");
    if (v && want(v) === want(tr)) out = overlay(out, v);
  }
  return out;
}

/* the download page's strings: Turkish first, then English and the locale over it, key by key,
   so a language that has not translated this page yet shows it in English */
export function loadDownload(locale: string): DownloadStrings {
  let out = parse<DownloadStrings>("tr", "download.json") as DownloadStrings;
  for (const l of ["en", locale]) {
    const v = parse<DownloadStrings>(l, "download.json");
    if (v) out = overlay(out, v);
  }
  return out;
}

/* a group's pages follow the Turkish list. English fills in what a language lacks, page by page and key by key,
   so adding a page to a group shows it in English there instead of dropping that language's whole group */
function mergeGroup(locale: string, rel: string): Omit<Group, "art"> {
  type Raw = Omit<Group, "art">;
  const tr = parse<Raw>("tr", rel) as Raw;
  if (locale === "tr") return tr;
  const en = parse<Raw>("en", rel);
  const base = en ? fillFrom(tr, en) : tr;
  const own = parse<Raw>(locale, rel);
  return own && locale !== "en" ? fillFrom(base, own) : base;
}

/* `over`'s text on `base`'s shape: base's pages in base's order, each overlaid by the page of the same slug */
function fillFrom(base: Omit<Group, "art">, over: Omit<Group, "art">): Omit<Group, "art"> {
  const { items: _, ...head } = over;
  return {
    ...overlay({ ...base, items: [] }, { ...head, items: [] }),
    items: base.items.map((b) => {
      const o = over.items.find((x) => x.slug === b.slug);
      return o ? overlay(b, o) : b;
    }),
  };
}

export function loadGroup(locale: string, slug: string): Group | undefined {
  if (!GROUP_SLUGS.includes(slug as (typeof GROUP_SLUGS)[number])) return undefined;
  const raw = mergeGroup(locale, path.join("groups", `${slug}.json`));
  return { ...raw, art: GROUP_ART[slug] };
}

export const loadGroups = (locale: string): Group[] =>
  GROUP_SLUGS.map((slug) => loadGroup(locale, slug)).filter((g): g is Group => Boolean(g));

export const loadNav = (locale: string): NavGroup[] =>
  loadGroups(locale).map((g) => ({
    slug: g.slug,
    title: g.title,
    menuIntro: g.menuIntro,
    art: g.art,
    items: g.items.map(({ slug, title, short }) => ({ slug, title, short })),
  }));

export function loadI18n(locale: string, opts?: { tools?: boolean; download?: boolean }): I18n {
  const out: I18n = {
    locale,
    ui: loadUi(locale),
    nav: loadNav(locale),
  };
  if (opts?.tools) {
    out.tools = loadTools(locale);
  }
  if (opts?.download) out.download = loadDownload(locale);
  return out;
}

export const OTHER_LOCALES = SITE_LOCALES.filter((l) => l.code !== "tr");
