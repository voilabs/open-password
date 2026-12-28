import { motion } from "motion/react";
import type { ReactNode } from "react";
import { EYE, Halftone } from "@/components/Halftone";
import { useLatest } from "@/components/DownloadLinks";
import { CountUp, EASE, Lines, Rule, Sq } from "@/components/Motion";
import { SiteNav } from "@/components/SiteNav";
import { REPOSITORY_URL } from "@/content/downloads";
import { RELEASES } from "@/content/releases";
import { SITE_LOCALES } from "@/content/locales";
import { useI18n, useLp, useUi } from "@/lib/i18n";

const container = "mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-16";

const enter = (delay: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, ease: EASE, delay },
});

/* a giant head across the page; the struck-through eye sits under it,
   between the words on the left and the facts on the right */
export function Hero() {
  const ui = useUi();
  const lp = useLp();
  const { locale } = useI18n();
  const latest = useLatest();
  // a release this build of the site has no notes for yet opens on GitHub
  const notes = RELEASES.some((r) => r.version === latest.version)
    ? `${lp("/updates")}#v${latest.version}`
    : `${REPOSITORY_URL}/releases/tag/v${latest.version}`;
  const h = ui.home;
  const facts: [ReactNode, string][] = [
    [<span key="a">AES-256</span>, h.facts[0]],
    [<span key="b"><CountUp to={64} /> MB</span>, h.facts[1]],
    [<CountUp key="c" to={SITE_LOCALES.length} />, h.facts[2]],
  ];

  return (
    <>
      <SiteNav tone="light" />
      <section className="relative min-h-[min(100svh,960px)] overflow-clip bg-paper text-ink">
        <div className={`${container} relative flex min-h-[inherit] flex-col pb-16`}>
          {/* room for the fixed navbar */}
          <div aria-hidden="true" className="h-24 w-full flex-none" />
          <motion.a
            href={notes}
            className="mt-8 inline-flex w-fit items-center gap-3 border border-ink/20 px-3 py-2 font-mono text-xs no-underline transition-colors hover:border-accent hover:text-accent"
            {...enter(0.05)}
          >
            <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
            <span>v{latest.version} {locale === "tr" ? "yayında" : "available"}</span>
            <span aria-hidden="true">↗</span>
          </motion.a>
          <Lines
            as="h1"
            onLoad
            delay={0.1}
            className="mt-8 text-[clamp(3.5rem,11.6vw,12.5rem)] font-medium leading-[0.86] tracking-[-0.055em]"
            lines={[h.heroLines[0], <span key="b" className="block text-right">{h.heroLines[1]}</span>]}
          />
          <Halftone dots={EYE} w={680} h={400} className="pointer-events-none mx-auto mt-10 max-w-[420px] lg:hidden" />

          <div className="relative mt-auto grid items-end gap-10 pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <motion.div className="max-w-[420px]" {...enter(0.45)}>
              <p className="text-[1.25rem] leading-[1.55]">{h.heroLead}</p>
              <div className="mt-10 flex flex-col gap-3 sm:flex-row">
                <Sq href={lp("/download")} solid>{ui.common.download}</Sq>
                <Sq href="#security">{ui.common.howProtected}</Sq>
              </div>
            </motion.div>
            <span />
            <dl className="m-0 grid grid-cols-3 gap-4 lg:grid-cols-1 lg:gap-10">
              {facts.map(([n, label], i) => (
                <motion.div key={label} className="relative pt-3" {...enter(0.5 + i * 0.08)}>
                  <Rule delay={0.6 + i * 0.08} className="h-px bg-ink/15" />
                  <dt className="font-display text-[1.375rem] font-semibold leading-none tracking-[-0.022em] sm:text-[1.953rem]">{n}</dt>
                  <dd className="m-0 mt-1 text-sm text-muted">{label}</dd>
                </motion.div>
              ))}
            </dl>
          </div>
        </div>
        <Halftone
          dots={EYE}
          w={680}
          h={400}
          className="pointer-events-none absolute top-[51%] left-[62%] !hidden !h-auto !w-[42%] max-w-[660px] -translate-x-1/2 lg:!block"
        />
      </section>
    </>
  );
}
