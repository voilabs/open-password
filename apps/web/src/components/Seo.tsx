import Head from "next/head";
import { hreflang } from "@/content/locales";
import { type Faq, SITE } from "@/content/site";
import { useI18n } from "@/lib/i18n";

type Crumb = { name: string; path: string };

/* title, description, canonical, Open Graph, Twitter card and JSON-LD for one page */
export function Seo({
  title,
  description,
  path,
  crumbs,
  faq,
  locale: propLocale,
  alternates,
  article,
}: {
  title: string;
  description: string;
  path: string;
  crumbs?: Crumb[];
  faq?: Faq[];
  /* BCP 47 code of this page, e.g. "tr", "en", "pt-BR" */
  locale?: string;
  /* the same page in other languages, this one included; becomes hreflang links */
  alternates?: { lang: string; path: string }[];
  /* blog posts are articles: BlogPosting in JSON-LD and og:type article */
  article?: { published: string; tags: string[] };
}) {
  const { locale: ctxLocale, ui } = useI18n();
  const locale = propLocale ?? hreflang(ctxLocale);
  const url = `${SITE.url}${path === "/" ? "" : path}`;
  const image = `${SITE.url}/logo.png`;

  const graph: Record<string, unknown>[] = [
    {
      "@type": "SoftwareApplication",
      name: SITE.name,
      description: ui.site.description,
      applicationCategory: "SecurityApplication",
      operatingSystem: "Chrome, Edge, Brave, Android, iOS, Windows, macOS, Linux",
      offers: { "@type": "Offer", price: "0", priceCurrency: "TRY" },
      license: "https://opensource.org/licenses/MIT",
      url: SITE.url,
    },
  ];
  if (crumbs?.length) {
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: c.name,
        item: `${SITE.url}${c.path === "/" ? "" : c.path}`,
      })),
    });
  }
  if (article) {
    graph.push({
      "@type": "BlogPosting",
      headline: title,
      description,
      inLanguage: locale,
      datePublished: article.published,
      dateModified: article.published,
      keywords: article.tags.join(", "),
      mainEntityOfPage: url,
      image,
      author: { "@type": "Organization", name: SITE.name, url: SITE.url },
      publisher: { "@type": "Organization", name: SITE.name, logo: { "@type": "ImageObject", url: image } },
    });
  }
  if (faq?.length) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    });
  }

  return (
    <Head>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      {alternates?.map((a) => (
        <link key={a.lang} rel="alternate" hrefLang={a.lang} href={`${SITE.url}${a.path === "/" ? "" : a.path}`} />
      ))}
      <meta property="og:type" content={article ? "article" : "website"} />
      {article && <meta property="article:published_time" content={article.published} />}
      <meta property="og:site_name" content={SITE.name} />
      <meta property="og:locale" content={locale.replace("-", "_")} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={image} />
      <meta name="twitter:card" content="summary" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD built from our own static content
        dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }) }}
      />
    </Head>
  );
}
