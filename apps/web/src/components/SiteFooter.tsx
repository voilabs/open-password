import { Reveal, Rule } from "@/components/Motion";
import { VoiLabsMade } from "@/components/VoiLabsBar";
import { localeHome } from "@/content/locales";
import { pagePath } from "@/content/site";
import { useI18n, useLp } from "@/lib/i18n";

const container = "mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-16";

/* every page links to every other page from here: good for readers and for crawlers */
export function SiteFooter() {
  const { locale, ui, nav } = useI18n();
  const lp = useLp();

  return (
    <footer className="relative overflow-clip">
      <Rule className="h-px bg-ink/15" />
      <div className={container}>
        <div className="grid gap-10 pt-16 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(6,minmax(0,1fr))]">
          <div>
            <a
              href={localeHome(locale)}
              className="inline-flex items-center gap-2.5 no-underline"
            >
              <img
                src="/logo.png"
                alt=""
                width={36}
                height={36}
                className="size-9 rounded-[10px]"
              />
              <span className="font-display text-[1.25rem] font-semibold tracking-[-0.022em]">
                Open Password
              </span>
            </a>
            <p className="mt-4 max-w-[30ch] text-sm text-muted">
              {ui.footer.tagline}
            </p>
          </div>
          {nav.map((g) => (
            <nav key={g.slug} aria-label={g.title}>
              <a
                href={lp(pagePath(g.slug))}
                className="font-semibold no-underline hover:text-accent"
              >
                {g.title}
              </a>
              <ul className="m-0 mt-4 grid list-none gap-2.5 p-0">
                {g.items.map((it) => (
                  <li key={it.slug}>
                    <a
                      href={lp(pagePath(g.slug, it.slug))}
                      className="text-sm text-muted no-underline transition-colors hover:text-ink"
                    >
                      {it.title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-14 flex justify-center border-t border-ink/15 py-8 text-ink">
          <VoiLabsMade locale={locale} />
        </div>

        <div className="flex flex-wrap justify-between gap-4 border-t border-ink/15 pt-6 text-sm text-muted">
          <span>{ui.footer.license}</span>
          <span className="flex gap-6">
            <a href="/privacy" className="no-underline hover:text-ink">
              Privacy
            </a>
            <a href={lp("/blog")} className="no-underline hover:text-ink">
              {ui.common.blog}
            </a>
            <a href={lp("/updates")} className="no-underline hover:text-ink">
              {locale === "tr" ? "Güncellemeler" : "Updates"}
            </a>
            <a href={lp("/faq")} className="no-underline hover:text-ink">
              {ui.common.faqLong}
            </a>
          </span>
        </div>

        {/* the wordmark as an SVG cut to the ink of the letters, so it spans the container edge to edge
            and nothing below the baseline is clipped */}
        <Reveal y={60} className="mt-10 pb-6">
          <svg
            viewBox="9 157 1373 178"
            className="block h-auto w-full text-paper-2 select-none"
            aria-hidden="true"
          >
            <text
              x="0"
              y="300"
              fontSize="200"
              fontWeight="600"
              letterSpacing="-10"
              fill="currentColor"
              className="font-display"
            >
              Open Password
            </text>
          </svg>
        </Reveal>
      </div>
    </footer>
  );
}
