import type { GetStaticProps } from "next";
import { useLatest } from "@/components/DownloadLinks";
import { Arrow, Lines, Reveal, Rule } from "@/components/Motion";
import { container, PageLayout } from "@/components/PageParts";
import { Seo } from "@/components/Seo";
import { REPOSITORY_URL } from "@/content/downloads";
import { RELEASES } from "@/content/releases";
import { type I18n, siteAlternates, siteLangLinks, useI18n, useLp } from "@/lib/i18n";
import { loadI18n } from "@/lib/i18n-server";

export const getStaticProps: GetStaticProps<{ i18n: I18n }> = async () => ({ props: { i18n: loadI18n("tr") } });

export default function UpdatesPage() {
  const { locale, ui } = useI18n();
  const lp = useLp();
  const latest = useLatest();
  const tr = locale === "tr";
  const title = tr ? "Güncelleme notları" : "Release notes";
  const lead = tr ? "Open Password'da neler değişti? Her sürümün kısa özeti burada." : "See what changed in Open Password, release by release.";
  const path = lp("/updates");
  const crumbs = [{ name: ui.common.home, path: lp("/") }, { name: title, path }];

  return (
    <PageLayout links={siteLangLinks("/updates")}>
      <Seo title={`${title} · Open Password`} description={lead} path={path} alternates={siteAlternates("/updates")} crumbs={crumbs} />
      <section className="bg-paper pt-36 pb-20 text-ink lg:pt-44 lg:pb-28">
        <div className={container}>
          <p className="font-mono text-sm text-accent">{tr ? "ÜRÜN / SÜRÜMLER" : "PRODUCT / RELEASES"}</p>
          <Lines as="h1" onLoad className="mt-7 max-w-[12ch] text-[clamp(3.5rem,9vw,9rem)] font-medium leading-[0.9] tracking-[-0.055em]" lines={[title]} />
          <p className="mt-10 max-w-[42ch] text-[clamp(1.125rem,0.35vw+1rem,1.375rem)] leading-[1.45] text-muted">{lead}</p>
        </div>
      </section>
      <section className="pb-24">
        <div className={container}>
          {RELEASES.map((release) => {
            const copy = tr ? release.tr : release.en;
            // everything up to the latest GitHub release is out; a newer entry is still on its way
            const published = release.version.localeCompare(latest.version, "en", { numeric: true }) <= 0;
            return (
              <article id={`v${release.version}`} key={release.version} className="relative grid scroll-mt-28 gap-8 py-12 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] lg:gap-20 lg:py-16">
                <Rule />
                <div className="flex items-start gap-4">
                  <span className="font-mono text-[1.25rem] text-accent">v{release.version}</span>
                  <span className="border border-ink/20 px-2 py-1 font-mono text-xs text-muted">{published ? (tr ? "Yayımlandı" : "Released") : (tr ? "Hazırlanıyor" : "In progress")}</span>
                </div>
                <Reveal>
                  <h2 className="font-display text-[clamp(2rem,4vw,4rem)] font-medium leading-none tracking-[-0.035em]">{copy.title}</h2>
                  <p className="mt-5 max-w-[55ch] text-lg text-muted">{copy.summary}</p>
                  <ul className="mt-8 grid list-none gap-0 p-0">
                    {copy.changes.map((change) => <li key={change} className="grid grid-cols-[2rem_1fr] gap-3 border-t border-ink/15 py-4"><span aria-hidden="true" className="font-mono text-accent">+</span><span>{change}</span></li>)}
                  </ul>
                  {published && <a href={`${REPOSITORY_URL}/releases/tag/v${release.version}`} className="mt-7 inline-flex items-center gap-3 font-medium no-underline hover:text-accent">{tr ? "GitHub sürümünü aç" : "View GitHub release"}<Arrow /></a>}
                </Reveal>
              </article>
            );
          })}
        </div>
      </section>
    </PageLayout>
  );
}
