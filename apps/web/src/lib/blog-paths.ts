// The client-safe half of the blog: types and URLs, no file system.
import { SITE_LOCALES } from "@/content/locales";

export const LOCALES = SITE_LOCALES.map((l) => l.code);
export type Locale = string;

export type PostMeta = {
  slug: string;
  locale: Locale;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD
  tags: string[];
  minutes: number;
  translations: Locale[]; // every locale this post exists in, this one included
};

export const blogPath = (locale: Locale, slug?: string) => `${locale === "tr" ? "" : `/${locale}`}/blog${slug ? `/${slug}` : ""}`;
