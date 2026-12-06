import { AnimatePresence, motion } from "motion/react";
import type { GetStaticProps } from "next";
import { useEffect, useState } from "react";
import { urlFor, useDesktopFile, useLatest } from "@/components/DownloadLinks";
import { Arrow, EASE, Lines, Reveal, Rule, Sq } from "@/components/Motion";
import { container, PageLayout } from "@/components/PageParts";
import { Seo } from "@/components/Seo";
import { DESKTOP_FILES, DOWNLOADS, REPOSITORY_URL, type DesktopFile, type DesktopOs } from "@/content/downloads";
import { fmt, type I18n, siteAlternates, siteLangLinks, useDownloadStrings, useLp, useUi } from "@/lib/i18n";
import { loadI18n } from "@/lib/i18n-server";

type Props = { i18n: I18n };

export const getStaticProps: GetStaticProps<Props> = async () => ({
  props: { i18n: loadI18n("tr", { download: true }) },
});

const OS_NAME: Record<DesktopOs, string> = { windows: "Windows", mac: "macOS", linux: "Linux" };
const OS_LOGO: Record<DesktopOs, string> = { windows: "/brands/windows.svg", mac: "/brands/apple.svg", linux: "/brands/linux.svg" };

/* Chromium browsers: each installs the extension from the Chrome Web Store */
const BROWSERS = [
  { name: "Chrome", logo: "chrome" },
  { name: "Microsoft Edge", logo: "edge" },
  { name: "Brave", logo: "brave" },
  { name: "Opera", logo: "opera" },
  { name: "Vivaldi", logo: "vivaldi" },
  { name: "Arc", logo: "arc" },
] as const;

/* brand marks are decoration next to the name, so screen readers skip them */
const Logo = ({ src, size }: { src: string; size: number }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt="" aria-hidden="true" width={size} height={size} className="shrink-0 object-contain" style={{ width: size, height: size }} />
);
const OSES = Object.keys(OS_NAME) as DesktopOs[];
const filesOf = (os: DesktopOs) => (Object.keys(DESKTOP_FILES) as DesktopFile[]).filter((k) => DESKTOP_FILES[k].os === os);

const enter = (delay: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, ease: EASE, delay },
});

const h2 = "max-w-[14ch] text-[clamp(2.25rem,3.6vw+0.5rem,4rem)] font-medium leading-none tracking-[-0.035em]";

/* one product: title and words on the left, how to get it on the right */
function Block({ id, title, text, children }: { id: string; title: string; text: string; children: React.ReactNode }) {
  return (
    <section id={id} className="relative scroll-mt-24 py-16 lg:py-24">
      <Rule className="h-px bg-ink/15" />
      <div className={`${container} grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]`}>
        <div>
          <Lines className={h2} lines={[title]} />
          <Reveal delay={0.15}><p className="mt-6 max-w-[40ch] text-[1.125rem] leading-[1.55] text-muted">{text}</p></Reveal>
        </div>
        <Reveal delay={0.1}>{children}</Reveal>
      </div>
    </section>
  );
}

/* a full-width row that downloads one file */
function FileRow({ href, title, meta }: { href: string; title: string; meta: string }) {
  return (
    <motion.a
      href={href}
      initial="rest"
      animate="rest"
      whileHover="hover"
      className="group flex items-center justify-between gap-6 border-t border-ink/15 py-5 no-underline transition-colors first:border-t-0 hover:text-accent"
    >
      <span className="flex flex-col gap-1">
        <span className="text-[1.125rem] font-medium">{title}</span>
        <span className="font-mono text-[0.8125rem] text-muted">{meta}</span>
      </span>
      <Arrow />
    </motion.a>
  );
}

/* a row of tabs on a light strip; the chosen one is a white block that slides across */
function Tabs<T extends string>({ label, group, value, onChange, items }: { label: string; group: string; value: T; onChange: (v: T) => void; items: { id: T; name: string; logo: string }[] }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 bg-paper/60 p-1">
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          type="button"
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          className={`relative flex flex-1 items-center justify-center gap-2 px-3 py-3 text-sm font-semibold transition-colors ${value === it.id ? "text-ink" : "text-muted hover:bg-paper hover:text-ink"}`}
        >
          {value === it.id && <motion.span layoutId={`${group}-tab`} className="absolute inset-0 bg-card shadow-[0_1px_2px_oklch(15%_0.01_286/0.08)]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
          <span className={`relative transition-opacity ${value === it.id ? "" : "opacity-60"}`}><Logo src={it.logo} size={18} /></span>
          <span className="relative">{it.name}</span>
        </button>
      ))}
    </div>
  );
}

const MANAGERS = [
  { id: "npm", name: "npm", logo: "/brands/npm.svg", cmd: "npm install -g @voilabs/open-password" },
  { id: "pnpm", name: "pnpm", logo: "/brands/pnpm.svg", cmd: "pnpm add -g @voilabs/open-password" },
  { id: "bun", name: "Bun", logo: "/brands/bun.svg", cmd: "bun add -g @voilabs/open-password" },
  { id: "yarn", name: "Yarn", logo: "/brands/yarn.svg", cmd: "yarn global add @voilabs/open-password" },
] as const;
type Manager = (typeof MANAGERS)[number]["id"];

function Desktop() {
  const d = useDownloadStrings();
  const file = useDesktopFile();
  const latest = useLatest();
  const [os, setOs] = useState<DesktopOs>("windows");
  useEffect(() => setOs(DESKTOP_FILES[file].os), [file]);
  return (
    <div className="bg-card p-6 sm:p-8">
      <Tabs label={d.desktop.h} group="os" value={os} onChange={setOs} items={OSES.map((o) => ({ id: o, name: OS_NAME[o], logo: OS_LOGO[o] }))} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={os} role="tabpanel" className="mt-4" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: EASE }}>
          {filesOf(os).map((k) => (
            <FileRow key={k} href={urlFor(latest, k)} title={d.desktop.files[k]} meta={`${DESKTOP_FILES[k].ext.replace(/^\./, "").toUpperCase()} · v${latest.version}`} />
          ))}
        </motion.div>
      </AnimatePresence>
      <p className="mt-6 border-t border-ink/15 pt-5 text-sm text-muted">{d.desktop.note}</p>
      <a href={`${REPOSITORY_URL}/releases`} className="mt-3 inline-block text-sm font-medium underline decoration-current/40 underline-offset-4 hover:text-accent">
        {d.desktop.allReleases}
      </a>
    </div>
  );
}

function Cli() {
  const d = useDownloadStrings();
  const [copied, setCopied] = useState(false);
  const [pm, setPm] = useState<Manager>("npm");
  const cmd = MANAGERS.find((m) => m.id === pm)!.cmd;
  const copy = async () => {
    await navigator.clipboard.writeText(cmd);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="bg-card p-6 sm:p-8">
      <Tabs label={d.cli.h} group="pm" value={pm} onChange={(v) => { setPm(v); setCopied(false); }} items={MANAGERS.map((m) => ({ id: m.id, name: m.name, logo: m.logo }))} />
      <div className="mt-4 flex items-center justify-between gap-4 bg-ink p-5 pl-6 text-paper">
        <code className="min-w-0 break-all font-mono text-[0.9375rem]"><span className="select-none text-dot">$ </span>{cmd}</code>
        <button type="button" onClick={() => void copy()} className="shrink-0 bg-paper/10 px-4 py-2 text-sm font-semibold transition-colors hover:bg-paper/20" aria-live="polite">
          {copied ? d.cli.copied : d.cli.copy}
        </button>
      </div>
      <p className="mt-4 text-sm text-muted">
        {d.cli.requires}{" "}
        <a href={DOWNLOADS.cli.url} className="font-medium text-ink underline decoration-current/40 underline-offset-4 hover:text-accent">{d.cli.npm}</a>
      </p>
    </div>
  );
}

type Browser = (typeof BROWSERS)[number];
type Phone = "ios" | "android";

/* which Chromium browser and which phone the visitor is on; nothing for Firefox, Safari or the first render */
function useClient() {
  const [client, setClient] = useState<{ browser: Browser | null; phone: Phone | null }>({ browser: null, phone: null });
  useEffect(() => {
    const ua = navigator.userAgent;
    const phone: Phone | null = /Android/i.test(ua) ? "android" : /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "ios" : null;
    const arc = getComputedStyle(document.documentElement).getPropertyValue("--arc-palette-title").trim() !== "";
    const id =
      phone ? null
      : "brave" in navigator ? "brave"
      : /Edg\//.test(ua) ? "edge"
      : /OPR\//.test(ua) ? "opera"
      : /Vivaldi/.test(ua) ? "vivaldi"
      : arc ? "arc"
      : /Chrome\//.test(ua) && !/Firefox|FxiOS/.test(ua) ? "chrome"
      : null;
    setClient({ browser: BROWSERS.find((b) => b.logo === id) ?? null, phone });
  }, []);
  return client;
}

/* a quiet row under the hero card's main button */
function Also({ href, logo, title, meta }: { href: string; logo: React.ReactNode; title: string; meta: string }) {
  return (
    <motion.a href={href} initial="rest" animate="rest" whileHover="hover" className="group flex items-center gap-4 border-t border-ink/10 py-4 no-underline transition-colors hover:text-accent">
      <span className="flex size-10 shrink-0 items-center justify-center bg-paper/60">{logo}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium">{title}</span>
        <span className="font-mono text-[0.75rem] text-muted">{meta}</span>
      </span>
      <Arrow />
    </motion.a>
  );
}

const PhoneLogos = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" className="text-muted">
    <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
    <path d="M11 18.5h2" />
  </svg>
);

/* the hero's card: the installer for the system the visitor is on, then the extension for their browser and the phone app */
function ForYou() {
  const ui = useUi();
  const d = useDownloadStrings();
  const file = useDesktopFile();
  const latest = useLatest();
  const { browser, phone } = useClient();
  const f = DESKTOP_FILES[file];

  if (phone) {
    const name = phone === "ios" ? d.mobile.ios : d.mobile.android;
    return (
      <motion.div className="bg-card p-6 sm:p-8" {...enter(0.35)}>
        <span className="font-mono text-sm text-accent">{d.forYou}</span>
        <p className="mt-4 flex items-center gap-4 font-display text-[2rem] font-semibold leading-none tracking-[-0.03em]">
          <Logo src={phone === "ios" ? "/brands/apple.svg" : "/brands/android.svg"} size={36} />{name}
        </p>
        <span className="mt-8 flex min-h-16 items-end justify-between gap-4 bg-paper-2 p-4 font-medium">{d.also.mobile}<span className="text-sm text-muted">{ui.common.comingSoon}</span></span>
        <p className="mt-4 text-sm text-muted">{d.also.phoneNote}</p>
        <div className="mt-4">
          <Also href="#desktop" logo={<Logo src={OS_LOGO.windows} size={20} />} title={d.also.desktop} meta={d.also.desktopMeta} />
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div className="bg-card p-6 sm:p-8" {...enter(0.35)}>
      <span className="font-mono text-sm text-accent">{d.forYou}</span>
      <p className="mt-4 flex items-center gap-4 font-display text-[2rem] font-semibold leading-none tracking-[-0.03em]"><Logo src={OS_LOGO[f.os]} size={40} />{OS_NAME[f.os]}</p>
      <div className="mt-8 flex"><Sq href={urlFor(latest, file)} solid>{fmt(d.downloadFor, { os: OS_NAME[f.os] })}</Sq></div>
      <p className="mt-4 font-mono text-[0.8125rem] text-muted">{d.desktop.files[file]} · {fmt(d.version, { v: latest.version })}</p>
      <div className="mt-6">
        {browser && (
          <Also href={DOWNLOADS["browser-extension"].url} logo={<Logo src={`/brands/${browser.logo}.svg`} size={22} />} title={fmt(d.also.extension, { browser: browser.name })} meta={d.also.extensionMeta} />
        )}
        <Also href="#mobile" logo={<PhoneLogos />} title={d.also.mobile} meta={`${d.also.mobileMeta} · ${ui.common.comingSoon}`} />
      </div>
    </motion.div>
  );
}

export default function DownloadPage() {
  const ui = useUi();
  const d = useDownloadStrings();
  const lp = useLp();
  const crumbs = [
    { name: ui.common.home, path: lp("/") },
    { name: d.crumb, path: lp("/download") },
  ];
  const jumps = [
    ["extension", d.jump.extension],
    ["desktop", d.jump.desktop],
    ["mobile", d.jump.mobile],
    ["cli", d.jump.cli],
  ] as const;

  return (
    <PageLayout links={siteLangLinks("/download")}>
      <Seo title={d.metaTitle} description={d.metaDescription} path={lp("/download")} alternates={siteAlternates("/download")} crumbs={crumbs} />

      <section className="relative bg-paper pt-32 pb-16 lg:pt-40 lg:pb-20">
        <div className={`${container} grid items-end gap-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`}>
          <div>
            <nav aria-label={ui.common.breadcrumb}>
              <ol className="m-0 flex list-none items-center gap-2 p-0 text-sm text-muted">
                <li><a href={crumbs[0].path} className="no-underline hover:text-ink">{crumbs[0].name}</a></li>
                <li aria-hidden="true">/</li>
                <li aria-current="page" className="text-ink">{d.crumb}</li>
              </ol>
            </nav>
            <Lines as="h1" onLoad delay={0.05} className="mt-6 max-w-[14ch] text-[clamp(2.75rem,5.4vw+0.5rem,6rem)] font-medium leading-[0.98] tracking-[-0.04em]" lines={[d.h1]} />
            <motion.p className="mt-8 max-w-[44ch] text-[1.25rem] leading-[1.5] text-muted" {...enter(0.3)}>{d.lead}</motion.p>
          </div>
          <ForYou />
        </div>
        <motion.nav aria-label={d.crumb} className={`${container} mt-14 grid grid-cols-2 gap-3 sm:grid-cols-4`} {...enter(0.45)}>
          {jumps.map(([id, label]) => (
            <motion.a
              key={id}
              href={`#${id}`}
              initial="rest"
              animate="rest"
              whileHover="hover"
              className="flex min-h-16 items-end justify-between gap-4 bg-paper-2 p-4 font-medium no-underline transition-colors hover:bg-paper-3"
            >
              {label}
              <span className="rotate-90"><Arrow /></span>
            </motion.a>
          ))}
        </motion.nav>
      </section>

      <Block id="extension" title={d.extension.h} text={d.extension.p}>
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3">
          {BROWSERS.map((b) => (
            <li key={b.logo}>
              <motion.a
                href={DOWNLOADS["browser-extension"].url}
                initial="rest"
                animate="rest"
                whileHover="hover"
                whileTap={{ scale: 0.98 }}
                className="flex min-h-32 flex-col justify-between gap-6 bg-card p-5 no-underline transition-[box-shadow,translate] duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-14px_oklch(15%_0.01_286/0.35)]"
              >
                <span className="flex items-start justify-between">
                  <Logo src={`/brands/${b.logo}.svg`} size={40} />
                  <Arrow />
                </span>
                <span className="text-[1.0625rem] font-medium">{b.name}</span>
              </motion.a>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-sm text-muted">{d.extension.opera}</p>
      </Block>

      <Block id="desktop" title={d.desktop.h} text={d.desktop.p}>
        <Desktop />
      </Block>

      <Block id="mobile" title={d.mobile.h} text={d.mobile.p}>
        <div className="grid gap-3 sm:grid-cols-2">
          {[d.mobile.ios, d.mobile.android].map((name) => (
            <div key={name} className="flex min-h-28 flex-col justify-between bg-paper-2 p-5">
              <span className="text-[1.125rem] font-medium">{name}</span>
              <span className="font-mono text-[0.8125rem] text-muted">{ui.common.comingSoon}</span>
            </div>
          ))}
        </div>
      </Block>

      <Block id="cli" title={d.cli.h} text={d.cli.p}>
        <Cli />
      </Block>

      <section className="relative py-16">
        <Rule className="h-px bg-ink/15" />
        <div className={container}>
          <a href={REPOSITORY_URL} className="inline-flex items-center gap-3 text-[1.125rem] font-medium no-underline hover:text-accent">
            {d.source}
            <Arrow />
          </a>
        </div>
      </section>
    </PageLayout>
  );
}
