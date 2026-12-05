import type { GetStaticProps } from "next";
import { FaqList } from "@/components/FaqList";
import { Lines } from "@/components/Motion";
import { container, CtaBand, PageHero, PageLayout } from "@/components/PageParts";
import { Seo } from "@/components/Seo";
import type { Group } from "@/content/site";
import { type I18n, siteAlternates, siteLangLinks, useLp, useUi } from "@/lib/i18n";
import { loadGroups, loadI18n } from "@/lib/i18n-server";

type Props = { i18n: I18n; groups: Group[] };

export const getStaticProps: GetStaticProps<Props> = async () => ({
  props: { i18n: loadI18n("tr"), groups: loadGroups("tr") },
});

export default function FaqPage({ groups }: Props) {
  const ui = useUi();
  const lp = useLp();
  const blocks = groups.map((g) => ({ title: g.title, faq: g.items.flatMap((it) => it.faq) }));
  const all = blocks.flatMap((b) => b.faq);
  const crumbs = [
    { name: ui.common.home, path: lp("/") },
    { name: ui.common.faq, path: lp("/faq") },
  ];

  return (
    <PageLayout links={siteLangLinks("/faq")}>
      <Seo
        title={ui.faqPage.metaTitle}
        description={ui.faqPage.metaDescription}
        path={lp("/faq")}
        alternates={siteAlternates("/faq")}
        crumbs={crumbs}
        faq={all}
      />
      <PageHero
        crumbs={crumbs}
        h1={ui.faqPage.h1}
        lead={ui.faqPage.lead}
        art="eye"
        variant="split"
      />
      {blocks.map((b) => (
        <section key={b.title} className="relative py-16 lg:py-20">
          <div className={container}>
            <FaqList
              items={b.faq}
              title={
                <Lines className="max-w-[14ch] text-[clamp(2.25rem,3.6vw+0.5rem,4rem)] font-medium leading-none tracking-[-0.035em]" lines={[b.title]} />
              }
            />
          </div>
        </section>
      ))}
      <CtaBand />
    </PageLayout>
  );
}
