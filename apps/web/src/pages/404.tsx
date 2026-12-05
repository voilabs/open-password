import type { GetStaticProps } from "next";
import Head from "next/head";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { EYE, Halftone } from "@/components/Halftone";
import { EASE, Lines, Sq } from "@/components/Motion";
import { container, PageLayout } from "@/components/PageParts";
import { findLocale, localeHome } from "@/content/locales";
import type { I18n } from "@/lib/i18n";
import { loadI18n } from "@/lib/i18n-server";

// Next renders one static 404 for every address, so it cannot know the language at build time.
// It is built in Turkish; in the browser, a /<code>/… address switches the copy to English
// and points the buttons at that language's own pages.
const COPY = {
  tr: {
    title: "Sayfa bulunamadı | Open Password",
    lines: ["Bu sayfa", "kasada yok."],
    lead: "Aradığın adres taşınmış, silinmiş ya da hiç var olmamış olabilir. Ana sayfadan ya da araçlardan devam edebilirsin.",
    home: "Ana sayfaya dön",
    tools: "Araçlara göz at",
  },
  en: {
    title: "Page not found | Open Password",
    lines: ["This page", "isn't in the vault."],
    lead: "The address may have moved, been removed or never existed. Carry on from the home page or the tools.",
    home: "Back to the home page",
    tools: "Browse the tools",
  },
};

export const getStaticProps: GetStaticProps<{ i18n: I18n }> = async () => ({ props: { i18n: loadI18n("tr") } });

export default function NotFound() {
  const [code, setCode] = useState("tr");
  useEffect(() => {
    const first = window.location.pathname.split("/")[1] ?? "";
    if (findLocale(first)) setCode(first);
  }, []);
  const t = code === "tr" ? COPY.tr : COPY.en;
  const home = localeHome(code);

  return (
    <PageLayout>
      <Head>
        <title>{t.title}</title>
        <meta name="robots" content="noindex" />
      </Head>
      <section className="relative overflow-clip pt-32 pb-20 lg:pt-40 lg:pb-28">
        <div className={`${container} grid items-center gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`}>
          <div>
            <motion.p
              className="font-mono text-sm text-accent"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE }}
            >
              404
            </motion.p>
            <Lines
              key={code}
              as="h1"
              onLoad
              delay={0.05}
              className="mt-6 text-[clamp(3rem,7vw+0.5rem,7.5rem)] font-medium leading-[0.95] tracking-[-0.045em]"
              lines={t.lines}
            />
            <motion.p
              className="mt-8 max-w-[44ch] text-[1.25rem] leading-[1.5] text-muted"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE, delay: 0.3 }}
            >
              {t.lead}
            </motion.p>
            <motion.div
              className="mt-10 flex max-w-[480px] flex-col gap-3 sm:flex-row"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE, delay: 0.4 }}
            >
              <Sq href={home} solid>
                {t.home}
              </Sq>
              <Sq href={code === "tr" ? "/tools" : `/${code}/tools`}>{t.tools}</Sq>
            </motion.div>
          </div>
          <Halftone dots={EYE} w={680} h={400} className="mx-auto max-w-[520px]" />
        </div>
      </section>
    </PageLayout>
  );
}
