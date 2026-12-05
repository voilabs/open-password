import { motion } from "motion/react";
import type { MDXRemoteSerializeResult } from "next-mdx-remote";
import { MDXRemote } from "next-mdx-remote";
import type { ReactNode } from "react";
import { Arrow, EASE, Lines, Reveal, Rule, Sq } from "@/components/Motion";
import { container, PageLayout } from "@/components/PageParts";
import { PasswordGenerator } from "@/components/PasswordGenerator";
import { Seo } from "@/components/Seo";
import { hreflang, SITE_LOCALES } from "@/content/locales";
import { blogPath, LOCALES, type Locale, type PostMeta } from "@/lib/blog-paths";
import { useLp, useUi } from "@/lib/i18n";

const fmtDate = (locale: Locale, date: string) => {
  try {
    return new Date(`${date}T12:00:00Z`).toLocaleDateString(hreflang(locale), {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return date;
  }
};

const alt = (slug?: string, translations: Locale[] = LOCALES) => [
  ...translations.map((l) => ({ lang: hreflang(l), path: blogPath(l, slug) })),
  { lang: "x-default", path: blogPath("tr", slug) },
];

/* ---------------- index ---------------- */

export function BlogIndex({ locale, posts }: { locale: Locale; posts: PostMeta[] }) {
  const ui = useUi();
  const lp = useLp();
  const t = ui.blog;
  const [first, ...rest] = posts;
  const links = Object.fromEntries(SITE_LOCALES.map((l) => [l.code, blogPath(l.code)]));

  return (
    <PageLayout locale={locale} links={links}>
      <Seo
        title={t.metaTitle}
        description={t.lead}
        path={blogPath(locale)}
        locale={hreflang(locale)}
        alternates={alt()}
        crumbs={[
          { name: ui.common.home, path: lp("/") },
          { name: t.title, path: blogPath(locale) },
        ]}
      />

      {/* masthead: a giant word, the lead beside it */}
      <section className="relative pt-32 lg:pt-40">
        <div className={`${container} grid items-end gap-8 pb-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`}>
          <Lines as="h1" onLoad className="text-[clamp(5rem,15vw,15rem)] font-medium leading-[0.85] tracking-[-0.06em]" lines={[t.title]} />
          <motion.p
            className="max-w-[40ch] text-[1.25rem] leading-[1.5] text-muted lg:pb-6"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EASE, delay: 0.25 }}
          >
            {t.lead}
          </motion.p>
        </div>
      </section>

      {/* the newest post as a big purple card */}
      {first && (
        <section className="relative">
          <div className={container}>
            <Reveal y={24}>
              <motion.a
                href={blogPath(locale, first.slug)}
                initial="rest"
                animate="rest"
                whileHover="hover"
                className="group grid min-h-[360px] gap-10 rounded-[28px] bg-accent p-7 text-accent-ink no-underline sm:p-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:p-14"
              >
                <div className="flex flex-col justify-between gap-10">
                  <span className="text-sm text-accent-muted">
                    {t.latest} · {fmtDate(locale, first.date)}
                  </span>
                  <h2 className="max-w-[18ch] font-display text-[clamp(2.25rem,4.4vw,4.25rem)] font-semibold leading-[1] tracking-[-0.035em]">{first.title}</h2>
                </div>
                <div className="flex flex-col justify-between gap-8">
                  <p className="text-[1.125rem] leading-[1.6] text-accent-muted">{first.description}</p>
                  <span className="flex items-center justify-between border-t border-accent-ink/20 pt-5 font-semibold">
                    {t.read} · {first.minutes} {t.min} <Arrow />
                  </span>
                </div>
              </motion.a>
            </Reveal>
          </div>
        </section>
      )}

      {/* the rest: a ruled index, date in mono on the left */}
      <section className="relative py-20 lg:py-28">
        <div className={container}>
          <h2 className="font-display text-[1.75rem] font-semibold tracking-[-0.025em]">{t.all}</h2>
          <ul className="m-0 mt-8 list-none border-b border-ink/15 p-0">
            {rest.map((p, i) => (
              <Reveal as="li" key={p.slug} delay={0.04 * i} className="relative">
                <Rule delay={0.04 * i} />
                <motion.a
                  href={blogPath(locale, p.slug)}
                  initial="rest"
                  animate="rest"
                  whileHover="hover"
                  className="group grid gap-x-10 gap-y-3 py-8 no-underline lg:grid-cols-[180px_minmax(0,6fr)_minmax(0,5fr)_auto] lg:items-baseline"
                >
                  <span className="font-mono text-sm text-muted">{fmtDate(locale, p.date)}</span>
                  <span className="font-display text-[clamp(1.5rem,2.2vw,2.125rem)] font-semibold leading-[1.1] tracking-[-0.025em] transition-colors group-hover:text-accent">
                    {p.title}
                  </span>
                  <span className="text-muted">{p.description}</span>
                  <span className="hidden lg:block">
                    <Arrow />
                  </span>
                </motion.a>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>
    </PageLayout>
  );
}

/* ---------------- one post ---------------- */

const mdx = (noteLabel: string) => ({
  h2: ({ children }: { children?: ReactNode }) => (
    <h2 className="mt-16 font-display text-[clamp(1.75rem,2.4vw,2.25rem)] font-semibold leading-[1.1] tracking-[-0.028em] first:mt-0">{children}</h2>
  ),
  h3: ({ children }: { children?: ReactNode }) => <h3 className="mt-10 font-display text-[1.375rem] font-semibold tracking-[-0.02em]">{children}</h3>,
  p: ({ children }: { children?: ReactNode }) => <p className="mt-5 text-[1.1875rem] leading-[1.7] text-ink/85">{children}</p>,
  ul: ({ children }: { children?: ReactNode }) => <ul className="mt-5 grid list-none gap-3 p-0 text-[1.1875rem] leading-[1.6] text-ink/85">{children}</ul>,
  ol: ({ children }: { children?: ReactNode }) => <ol className="mt-5 grid list-decimal gap-3 pl-6 text-[1.1875rem] leading-[1.6] text-ink/85 marker:font-mono marker:text-accent">{children}</ol>,
  li: ({ children }: { children?: ReactNode }) => (
    <li className="relative pl-6 [ol_&]:pl-1 [ul_&]:before:absolute [ul_&]:before:top-[0.7em] [ul_&]:before:left-0 [ul_&]:before:size-2 [ul_&]:before:rounded-full [ul_&]:before:bg-accent [ul_&]:before:content-['']">
      {children}
    </li>
  ),
  strong: ({ children }: { children?: ReactNode }) => <strong className="font-semibold text-ink">{children}</strong>,
  a: ({ children, href }: { children?: ReactNode; href?: string }) => (
    <a href={href} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
      {children}
    </a>
  ),
  Callout: ({ children }: { children?: ReactNode }) => (
    <aside className="my-10 rounded-2xl bg-paper-2 p-6 sm:p-8 [&_p]:mt-0 [&_p]:text-[1.0625rem]">
      <span className="font-mono text-xs tracking-wide text-accent">{noteLabel}</span>
      <div className="mt-2">{children}</div>
    </aside>
  ),
  PasswordGenerator: () => (
    <div className="my-12 -mx-4 sm:mx-0">
      <PasswordGenerator />
    </div>
  ),
});

export function BlogPost({ post, more }: { post: PostMeta & { source: MDXRemoteSerializeResult }; more: PostMeta[] }) {
  const ui = useUi();
  const lp = useLp();
  const t = ui.blog;
  const { locale } = post;

  return (
    <PageLayout locale={locale} links={Object.fromEntries(post.translations.map((l) => [l, blogPath(l, post.slug)]))}>
      <Seo
        title={`${post.title} | Open Password`}
        description={post.description}
        path={blogPath(locale, post.slug)}
        locale={hreflang(locale)}
        alternates={alt(post.slug, post.translations)}
        article={{ published: post.date, tags: post.tags }}
        crumbs={[
          { name: ui.common.home, path: lp("/") },
          { name: t.title, path: blogPath(locale) },
          { name: post.title, path: blogPath(locale, post.slug) },
        ]}
      />

      <article>
        <header className="relative pt-32 pb-14 lg:pt-40 lg:pb-20">
          <div className={container}>
            <motion.div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
              <a href={blogPath(locale)} className="inline-flex items-center gap-2 no-underline hover:text-ink">
                <span className="rotate-180">
                  <Arrow />
                </span>
                {t.all}
              </a>
              <span aria-hidden="true">/</span>
              <time dateTime={post.date}>{fmtDate(locale, post.date)}</time>
              <span aria-hidden="true">/</span>
              <span>
                {post.minutes} {t.min}
              </span>
            </motion.div>
            <Lines as="h1" onLoad delay={0.05} className="mt-8 max-w-[22ch] text-[clamp(2.5rem,5.2vw+0.5rem,5.5rem)] font-medium leading-[1] tracking-[-0.04em]" lines={[post.title]} />
            <motion.p
              className="mt-8 max-w-[56ch] text-[1.25rem] leading-[1.55] text-muted"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE, delay: 0.3 }}
            >
              {post.description}
            </motion.p>
            <ul className="m-0 mt-8 flex list-none flex-wrap gap-2 p-0">
              {post.tags.map((tag) => (
                <li key={tag} className="rounded-full bg-paper-2 px-3 py-1 font-mono text-xs text-muted">
                  #{tag}
                </li>
              ))}
            </ul>
          </div>
        </header>

        <div className="relative pb-24">
          <Rule />
          <div className={`${container} pt-14`}>
            <div className="mx-auto max-w-[720px]">
              <MDXRemote {...post.source} components={mdx(t.note)} />
            </div>
          </div>
        </div>
      </article>

      {/* more posts and a call to action */}
      <section className="relative pt-16 pb-20 lg:pt-20 lg:pb-28">
        <Rule className="h-px bg-ink/15" />
        <div className={container}>
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <Lines
              className="max-w-[14ch] text-[clamp(2.25rem,3.6vw+0.5rem,3.75rem)] font-medium leading-none tracking-[-0.035em]"
              lines={[t.more]}
            />
            <a href={blogPath(locale)} className="inline-flex items-center gap-2 text-sm font-semibold text-accent no-underline hover:underline">
              {t.all} <Arrow />
            </a>
          </div>
          <div className="mt-12 grid gap-3 md:grid-cols-3">
            {more.map((p, i) => (
              <Reveal key={p.slug} y={20} delay={0.05 * i}>
                <motion.a
                  href={blogPath(locale, p.slug)}
                  initial="rest"
                  animate="rest"
                  whileHover="hover"
                  whileTap={{ scale: 0.98 }}
                  variants={{ rest: { y: 0 }, hover: { y: -4 } }}
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className="flex h-full min-h-[240px] flex-col bg-paper-2 p-7 no-underline transition-colors hover:bg-paper-3"
                >
                  <span className="font-mono text-xs text-muted">
                    {fmtDate(locale, p.date)} · {p.minutes} {t.min}
                  </span>
                  <h3 className="mt-4 font-display text-[1.5rem] font-semibold leading-[1.12] tracking-[-0.022em]">{p.title}</h3>
                  <p className="mt-3 line-clamp-2 text-sm text-muted">{p.description}</p>
                  <span className="mt-auto flex items-center justify-between pt-6 text-sm font-semibold">
                    {t.read} <Arrow />
                  </span>
                </motion.a>
              </Reveal>
            ))}
          </div>
          <div className="mt-20 border-t border-ink/15 pt-16 flex flex-wrap items-end justify-between gap-8">
            <p className="max-w-[18ch] text-[clamp(2rem,4vw,3.5rem)] font-medium leading-[1] tracking-[-0.035em]">{t.cta}</p>
            <div className="w-full max-w-[260px]">
              <Sq href={lp("/platforms")} solid>
                {ui.common.download}
              </Sq>
            </div>
          </div>
        </div>
      </section>
    </PageLayout>
  );
}
