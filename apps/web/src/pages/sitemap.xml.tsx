import type { GetServerSideProps } from "next";
import { SITE_LOCALES } from "@/content/locales";
import { pagePath, SITE } from "@/content/site";
import { blogPath, getSlugs } from "@/lib/blog";
import { lp } from "@/lib/i18n";
import { loadGroups } from "@/lib/i18n-server";

/* /sitemap.xml: every page of the site in every language */
function sitemap() {
  const trGroups = loadGroups("tr");
  const paths = SITE_LOCALES.flatMap((l) => [
    lp(l.code, "/"),
    lp(l.code, "/faq"),
    lp(l.code, "/download"),
    lp(l.code, "/updates"),
    ...trGroups.flatMap((g) => [lp(l.code, pagePath(g.slug)), ...g.items.map((it) => lp(l.code, pagePath(g.slug, it.slug)))]),
    blogPath(l.code),
    ...getSlugs(l.code).map((s) => blogPath(l.code, s)),
  ]);
  const urls = paths
    .map((p) => {
      const priority = p === "/" ? "1.0" : p.split("/").length === 2 ? "0.8" : "0.6";
      return `  <url><loc>${SITE.url}${p === "/" ? "" : p}</loc><changefreq>monthly</changefreq><priority>${priority}</priority></url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`.replace(
    "http://www.w3.org/2000/svg",
    "http://www.sitemaps.org/schemas/sitemap/0.9",
  );
}

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.write(sitemap());
  res.end();
  return { props: {} };
};

export default function Sitemap() {
  return null;
}
