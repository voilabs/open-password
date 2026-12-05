// Blog posts are MDX files in content/blog/<locale>/<slug>.mdx.
// A post and its translation share the same slug, so switching language keeps the reader on the same article.
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { MDXRemoteSerializeResult } from "next-mdx-remote";
import { serialize } from "next-mdx-remote/serialize";
import remarkGfm from "remark-gfm";

import { type Locale, LOCALES, type PostMeta } from "@/lib/blog-paths";

export { blogPath, type Locale, LOCALES, type PostMeta } from "@/lib/blog-paths";

export type Post = PostMeta & { source: MDXRemoteSerializeResult };

const ROOT = path.join(process.cwd(), "content", "blog");

const dir = (locale: Locale) => path.join(ROOT, locale);
const slugsIn = (locale: Locale) =>
  fs.existsSync(dir(locale))
    ? fs
        .readdirSync(dir(locale))
        .filter((f) => f.endsWith(".mdx"))
        .map((f) => f.replace(/\.mdx$/, ""))
    : [];

function readMeta(locale: Locale, slug: string): { meta: PostMeta; body: string } {
  const raw = fs.readFileSync(path.join(dir(locale), `${slug}.mdx`), "utf8");
  const { data, content } = matter(raw);
  const words = content.split(/\s+/).filter(Boolean).length;
  return {
    meta: {
      slug,
      locale,
      title: String(data.title),
      description: String(data.description),
      // gray-matter turns a bare date into a Date; keep a plain string so it survives getStaticProps
      date: data.date instanceof Date ? data.date.toISOString().slice(0, 10) : String(data.date),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      minutes: Math.max(1, Math.round(words / 200)),
      translations: LOCALES.filter((l) => fs.existsSync(path.join(dir(l), `${slug}.mdx`))),
    },
    body: content,
  };
}

/* every post in a locale, newest first */
export function getPosts(locale: Locale): PostMeta[] {
  return slugsIn(locale)
    .map((s) => readMeta(locale, s).meta)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function getSlugs(locale: Locale) {
  return slugsIn(locale);
}

export async function getPost(locale: Locale, slug: string): Promise<Post> {
  const { meta, body } = readMeta(locale, slug);
  const source = await serialize(body, { mdxOptions: { remarkPlugins: [remarkGfm] } });
  return { ...meta, source };
}

