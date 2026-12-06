import type { GetStaticPaths, GetStaticProps } from "next";
import { FaqList } from "@/components/FaqList";
import { Lines } from "@/components/Motion";
import { container, CtaBand, ItemList, layoutFor, PageHero, PageLayout, PlatformShowcase } from "@/components/PageParts";
import { MigrateGrid } from "@/components/Migrate";
import { Seo } from "@/components/Seo";
import { GROUP_SLUGS, type Group, pagePath } from "@/content/site";
import { type I18n, siteAlternates, siteLangLinks, useLp, useUi } from "@/lib/i18n";
import { loadGroup, loadI18n } from "@/lib/i18n-server";

type Props = { i18n: I18n; group: Group };

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: GROUP_SLUGS.map((group) => ({ params: { group } })),
  fallback: false,
});

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const g = loadGroup("tr", String(params?.group));
  if (!g) return { notFound: true };
  return { props: { i18n: loadI18n("tr"), group: g } };
};

/* a group page: what the group is about, then a card for each of its pages */
export default function GroupPage({ group: g }: Props) {
  const ui = useUi();
  const lp = useLp();
  const p = pagePath(g.slug);
  const crumbs = [
    { name: ui.common.home, path: lp("/") },
    { name: g.title, path: lp(p) },
  ];
  // the first question of each page in the group, as this page's own FAQ
  const faq = g.items.map((it) => it.faq[0]).filter(Boolean);
  const L = layoutFor(g.slug);

  return (
    <PageLayout nav={L.nav} links={siteLangLinks(p)}>
      <Seo
        title={g.metaTitle}
        description={g.metaDescription}
        path={lp(p)}
        alternates={siteAlternates(p)}
        crumbs={crumbs}
        faq={faq}
      />
      <PageHero crumbs={crumbs} h1={g.h1} lead={g.lead} art={g.art} variant={L.hero} />
      {g.slug === "platforms" ? (
        <PlatformShowcase items={g.items} />
      ) : g.slug === "migrate" && g.labels ? (
        <MigrateGrid items={g.items} labels={g.labels} />
      ) : (
        <ItemList group={g.slug} items={g.items} variant={L.list} />
      )}
      <section className="relative py-20 lg:py-28">
        <div className={container}>
          <FaqList
            items={faq}
            title={
              <Lines
                className="max-w-[14ch] text-[clamp(2.5rem,4.2vw+0.5rem,4.75rem)] font-medium leading-none tracking-[-0.035em]"
                lines={ui.common.faqLines}
              />
            }
          />
        </div>
      </section>
      <CtaBand />
    </PageLayout>
  );
}
