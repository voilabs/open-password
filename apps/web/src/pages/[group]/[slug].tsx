import type { GetStaticPaths, GetStaticProps } from "next";
import { FaqList } from "@/components/FaqList";
import { Lines } from "@/components/Motion";
import { container, CtaBand, ItemList, layoutFor, PageBody, PageHero, PageLayout } from "@/components/PageParts";
import { PasswordGenerator } from "@/components/PasswordGenerator";
import { hasShot, PlatformShot } from "@/components/ProductShots";
import { MigrateGrid, MigrateHero, MovesTable } from "@/components/Migrate";
import { Seo } from "@/components/Seo";
import { TOOLS } from "@/components/tools";
import { type Group, type Item, pagePath } from "@/content/site";
import { fmt, type I18n, siteAlternates, siteLangLinks, useLp, useUi } from "@/lib/i18n";
import { loadGroup, loadGroups, loadI18n } from "@/lib/i18n-server";

type Props = { i18n: I18n; group: Group; item: Item };

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: loadGroups("tr").flatMap((g) => g.items.map((it) => ({ params: { group: g.slug, slug: it.slug } }))),
  fallback: false,
});

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const groupSlug = String(params?.group);
  const slug = String(params?.slug);
  const g = loadGroup("tr", groupSlug);
  const it = g?.items.find((x) => x.slug === slug);
  if (!g || !it) return { notFound: true };
  return { props: { i18n: loadI18n("tr", { tools: groupSlug === "tools" }), group: g, item: it } };
};

/* one topic page: hero, three numbered sections, its questions, then the rest of the group */
export default function ItemPage({ group: g, item: it }: Props) {
  const ui = useUi();
  const lp = useLp();
  const p = pagePath(g.slug, it.slug);
  const crumbs = [
    { name: ui.common.home, path: lp("/") },
    { name: g.title, path: lp(pagePath(g.slug)) },
    { name: it.title, path: lp(p) },
  ];
  const others = g.items.filter((x) => x.slug !== it.slug);
  const L = layoutFor(g.slug);
  const migrate = g.slug === "migrate" && g.labels;

  return (
    <PageLayout nav={L.nav} links={siteLangLinks(p)}>
      <Seo
        title={it.metaTitle}
        description={it.metaDescription}
        path={lp(p)}
        alternates={siteAlternates(p)}
        crumbs={crumbs}
        faq={it.faq}
      />
      {migrate ? (
        <>
          <MigrateHero slug={it.slug} crumbs={crumbs} h1={it.h1} lead={it.lead} labels={migrate} />
          <MovesTable slug={it.slug} labels={migrate} />
        </>
      ) : (
        <PageHero crumbs={crumbs} h1={it.h1} lead={it.lead} art={g.art} variant={L.hero} download={g.slug === "platforms" ? it.slug : undefined} />
      )}
      {/* platform pages show the product itself, overlapping the bottom of the purple hero */}
      {g.slug === "platforms" && hasShot(it.slug) && (
        <section className="relative bg-[linear-gradient(to_bottom,var(--color-accent)_0_30%,transparent_30%)] pb-8">
          <div className={container}>
            <PlatformShot slug={it.slug} />
          </div>
        </section>
      )}
      {/* the generator page carries the tool itself, right under the hero */}
      {it.slug === "password-generator" && (
        <section className="relative pb-8">
          <div className={container}>
            <PasswordGenerator />
          </div>
        </section>
      )}
      {TOOLS[it.slug] && g.slug === "tools" && (
        <section className="relative pb-8">
          <div className={container}>{(() => { const Tool = TOOLS[it.slug]; return <Tool />; })()}</div>
        </section>
      )}
      <div id="steps" className="scroll-mt-24">
        <PageBody sections={it.sections} variant={L.body} />
      </div>
      <section className="relative py-20 lg:py-28">
        <div className={container}>
          <FaqList
            items={it.faq}
            title={
              <Lines
                className="max-w-[14ch] text-[clamp(2.5rem,4.2vw+0.5rem,4.75rem)] font-medium leading-none tracking-[-0.035em]"
                lines={ui.common.faqLines}
              />
            }
          />
        </div>
      </section>
      {migrate ? (
        <MigrateGrid items={others} title={fmt(ui.common.otherTopics, { group: g.title })} labels={migrate} />
      ) : (
        <ItemList group={g.slug} items={others} title={fmt(ui.common.otherTopics, { group: g.title })} variant={L.list} />
      )}
      <CtaBand />
    </PageLayout>
  );
}
