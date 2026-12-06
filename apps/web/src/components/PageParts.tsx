import { DownloadLinks, PlatformDownload, PlatformDownloadNote } from './DownloadLinks';
import { MotionConfig, motion } from "motion/react";
import type { ReactNode } from "react";
import { EYE, Halftone, KEY, PHONE, RACK, SHIELD } from "@/components/Halftone";
import { Arrow, EASE, Lines, Reveal, Rule, Sq } from "@/components/Motion";
import { PlatformShot } from "@/components/ProductShots";
import { SiteFooter } from "@/components/SiteFooter";
import { type LangLinks, type NavTone, SiteNav } from "@/components/SiteNav";
import type { Art, Item, Section } from "@/content/site";
import { pagePath } from "@/content/site";
import { useI18n, useLp, useUi } from "@/lib/i18n";

export const container = "mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-16";
const sectionTitle = "max-w-[14ch] text-[clamp(2.5rem,4.2vw+0.5rem,4.75rem)] font-medium leading-none tracking-[-0.035em]";

const ART = {
  key: { dots: KEY, w: 620, h: 340, cls: "max-w-[520px]" },
  shield: { dots: SHIELD, w: 420, h: 500, cls: "max-w-[340px]" },
  rack: { dots: RACK, w: 440, h: 470, cls: "max-w-[360px]" },
  phone: { dots: PHONE, w: 320, h: 560, cls: "max-w-[220px]" },
  eye: { dots: EYE, w: 680, h: 400, cls: "max-w-[520px]" },
} as const;

/* ---------------------------------------------------------------
   Each group gets its own look so the pages do not blur together:
   features   light split hero, big numbered rows, cards
   security   dark hero, a three-step pipeline, ruled rows
   storage    centred poster hero, a grid, a ruled option list
   platforms  purple hero, tiles, purple tiles
   migrate    mirrored split hero, a vertical timeline, pills
   --------------------------------------------------------------- */
export type Layout = {
  hero: "split" | "mirror" | "dark" | "accent" | "center" | "tool";
  body: "rows" | "pipeline" | "grid" | "tiles" | "steps";
  list: "cards" | "rows" | "tiles" | "pills";
  nav: NavTone;
};

const LAYOUTS: Record<string, Layout> = {
  features: { hero: "split", body: "rows", list: "cards", nav: "light" },
  security: { hero: "dark", body: "pipeline", list: "rows", nav: "dark" },
  storage: { hero: "center", body: "grid", list: "rows", nav: "light" },
  platforms: { hero: "accent", body: "tiles", list: "tiles", nav: "accent" },
  migrate: { hero: "mirror", body: "steps", list: "pills", nav: "light" },
  tools: { hero: "tool", body: "grid", list: "rows", nav: "light" },
};
export const layoutFor = (group: string): Layout => LAYOUTS[group] ?? LAYOUTS.features;

/* nav, page, footer: the frame every SEO page shares */
export function PageLayout({ children, nav = "light", locale, links }: { children: ReactNode; nav?: NavTone; locale?: string; links?: LangLinks }) {
  const ctx = useI18n();
  const activeLocale = locale ?? ctx.locale;
  return (
    <MotionConfig reducedMotion="user">
      <SiteNav tone={nav} locale={activeLocale} links={links} />
      <main>{children}</main>
      <SiteFooter />
    </MotionConfig>
  );
}

export type Crumb = { name: string; path: string };

const enter = (delay: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, ease: EASE, delay },
});

export function Crumbs({ crumbs, tone, center = false }: { crumbs: Crumb[]; tone: NavTone; center?: boolean }) {
  const ui = useUi();
  const muted = tone === "dark" ? "text-dot" : tone === "accent" ? "text-accent-muted" : "text-muted";
  const strong = tone === "dark" ? "text-paper" : tone === "accent" ? "text-accent-ink" : "text-ink";
  const hover = tone === "dark" ? "hover:text-paper" : tone === "accent" ? "hover:text-accent-ink" : "hover:text-ink";
  return (
    <nav aria-label={ui.common.breadcrumb}>
      <ol className={`m-0 flex list-none flex-wrap items-center gap-2 p-0 text-sm ${muted} ${center ? "justify-center" : ""}`}>
        {crumbs.map((c, i) => (
          <li key={c.path} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true">/</span>}
            {i < crumbs.length - 1 ? (
              <a href={c.path} className={`no-underline ${hover}`}>{c.name}</a>
            ) : (
              <span aria-current="page" className={strong}>{c.name}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ---------- heroes ---------- */

/* platform pages pass `download`: their main button downloads that app instead of opening the platforms list */
export function PageHero({ crumbs, h1, lead, art, variant, download }: { crumbs: Crumb[]; h1: string; lead: string; art: Art; variant: Layout["hero"]; download?: string }) {
  const ui = useUi();
  const lp = useLp();
  const a = ART[art];
  const tone: NavTone = variant === "dark" ? "dark" : variant === "accent" ? "accent" : "light";
  const surface = tone === "dark" ? "bg-ink text-paper" : tone === "accent" ? "bg-accent text-accent-ink" : "bg-paper text-ink";
  const muted = tone === "dark" ? "text-dot" : tone === "accent" ? "text-accent-muted" : "text-muted";

  const head = (center: boolean) => (
    <>
      <Crumbs crumbs={crumbs} tone={tone} center={center} />
      <Lines
        as="h1"
        onLoad
        delay={0.05}
        className={`mt-6 text-[clamp(2.75rem,5.4vw+0.5rem,6rem)] font-medium leading-[0.98] tracking-[-0.04em] ${center ? "mx-auto max-w-[16ch]" : ""}`}
        lines={[h1]}
      />
      <motion.p className={`mt-8 max-w-[44ch] text-[1.25rem] leading-[1.5] ${muted} ${center ? "mx-auto" : ""}`} {...enter(0.3)}>
        {lead}
      </motion.p>
      <motion.div className={`mt-10 flex max-w-[460px] flex-col gap-3 sm:flex-row ${center ? "mx-auto" : ""}`} {...enter(0.4)}>
        {download ? <PlatformDownload slug={download} tone={tone} /> : <Sq href={lp("/download")} solid tone={tone}>{ui.common.download}</Sq>}
        <Sq href={lp("/security")} tone={tone}>{ui.common.howProtected}</Sq>
      </motion.div>
      {download && <motion.div className={center ? "flex justify-center" : ""} {...enter(0.45)}><PlatformDownloadNote slug={download} tone={tone} /></motion.div>}
    </>
  );

  // tool pages: a short two-column head, the tool itself follows straight away
  if (variant === "tool") {
    return (
      <section className={`relative pt-32 pb-10 lg:pt-40 lg:pb-14 ${surface}`}>
        <div className={`${container} grid items-end gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`}>
          <div>
            <Crumbs crumbs={crumbs} tone={tone} />
            <Lines as="h1" onLoad delay={0.05} className="mt-6 text-[clamp(2.75rem,5vw+0.5rem,5.25rem)] font-medium leading-[0.98] tracking-[-0.04em]" lines={[h1]} />
          </div>
          <motion.p className={`max-w-[46ch] text-[1.125rem] leading-[1.55] ${muted}`} {...enter(0.3)}>
            {lead}
          </motion.p>
        </div>
      </section>
    );
  }

  // centred poster: words in the middle, the drawing rising from the bottom edge
  if (variant === "center") {
    return (
      <section className={`relative overflow-clip pt-32 text-center lg:pt-40 ${surface}`}>
        <div className={`${container} relative`}>{head(true)}</div>
        <Halftone dots={a.dots} w={a.w} h={a.h} tone={tone} className={`mx-auto mt-14 -mb-24 ${a.cls}`} />
      </section>
    );
  }

  const mirror = variant === "mirror";
  return (
    <section className={`relative overflow-clip pt-32 pb-20 lg:pt-40 lg:pb-28 ${surface}`}>
      <div className={`${container} grid items-center gap-14 ${mirror ? "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]"}`}>
        <div className={mirror ? "lg:order-2" : ""}>{head(false)}</div>
        <Halftone dots={a.dots} w={a.w} h={a.h} tone={tone} className={`mx-auto ${a.cls} ${mirror ? "lg:order-1" : ""}`} />
      </div>
    </section>
  );
}

/* ---------- page bodies ---------- */

export function PageBody({ sections, variant }: { sections: Section[]; variant: Layout["body"] }) {
  if (variant === "rows") return <BodyRows sections={sections} />;
  if (variant === "pipeline") return <BodyPipeline sections={sections} />;
  if (variant === "tiles") return <BodyTiles sections={sections} />;
  if (variant === "steps") return <BodySteps sections={sections} />;
  return <BodyGrid sections={sections} />;
}

const n2 = (i: number) => String(i + 1).padStart(2, "0");

/* three columns, a number over each */
function BodyGrid({ sections }: { sections: Section[] }) {
  return (
    <section className="relative py-20 lg:py-28">
      <Rule className="h-px bg-ink/15" />
      <div className={container}>
        <ol className="m-0 grid list-none gap-x-10 p-0 lg:grid-cols-3">
          {sections.map((s, i) => (
            <Reveal as="li" key={s.h} delay={0.06 * i} className="relative pt-6 pb-14">
              <Rule delay={0.06 * i} />
              <span className="font-mono text-sm text-accent">{n2(i)}</span>
              <h2 className="mt-3 font-display text-[1.75rem] font-semibold leading-[1.1] tracking-[-0.022em]">{s.h}</h2>
              <p className="mt-3 max-w-[46ch] text-muted">{s.p}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* full-width rows with a giant numeral, the heading and the text side by side */
function BodyRows({ sections }: { sections: Section[] }) {
  return (
    <section className="relative py-12 lg:py-16">
      <div className={container}>
        {sections.map((s, i) => (
          <Reveal key={s.h} y={24} className="relative grid items-baseline gap-x-12 gap-y-4 py-12 lg:grid-cols-[180px_minmax(0,5fr)_minmax(0,6fr)] lg:py-16">
            <Rule />
            <span className="font-display text-[clamp(4rem,8vw,7.5rem)] font-semibold leading-none tracking-[-0.05em] text-accent">{n2(i)}</span>
            <h2 className="font-display text-[clamp(1.875rem,2.6vw,2.75rem)] font-semibold leading-[1.05] tracking-[-0.03em]">{s.h}</h2>
            <p className="max-w-[52ch] text-[1.125rem] leading-[1.6] text-muted">{s.p}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* a dark band: three steps joined by a line that draws across */
function BodyPipeline({ sections }: { sections: Section[] }) {
  return (
    <section className="relative bg-ink py-20 text-paper lg:py-28">
      <div className={container}>
        <div className="relative grid gap-12 lg:grid-cols-3 lg:gap-10">
          <motion.span
            aria-hidden="true"
            className="absolute top-7 right-[16%] left-[16%] hidden h-px origin-left bg-accent-hi lg:block"
            initial={{ scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ duration: 1.2, ease: EASE, delay: 0.2 }}
          />
          {sections.map((s, i) => (
            <Reveal key={s.h} delay={0.15 + 0.2 * i} className="relative lg:text-center">
              <span className="relative grid size-14 place-items-center rounded-full border border-accent-hi bg-ink font-mono text-sm text-accent-hi lg:mx-auto">
                {n2(i)}
              </span>
              <h2 className="mt-6 font-display text-[1.75rem] font-semibold leading-[1.1] tracking-[-0.022em]">{s.h}</h2>
              <p className="mt-3 max-w-[42ch] text-dot lg:mx-auto">{s.p}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* three tiles; the first is purple */
function BodyTiles({ sections }: { sections: Section[] }) {
  return (
    <section className="relative py-20 lg:py-28">
      <div className={`${container} grid gap-3 lg:grid-cols-3`}>
        {sections.map((s, i) => (
          <Reveal
            key={s.h}
            y={24}
            delay={0.06 * i}
            className={`relative flex min-h-[320px] flex-col justify-between p-8 ${i === 0 ? "bg-accent text-accent-ink" : "bg-paper-2"}`}
          >
            <span className={`self-end font-display text-[3.5rem] font-semibold leading-none tracking-[-0.04em] ${i === 0 ? "text-accent-muted" : "text-ink/20"}`}>
              {n2(i)}
            </span>
            <div>
              <h2 className="font-display text-[1.875rem] font-semibold leading-[1.08] tracking-[-0.025em]">{s.h}</h2>
              <p className={`mt-3 max-w-[42ch] ${i === 0 ? "text-accent-muted" : "text-muted"}`}>{s.p}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* a vertical timeline: giant step numbers on a line that grows down */
function BodySteps({ sections }: { sections: Section[] }) {
  return (
    <section className="relative py-20 lg:py-28">
      <Rule className="h-px bg-ink/15" />
      <div className={`${container} relative`}>
        <motion.span
          aria-hidden="true"
          className="absolute top-4 bottom-4 left-[calc(1rem+2.75rem)] w-px origin-top bg-ink/15 sm:left-[calc(1.5rem+2.75rem)] lg:left-[calc(4rem+3.75rem)]"
          initial={{ scaleY: 0 }}
          whileInView={{ scaleY: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 1.4, ease: EASE }}
        />
        <ol className="m-0 grid list-none gap-14 p-0">
          {sections.map((s, i) => (
            <Reveal as="li" key={s.h} delay={0.12 * i} className="relative grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-6 lg:grid-cols-[7.5rem_minmax(0,1fr)] lg:gap-12">
              <span className="relative grid aspect-square place-items-center rounded-full bg-accent font-display text-[2rem] font-semibold text-accent-ink lg:text-[2.75rem]">
                {i + 1}
              </span>
              <div className="pt-2 lg:pt-5">
                <h2 className="font-display text-[clamp(1.75rem,2.4vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.03em]">{s.h.replace(/^\d+\.\s*/, "")}</h2>
                <p className="mt-4 max-w-[60ch] text-[1.125rem] leading-[1.6] text-muted">{s.p}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------- lists of a group's pages ---------- */

export function ItemList({ group, items, title, variant }: { group: string; items: Item[]; title?: string; variant: Layout["list"] }) {
  const dark = variant === "rows" && group === "security";
  return (
    <section className={`relative py-20 lg:py-28 ${dark ? "bg-ink text-paper" : ""}`}>
      {!dark && <Rule className="h-px bg-ink/15" />}
      <div className={container}>
        {title && <Lines className={sectionTitle} lines={[title]} />}
        <div className={title ? "mt-14" : ""}>
          {variant === "cards" && <ListCards group={group} items={items} />}
          {variant === "rows" && <ListRows group={group} items={items} dark={dark} />}
          {variant === "tiles" && <ListTiles group={group} items={items} />}
          {variant === "pills" && <ListPills group={group} items={items} />}
        </div>
      </div>
    </section>
  );
}

const hoverLift = {
  initial: "rest",
  animate: "rest",
  whileHover: "hover",
  whileTap: { scale: 0.98 },
  variants: { rest: { y: 0 }, hover: { y: -4 } },
  transition: { type: "spring" as const, stiffness: 380, damping: 30 },
};

function ListCards({ group, items }: { group: string; items: Item[] }) {
  const ui = useUi();
  const lp = useLp();
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((it, i) => (
        <Reveal key={it.slug} y={20} delay={0.05 * i}>
          <motion.a
            href={lp(pagePath(group, it.slug))}
            {...hoverLift}
            className="flex h-full min-h-[200px] flex-col bg-paper-2 p-6 no-underline transition-colors hover:bg-paper-3"
          >
            <h3 className="font-display text-[1.5625rem] font-semibold leading-[1.1] tracking-[-0.022em]">{it.title}</h3>
            <p className="mt-3 max-w-[34ch] text-muted">{it.short}</p>
            <span className="mt-auto flex items-center justify-between pt-6 text-sm font-medium">
              {ui.common.readMore} <Arrow />
            </span>
          </motion.a>
        </Reveal>
      ))}
    </div>
  );
}

/* ruled rows: big title, a line of text, an arrow that nudges */
function ListRows({ group, items, dark }: { group: string; items: Item[]; dark: boolean }) {
  const lp = useLp();
  return (
    <ul className={`m-0 list-none border-b p-0 ${dark ? "border-paper/20" : "border-ink/15"}`}>
      {items.map((it, i) => (
        <Reveal as="li" key={it.slug} delay={0.05 * i} className="relative">
          <Rule className={`h-px ${dark ? "bg-paper/20" : "bg-ink/15"}`} delay={0.05 * i} />
          <motion.a
            href={lp(pagePath(group, it.slug))}
            initial="rest"
            animate="rest"
            whileHover="hover"
            className="group grid items-baseline gap-x-10 gap-y-2 py-7 no-underline sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)_auto]"
          >
            <span className="font-display text-[clamp(1.75rem,2.6vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.03em] transition-colors group-hover:text-accent-hi">
              {it.title}
            </span>
            <span className={dark ? "text-dot" : "text-muted"}>{it.short}</span>
            <span className="hidden sm:block">
              <Arrow />
            </span>
          </motion.a>
        </Reveal>
      ))}
    </ul>
  );
}

/* purple tiles, two per row */
function ListTiles({ group, items }: { group: string; items: Item[] }) {
  const lp = useLp();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((it, i) => (
        <Reveal key={it.slug} y={20} delay={0.05 * i}>
          <motion.a
            href={lp(pagePath(group, it.slug))}
            {...hoverLift}
            className="flex min-h-[220px] flex-col justify-between bg-accent p-8 text-accent-ink no-underline transition-colors hover:bg-accent-hi"
          >
            <h3 className="font-display text-[clamp(1.875rem,2.8vw,2.75rem)] font-semibold leading-[1.02] tracking-[-0.03em]">{it.title}</h3>
            <span className="flex items-end justify-between gap-6">
              <span className="max-w-[36ch] text-accent-muted">{it.short}</span>
              <Arrow />
            </span>
          </motion.a>
        </Reveal>
      ))}
    </div>
  );
}

/* large pills that wrap */
function ListPills({ group, items }: { group: string; items: Item[] }) {
  const lp = useLp();
  return (
    <div className="flex flex-wrap gap-3">
      {items.map((it, i) => (
        <Reveal key={it.slug} y={14} delay={0.05 * i}>
          <motion.a
            href={lp(pagePath(group, it.slug))}
            {...hoverLift}
            className="flex items-center gap-4 rounded-full bg-paper-2 py-4 pr-5 pl-7 font-display text-[clamp(1.25rem,1.8vw,1.75rem)] font-semibold tracking-[-0.022em] no-underline transition-colors hover:bg-accent hover:text-accent-ink"
          >
            {it.title}
            <Arrow />
          </motion.a>
        </Reveal>
      ))}
    </div>
  );
}

/* the platforms page: each product drawn large, its words beside it, sides alternating */
export function PlatformShowcase({ items }: { items: Item[] }) {
  const ui = useUi();
  const lp = useLp();
  return (
    <section className="relative py-20 lg:py-28">
      <div className={`${container} grid gap-24 lg:gap-36`}>
        {items.map((it, i) => (
          <div key={it.slug} className={`grid items-center gap-10 lg:gap-16 ${i % 2 ? "lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]" : "lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]"}`}>
            <Reveal y={24} className={i % 2 ? "lg:order-2" : ""}>
              <span className="font-mono text-sm text-accent">{n2(i)}</span>
              <h2 className="mt-3 font-display text-[clamp(2.25rem,3.6vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.035em]">{it.title}</h2>
              <p className="mt-4 max-w-[38ch] text-[1.125rem] leading-[1.55] text-muted">{it.lead}</p>
              <ul className="m-0 mt-6 grid list-none gap-2 p-0">
                {it.sections.map((s) => (
                  <li key={s.h} className="flex items-center gap-3 text-[0.9375rem]">
                    <span className="size-1.5 flex-none rounded-full bg-accent" />
                    {s.h}
                  </li>
                ))}
              </ul>
              <DownloadLinks slug={it.slug} />
              <div className="mt-8 max-w-[240px]">
                <Sq href={lp(pagePath("platforms", it.slug))}>{ui.common.readMore}</Sq>
              </div>
            </Reveal>
            <div className={i % 2 ? "lg:order-1" : ""}>
              <PlatformShot slug={it.slug} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* the closing band every page ends on */
export function CtaBand() {
  const ui = useUi();
  const lp = useLp();
  return (
    <section className="relative pt-24 pb-16">
      <Rule className="h-px bg-ink/15" />
      <div className={`${container} flex flex-wrap items-end justify-between gap-10`}>
        <Lines
          className="text-[clamp(2.75rem,6vw,6rem)] font-medium leading-[0.95] tracking-[-0.04em]"
          lines={[ui.common.ctaLine, <span key="s" className="text-accent">{ui.common.ctaYours}</span>]}
        />
        <Reveal className="flex w-full max-w-[480px] flex-col gap-3 sm:flex-row" delay={0.2}>
          <Sq href={lp("/download")} solid>{ui.common.download}</Sq>
          <Sq href={lp("/faq")}>{ui.common.faq}</Sq>
        </Reveal>
      </div>
    </section>
  );
}
