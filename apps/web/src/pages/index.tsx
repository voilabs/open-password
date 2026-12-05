import { MotionConfig, motion } from "motion/react";
import type { GetStaticProps } from "next";
import { Halftone, KEY, PHONE, RACK, SHIELD } from "@/components/Halftone";
import { Hero } from "@/components/Hero";
import { Arrow, Lines, Reveal, Rule, Sq } from "@/components/Motion";
import { PlatformShot } from "@/components/ProductShots";
import { AutofillDemo, Faq, ImportBand } from "@/components/Sections";
import { Seo } from "@/components/Seo";
import { REPOSITORY_URL } from "@/content/downloads";
import { SiteFooter } from "@/components/SiteFooter";
import type { Faq as FaqItem } from "@/content/site";
import { type I18n, siteAlternates, useLp, useUi } from "@/lib/i18n";
import { loadI18n } from "@/lib/i18n-server";

/* shared class strings */
const container = "mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-16";
const sectionTitle = "max-w-[13ch] text-[clamp(2.5rem,4.2vw+0.5rem,4.75rem)] font-medium leading-none tracking-[-0.035em]";
const lead = "mt-6 max-w-[40ch] text-[clamp(1.125rem,0.35vw+1rem,1.375rem)] leading-[1.45] text-muted";
const itemTitle = "mt-3 font-display text-[1.953rem] font-semibold leading-[1.1] tracking-[-0.022em]";
const num = "font-mono text-sm text-accent";

// non-uniform stagger: the first items lead, the rest follow closer together
const lag = (i: number) => 0.06 * i - 0.004 * i * i;

// the product drawn in each platform card, in the order of home.platforms
const HOME_SHOTS = ["browser-extension", "ios", "desktop-app", "cli"];

export const getStaticProps: GetStaticProps<{ i18n: I18n }> = async () => ({
  props: { i18n: loadI18n("tr") },
});

export default function Home() {
  const ui = useUi();
  const lp = useLp();
  const h = ui.home;

  return (
    <MotionConfig reducedMotion="user">
      <Seo
        title={h.metaTitle}
        description={h.metaDescription}
        path={lp("/")}
        alternates={siteAlternates("/")}
        faq={ui.homeFaq as FaqItem[]}
      />

      <Hero />

      <main>
        {/* features */}
        <section className="relative py-20 lg:py-30" id="features">
          <Rule className="h-px bg-ink/15" />
          <div className={`${container} grid gap-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-24`}>
            <div className="self-start lg:sticky lg:top-16">
              <Lines className={sectionTitle} lines={h.featuresLines} />
              <Reveal as="p" className={lead} delay={0.15}>{h.featuresLead}</Reveal>
              <Halftone dots={KEY} w={620} h={340} className="mt-16 max-w-[460px]" />
            </div>
            <ol className="m-0 grid list-none gap-x-8 p-0 sm:grid-cols-2">
              {h.features.map(([name, text], i) => (
                <Reveal as="li" key={name} delay={lag(i)} className="group relative pt-6 pb-16">
                  <Rule delay={lag(i)} />
                  <span className={num}>{String(i + 1).padStart(2, "0")}</span>
                  <h3 className={itemTitle}>{name}</h3>
                  <p className="mt-2 max-w-[34ch] text-muted">{text}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        <AutofillDemo />

        {/* security: the pipeline lights up one step at a time */}
        <section className="bg-ink py-20 text-paper lg:py-30" id="security">
          <div className={container}>
            <div className="grid items-center gap-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:gap-24">
              <div>
                <Lines className={sectionTitle} lines={h.securityLines} />
                <Reveal as="p" className={`${lead} !text-dot`} delay={0.2}>
                  {h.securityLead}
                </Reveal>
              </div>
              <Halftone dots={SHIELD} w={420} h={500} tone="dark" className="mx-auto max-w-[380px]" />
            </div>
            <ol className="m-0 mt-24 grid list-none gap-x-8 p-0 lg:grid-cols-5">
              {h.steps.map(([name, text], i) => (
                <Reveal as="li" key={name} delay={0.12 * i} className="relative pt-6 pb-16">
                  <Rule className="h-px bg-paper/20" delay={0.25 + 0.18 * i} />
                  <span className="font-mono text-sm text-accent-hi">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className={itemTitle}>{name}</h3>
                  <p className="mt-2 max-w-[34ch] text-dot">{text}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* storage */}
        <section className="relative py-20 lg:py-30" id="storage">
          <Rule className="h-px bg-ink/15" />
          <div className={`${container} grid items-center gap-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-24`}>
            <Halftone dots={RACK} w={440} h={470} className="max-w-[420px]" />
            <div>
              <Lines className={sectionTitle} lines={h.storageLines} />
              <ul className="m-0 mt-16 list-none border-b border-ink/15 p-0">
                {h.storage.map(([name, text], i) => (
                  <Reveal
                    as="li"
                    key={name}
                    delay={lag(i)}
                    className="group relative grid items-baseline gap-x-8 gap-y-2 py-6 sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"
                  >
                    <Rule delay={lag(i)} />
                    <h3 className="font-display text-[1.953rem] font-semibold leading-[1.1] tracking-[-0.022em] transition-colors group-hover:text-accent">{name}</h3>
                    <p className="max-w-[34ch] text-muted">{text}</p>
                  </Reveal>
                ))}
              </ul>
              <Reveal as="p" className="mt-10 text-muted" delay={0.2}>{h.storageNote}</Reveal>
            </div>
          </div>
        </section>

        <ImportBand />

        {/* platforms */}
        <section className="relative pt-20 pb-24 lg:pt-30" id="platforms">
          <Rule className="h-px bg-ink/15" />
          <div className={container}>
            <div className="flex items-end justify-between gap-10">
              <Lines className={sectionTitle} lines={h.platformsLines} />
              <Halftone dots={PHONE} w={320} h={560} className="!w-[110px] flex-none lg:!w-[180px]" />
            </div>
            <div className="mt-16 grid gap-3 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
              {h.platforms.map(([name, text], i) => (
                // outer layer enters on scroll, inner layer lifts on hover
                <Reveal key={name} y={24} delay={lag(i)}>
                  <motion.a
                    href={lp(HOME_SHOTS[i] ? `/platforms/${HOME_SHOTS[i]}` : "/platforms")}
                    initial="rest"
                    animate="rest"
                    whileHover="hover"
                    whileTap={{ scale: 0.98 }}
                    variants={{ rest: { y: 0 }, hover: { y: -6 } }}
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className={`flex h-full flex-col overflow-hidden no-underline transition-colors ${
                      i === 0 ? "bg-accent text-accent-ink hover:bg-accent-hi" : "bg-paper-2 text-ink hover:bg-paper-3"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-6 p-6">
                      <div>
                        <h3 className="font-display text-[1.953rem] font-semibold leading-[1.1] tracking-[-0.022em]">{name}</h3>
                        <p className={`mt-3 max-w-[38ch] ${i === 0 ? "text-accent-muted" : "text-muted"}`}>{text}</p>
                      </div>
                      <Arrow />
                    </div>
                    {HOME_SHOTS[i] && (
                      // the product, cropped by the card's bottom edge
                      <div className="relative mt-auto h-[260px] overflow-hidden px-6 sm:h-[320px]">
                        <div className="[zoom:0.62] sm:[zoom:0.72]">
                          <PlatformShot slug={HOME_SHOTS[i]} />
                        </div>
                      </div>
                    )}
                  </motion.a>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <Faq />

        {/* close */}
        <section className="relative pt-24 pb-16">
          <Rule className="h-px bg-ink/15" />
          <div className={container}>
            <Lines
              className="text-[clamp(3.5rem,10vw,10rem)] font-medium leading-[0.92] tracking-[-0.045em]"
              lines={[h.closeLines[0], h.closeLines[1], <span key="s" className="text-accent">{h.closeLines[2]}</span>]}
            />
            <Reveal className="mt-16 flex flex-wrap items-end justify-between gap-10" delay={0.25}>
              <p className="max-w-[40ch] text-[clamp(1.125rem,0.35vw+1rem,1.375rem)] leading-[1.45]">
                {h.closeText}
              </p>
              <div className="flex w-full max-w-[480px] flex-col gap-3 sm:flex-row">
                <Sq href={lp("/platforms")} solid>{ui.common.download}</Sq>
                <Sq href={REPOSITORY_URL}>{ui.common.sourceCode}</Sq>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <SiteFooter />
    </MotionConfig>
  );
}
