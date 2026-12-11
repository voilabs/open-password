import { VoiLabsBar } from "@/components/VoiLabsBar";
import {
  ArrowLeftRight,
  AtSign,
  BadgeCheck,
  CircleHelp,
  Code,
  Dices,
  Download,
  FileLock,
  Fingerprint,
  Gauge,
  GitBranch,
  Globe as GlobeIcon,
  HeartPulse,
  Import,
  Layers,
  Lock,
  type LucideIcon,
  Monitor,
  Newspaper,
  Puzzle,
  QrCode,
  Server,
  ServerOff,
  ShieldAlert,
  Smartphone,
  SquareTerminal,
  TabletSmartphone,
  TextCursorInput,
  WholeWord,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useEffect, useRef, useState } from "react";
import { GitHubStars } from "@/components/GitHubStars";
import { EYE, Halftone, KEY, PHONE, RACK, SHIELD } from "@/components/Halftone";
import { Arrow, EASE } from "@/components/Motion";
import { REPOSITORY_URL } from "@/content/downloads";
import {
  findLocale,
  hreflang,
  localeHome,
  SITE_LOCALES,
} from "@/content/locales";
import { type Art, pagePath } from "@/content/site";
import { fmt, type NavGroup, useI18n, useLp, useUi } from "@/lib/i18n";

export type NavTone = "light" | "dark" | "accent";

// colours while the bar is transparent over a hero; once scrolled or open it is always the light card
const OVER: Record<
  NavTone,
  { text: string; link: string; pill: string; ghost: string; cta: string }
> = {
  light: {
    text: "text-ink",
    link: "text-muted hover:text-ink",
    pill: "bg-ink/[0.07]",
    ghost: "hover:bg-ink/[0.07]",
    cta: "bg-accent text-accent-ink hover:bg-accent-hi",
  },
  dark: {
    text: "text-paper",
    link: "text-dot hover:text-paper",
    pill: "bg-paper/10",
    ghost: "hover:bg-paper/10",
    cta: "bg-accent text-accent-ink hover:bg-accent-hi",
  },
  accent: {
    text: "text-accent-ink",
    link: "text-accent-muted hover:text-accent-ink",
    pill: "bg-accent-ink/15",
    ghost: "hover:bg-accent-ink/15",
    cta: "bg-paper text-accent hover:bg-paper-2",
  },
};
const SOLID = OVER.light;

// size and place of each drawing inside the mega menu card; thin shapes (the key) need to be
// drawn much larger than the card, or their dots shrink to a pixel and vanish
const ART = {
  key: { dots: KEY, w: 620, h: 340, menu: "right-[-70%] !w-[175%]" },
  shield: { dots: SHIELD, w: 420, h: 500, menu: "right-[-8%] !w-[80%]" },
  rack: { dots: RACK, w: 440, h: 470, menu: "right-[-8%] !w-[85%]" },
  phone: { dots: PHONE, w: 320, h: 560, menu: "right-[6%] !w-[55%]" },
  eye: { dots: EYE, w: 680, h: 400, menu: "right-[-30%] !w-[130%]" },
} as const;

const GitHub = ({
  size = 18,
}: {
  size?: number;
  strokeWidth?: number;
  "aria-hidden"?: "true";
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.35 1.09 2.92.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
  </svg>
);

const Chevron = ({ open }: { open: boolean }) => (
  <motion.svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    animate={{ rotate: open ? 180 : 0 }}
    transition={{ duration: 0.25, ease: EASE }}
  >
    <path d="M6 9l6 6 6-6" />
  </motion.svg>
);

const Globe = () => (
  <svg
    width="17"
    height="17"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
  </svg>
);

export const Flag = ({
  code,
  className = "h-3.5 w-5",
}: {
  code: string;
  className?: string;
}) => (
  <img
    src={`/flags/${code}.svg`}
    alt=""
    width={20}
    height={14}
    loading="lazy"
    className={`shrink-0 rounded-[3px] object-cover shadow-[0_0_0_1px_oklch(15%_0.01_286/0.12)] ${className}`}
  />
);

/* where each language's version of the current page lives; a page passes its own map
   (a blog post links to its translation), everything else falls back to that language's home */
export type LangLinks = Partial<Record<string, string>>;
const hrefFor = (code: string, links?: LangLinks) =>
  links?.[code] ?? localeHome(code);

/* language picker beside Download: every language the extension speaks, with its flag and a filter */
function LangSwitch({
  ghost,
  locale,
  links,
}: {
  ghost: string;
  locale: string;
  links?: LangLinks;
}) {
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const cur = findLocale(locale) ?? SITE_LOCALES[0];
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) =>
      ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const needle = q.trim().toLowerCase();
  const list = SITE_LOCALES.filter(
    (l) =>
      !needle ||
      `${l.name} ${l.english} ${l.code}`.toLowerCase().includes(needle),
  );
  return (
    <div ref={ref} className="relative hidden sm:block">
      <motion.button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${ui.common.language}: ${cur.name}`}
        onClick={() => setOpen((o) => !o)}
        whileTap={{ scale: 0.96 }}
        className={`flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors ${ghost}`}
      >
        <Flag code={cur.flag} />
        <span className="uppercase">{cur.code.split("-")[0]}</span>
        <Chevron open={open} />
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="absolute top-full right-0 z-10 mt-2 w-[min(320px,calc(100vw-2rem))] origin-top-right rounded-2xl border border-ink/10 bg-card p-1.5 text-ink shadow-[0_16px_40px_-18px_oklch(15%_0.01_286/0.45)] rtl:right-auto rtl:left-0"
          >
            <label className="flex items-center gap-2 rounded-xl bg-paper-2 px-3 text-muted">
              <Globe />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={fmt(ui.common.languages, {
                  n: SITE_LOCALES.length,
                })}
                className="min-h-10 w-full bg-transparent text-sm text-ink outline-none placeholder:text-muted"
              />
            </label>
            <ul
              role="listbox"
              aria-label={ui.common.language}
              className="m-0 mt-1 max-h-[min(420px,60svh)] list-none overflow-y-auto overscroll-contain p-0"
            >
              {list.map((l) => (
                <li
                  key={l.code}
                  role="option"
                  aria-selected={l.code === locale}
                >
                  <a
                    href={hrefFor(l.code, links)}
                    hrefLang={hreflang(l.code)}
                    lang={hreflang(l.code)}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm no-underline transition-colors hover:bg-ink/[0.06]"
                  >
                    <Flag code={l.flag} />
                    <span
                      className="min-w-0 flex-1 truncate font-medium"
                      dir={l.dir}
                    >
                      {l.name}
                    </span>
                    {l.code === locale ? (
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="text-accent"
                        aria-hidden="true"
                      >
                        <path d="M5 12.5l4.5 4.5L19 7" />
                      </svg>
                    ) : (
                      <span className="text-xs text-muted">{l.english}</span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* one line icon per page, keyed by group and page slug; a page without one gets its group's */
const ICONS: Record<string, LucideIcon> = {
  "features/autofill": TextCursorInput,
  "features/passkeys": Fingerprint,
  "features/two-factor-authentication": BadgeCheck,
  "features/password-generator": Dices,
  "features/password-health": HeartPulse,
  "features/multiple-vaults": Layers,
  "features/import-export": ArrowLeftRight,
  "security/encryption": Lock,
  "security/serverless": ServerOff,
  "security/open-source": Code,
  "storage/browser": GlobeIcon,
  "storage/github-gitlab": GitBranch,
  "storage/webdav": Server,
  "storage/desktop": Monitor,
  "platforms/browser-extension": Puzzle,
  "platforms/android": Smartphone,
  "platforms/ios": TabletSmartphone,
  "platforms/desktop-app": Monitor,
  "platforms/cli": SquareTerminal,
  "tools/passphrase-generator": WholeWord,
  "tools/breached-password-checker": ShieldAlert,
  "tools/password-strength-checker": Gauge,
  "tools/totp-authenticator": QrCode,
  "tools/aes-encryptor": FileLock,
  "tools/username-generator": AtSign,
  migrate: Import,
};

/* migration guides show the product being left behind */
const LOGOS: Record<string, string> = {
  "migrate/bitwarden": "/brands/bitwarden.svg",
  "migrate/1password": "/brands/1password.svg",
  "migrate/lastpass": "/brands/lastpass.svg",
  "migrate/firefox": "/brands/firefox.svg",
  "migrate/proton-pass": "/brands/proton-pass.svg",
  "migrate/keepassxc": "/brands/keepassxc.svg",
  "migrate/chrome": "/brands/chrome.svg",
  "migrate/edge": "/brands/edge.svg",
};

const LogoTile = ({ src }: { src: string }) => (
  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ink/[0.05] transition-colors group-hover/item:bg-card">
    <img
      src={src}
      alt=""
      aria-hidden="true"
      width={18}
      height={18}
      className="size-[18px] object-contain"
    />
  </span>
);

/* the icon in its small tile, in the muted text colour */
const ItemIcon = ({
  icon: I,
}: {
  icon: React.ComponentType<{
    size?: number;
    strokeWidth?: number;
    "aria-hidden"?: "true";
  }>;
}) => (
  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ink/[0.05] text-muted transition-colors group-hover/item:bg-accent group-hover/item:text-accent-ink">
    <I size={16} strokeWidth={1.75} aria-hidden="true" />
  </span>
);

/* one entry of the bar: a title and the page groups it opens, side by side */
type Menu = {
  id: string;
  title: string;
  href: string;
  sections: NavGroup[];
  art: Art;
  more?: boolean;
};

/* a titled column of the mega menu: the group's name (its overview page), then its pages */
function MenuColumn({ g, wide }: { g: NavGroup; wide?: boolean }) {
  const lp = useLp();
  return (
    <div className="min-w-0">
      <a
        href={lp(pagePath(g.slug))}
        className="group flex items-center justify-between gap-2 border-b border-ink/10 px-3 pb-3 text-[0.8125rem] font-semibold text-muted no-underline transition-colors hover:text-ink"
      >
        {g.title}
        <span className="opacity-0 transition-opacity group-hover:opacity-100">
          <Arrow />
        </span>
      </a>
      <ul
        className={`m-0 mt-2 grid list-none gap-0.5 p-0 ${wide ? "grid-cols-2" : ""}`}
      >
        {g.items.map((it, i) => (
          <motion.li
            key={it.slug}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE, delay: 0.015 * i }}
          >
            <a
              href={lp(pagePath(g.slug, it.slug))}
              className="group/item flex items-center gap-3 rounded-xl px-3 py-2 no-underline transition-colors hover:bg-ink/[0.05]"
            >
              {LOGOS[`${g.slug}/${it.slug}`] ? (
                <LogoTile src={LOGOS[`${g.slug}/${it.slug}`]} />
              ) : (
                <ItemIcon
                  icon={
                    ICONS[`${g.slug}/${it.slug}`] ?? ICONS[g.slug] ?? Layers
                  }
                />
              )}
              <span className="min-w-0">
                <span className="block text-[0.9375rem] font-medium">
                  {it.title}
                </span>
                <span className="mt-0.5 line-clamp-1 text-[0.8125rem] text-muted">
                  {it.short}
                </span>
              </span>
            </a>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

/* the mega menu's body: one titled column per group, a column of plain links where asked, and the purple card */
function MegaPanel({ m }: { m: Menu }) {
  const ui = useUi();
  const lp = useLp();
  const a = ART[m.art];
  const more = [
    [lp("/blog"), ui.common.blog, Newspaper],
    [lp("/faq"), ui.common.faqLong, CircleHelp],
    [lp("/download"), ui.common.navDownloads, Download],
    [REPOSITORY_URL, "GitHub", GitHub],
  ] as const;
  const single = m.sections.length === 1;
  const cols = [
    ...m.sections.map(() => (single ? "minmax(0,2fr)" : "minmax(0,1fr)")),
    ...(m.more ? ["180px"] : []),
    "240px",
  ].join(" ");
  return (
    <div className="grid gap-6 p-2" style={{ gridTemplateColumns: cols }}>
      {m.sections.map((g) => (
        <MenuColumn key={g.slug} g={g} wide={single} />
      ))}
      {m.more && (
        <div>
          <p className="m-0 border-b border-ink/10 px-3 pb-3 text-[0.8125rem] font-semibold text-muted">
            {ui.common.navMore}
          </p>
          <ul className="m-0 mt-2 list-none p-0">
            {more.map(([href, label, icon]) => (
              <li key={label}>
                <a
                  href={href}
                  className="group/item flex items-center gap-3 rounded-xl px-3 py-2 text-[0.9375rem] font-medium no-underline transition-colors hover:bg-ink/[0.05]"
                >
                  <ItemIcon icon={icon} />
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <a
        href={lp("/download")}
        className="group relative flex min-h-[260px] flex-col justify-between self-start overflow-clip rounded-xl bg-accent p-5 text-accent-ink no-underline"
      >
        <Halftone
          dots={a.dots}
          w={a.w}
          h={a.h}
          tone="accent"
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 opacity-80 ${a.menu}`}
        />
        <span className="relative text-sm text-accent-muted">
          {ui.common.freeOpen}
        </span>
        <span className="relative flex items-center justify-between font-display text-[1.375rem] font-semibold">
          {ui.common.download} <Arrow />
        </span>
      </a>
    </div>
  );
}

/* one bar for the whole page, on the same container as the hero.
   over the hero it is bare; scrolling, opening a mega menu or the phone menu brings the card in */
export function SiteNav({
  tone = "light",
  locale: propLocale,
  links,
}: {
  tone?: NavTone;
  locale?: string;
  links?: LangLinks;
}) {
  const { locale: ctxLocale, ui, nav } = useI18n();
  const lp = useLp();
  const locale = propLocale ?? ctxLocale;
  const group = (slug: string) => nav.find((g) => g.slug === slug);
  const pick = (...slugs: string[]) =>
    slugs.map(group).filter((g): g is NavGroup => Boolean(g));
  // three entries instead of one per group: the product, where it runs, and everything around it
  const menus: Menu[] = [
    {
      id: "product",
      title: ui.common.navProduct,
      href: lp(pagePath("features")),
      sections: pick("features", "security", "storage"),
      art: "key",
    },
    {
      id: "platforms",
      title: group("platforms")?.title ?? "",
      href: lp(pagePath("platforms")),
      sections: pick("platforms"),
      art: "phone",
    },
    {
      id: "resources",
      title: ui.common.navResources,
      href: lp(pagePath("tools")),
      sections: pick("tools", "migrate"),
      art: "eye",
      more: true,
    },
  ];
  const home = localeHome(locale);

  const [scrolled, setScrolled] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [mobileGroup, setMobileGroup] = useState<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // the VoiLabs bar (49px) sits above the page; the floating header rides
  // below it and settles at 16px once the bar has scrolled away
  const [top, setTop] = useState(61);

  // a plain scroll listener: it reacts at once, whatever the frame loop is doing
  useEffect(() => {
    const on = () => {
      setScrolled(window.scrollY > 24);
      setTop(Math.max(16, 61 - window.scrollY));
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  // Escape closes whatever is open; growing past the phone layout closes the phone menu
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      setMenu(null);
    };
    const mq = window.matchMedia("(min-width: 64rem)");
    const wide = () => mq.matches && setOpen(false);
    window.addEventListener("keydown", key);
    mq.addEventListener("change", wide);
    return () => {
      window.removeEventListener("keydown", key);
      mq.removeEventListener("change", wide);
    };
  }, []);

  // a short delay before closing, so moving from the item down into the panel does not drop it
  const openMenu = (g: string) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setMenu(g);
  };
  const closeSoon = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setMenu(null), 140);
  };

  const solid = scrolled || open || menu !== null;
  const c = solid ? SOLID : OVER[tone];
  const current = menus.find((m) => m.id === menu);

  // a plain link, no menu: it sits between the product menus and Resources
  const downloadsLink = (
    <a
      href={lp("/download")}
      onPointerEnter={() => {
        setHover("download");
        closeSoon();
      }}
      onFocus={() => {
        setHover("download");
        setMenu(null);
      }}
      className={`relative rounded-xl px-4 py-2.5 text-sm font-medium no-underline transition-colors ${c.link}`}
    >
      {hover === "download" && (
        <motion.span
          layoutId="site-nav-hover"
          className={`absolute inset-0 rounded-xl ${c.pill}`}
          transition={{ type: "spring", stiffness: 500, damping: 40 }}
        />
      )}
      <span className="relative">{ui.common.navDownloads}</span>
    </a>
  );

  return (
    <>
      <VoiLabsBar current="open-password" locale={locale} />
      <motion.header
        className="pointer-events-none fixed inset-x-0 z-50"
        style={{ top }}
        initial={{ y: -24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.6, ease: EASE }}
      >
        <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-16">
          {/* -mx-3/px-3: the card reaches 12px past the container, the content stays on its edge */}
          <div
            className={`pointer-events-auto relative -mx-3 flex items-center justify-between gap-6 px-3 py-2 ${c.text}`}
            onPointerLeave={closeSoon}
            onPointerEnter={() =>
              closeTimer.current && clearTimeout(closeTimer.current)
            }
          >
            <motion.span
              aria-hidden="true"
              className="absolute inset-0 rounded-2xl border border-ink/10 bg-card/95 shadow-[0_16px_40px_-18px_oklch(15%_0.01_286/0.45)] backdrop-blur-xl"
              initial={false}
              animate={{ opacity: solid ? 1 : 0, scale: solid ? 1 : 0.985 }}
              transition={{ duration: 0.3, ease: EASE }}
            />

            {/* Product lockup. The VoiLabs family bar sits above the page. */}
            <div className="relative flex items-center gap-2.5">
              <a
                href={home}
                tabIndex={-1}
                aria-hidden="true"
                className="shrink-0 rounded-xl no-underline"
              >
                <img
                  src="/logo.png"
                  alt=""
                  width={40}
                  height={40}
                  className="size-10 rounded-[11px]"
                />
              </a>
              <a
                href={home}
                className="font-display text-[1.125rem] leading-none font-semibold tracking-[-0.022em] whitespace-nowrap no-underline sm:text-[1.25rem]"
              >
                Open Password
              </a>
            </div>

            <nav
              className="relative hidden items-center lg:flex"
              aria-label={ui.common.mainMenu}
              onPointerLeave={() => setHover(null)}
            >
              {menus.map((m, i) => (
                <Fragment key={m.id}>
                  {i === menus.length - 1 && downloadsLink}
                  <a
                    href={m.href}
                    aria-haspopup="true"
                    aria-expanded={menu === m.id}
                    onPointerEnter={() => {
                      setHover(m.id);
                      openMenu(m.id);
                    }}
                    onFocus={() => {
                      setHover(m.id);
                      openMenu(m.id);
                    }}
                    className={`relative flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium no-underline transition-colors ${c.link}`}
                  >
                    {hover === m.id && (
                      <motion.span
                        layoutId="site-nav-hover"
                        className={`absolute inset-0 rounded-xl ${c.pill}`}
                        transition={{
                          type: "spring",
                          stiffness: 500,
                          damping: 40,
                        }}
                      />
                    )}
                    <span className="relative">{m.title}</span>
                    <span className="relative">
                      <Chevron open={menu === m.id} />
                    </span>
                  </a>
                </Fragment>
              ))}
            </nav>

            <div className="relative flex items-center gap-1.5">
              <motion.a
                href={REPOSITORY_URL}
                whileTap={{ scale: 0.95 }}
                aria-label="GitHub"
                className={`hidden h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-3 no-underline transition-colors sm:flex ${c.ghost}`}
              >
                <GitHub />
                <GitHubStars locale={locale} />
              </motion.a>
              <LangSwitch ghost={c.ghost} locale={locale} links={links} />
              <motion.a
                href={lp("/download")}
                initial="rest"
                animate="rest"
                whileHover="hover"
                whileTap={{ scale: 0.97 }}
                className={`flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold no-underline transition-colors sm:px-5 ${c.cta}`}
              >
                {ui.common.downloadShort}
                <span className="hidden sm:inline">
                  <Arrow />
                </span>
              </motion.a>
              {/* phone menu toggle: two bars that cross into an X */}
              <motion.button
                type="button"
                aria-label={open ? ui.common.closeMenu : ui.common.openMenu}
                aria-expanded={open}
                aria-controls="site-nav-menu"
                onClick={() => setOpen((o) => !o)}
                whileTap={{ scale: 0.95 }}
                className={`relative grid size-11 place-items-center rounded-xl transition-colors lg:hidden ${c.ghost}`}
              >
                <motion.span
                  className="absolute h-[2px] w-5 rounded-full bg-current"
                  animate={open ? { rotate: 45, y: 0 } : { rotate: 0, y: -4 }}
                  transition={{ duration: 0.25, ease: EASE }}
                />
                <motion.span
                  className="absolute h-[2px] w-5 rounded-full bg-current"
                  animate={open ? { rotate: -45, y: 0 } : { rotate: 0, y: 4 }}
                  transition={{ duration: 0.25, ease: EASE }}
                />
              </motion.button>
            </div>

            {/* desktop mega menu */}
            <AnimatePresence>
              {current && (
                <motion.div
                  key="mega"
                  initial={{ opacity: 0, y: -8, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.985 }}
                  transition={{ duration: 0.22, ease: EASE }}
                  className="absolute inset-x-0 top-full hidden origin-top pt-2 text-ink lg:block"
                >
                  <div className="rounded-2xl border border-ink/10 bg-card p-3 shadow-[0_24px_60px_-24px_oklch(15%_0.01_286/0.5)]">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={current.id}
                        initial={{ opacity: 0, x: 8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -8 }}
                        transition={{ duration: 0.16, ease: EASE }}
                      >
                        <MegaPanel m={current} />
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* phone menu: each group folds open to show its pages */}
            <AnimatePresence>
              {open && (
                <motion.nav
                  id="site-nav-menu"
                  aria-label={ui.common.mobileMenu}
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: 0.22, ease: EASE }}
                  className="absolute inset-x-0 top-full mt-2 max-h-[calc(100svh-7rem)] origin-top overflow-y-auto rounded-2xl border border-ink/10 bg-card p-2 text-ink shadow-[0_16px_40px_-18px_oklch(15%_0.01_286/0.45)] lg:hidden"
                >
                  {menus
                    .flatMap((m) => [
                      menus.length > 1 && m.sections.length > 1 ? (
                        <p
                          key={m.id}
                          className="m-0 px-4 pt-4 pb-1 text-[0.8125rem] font-semibold text-muted"
                        >
                          {m.title}
                        </p>
                      ) : null,
                      ...m.sections.map((g) => ({
                        g,
                        key: `${m.id}-${g.slug}`,
                      })),
                    ])
                    .map((entry) => {
                      if (!entry || !("g" in entry)) return entry;
                      const { g } = entry;
                      const isOpen = mobileGroup === g.slug;
                      return (
                        <div key={entry.key}>
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() =>
                              setMobileGroup(isOpen ? null : g.slug)
                            }
                            className="flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left text-[1.0625rem] font-medium transition-colors hover:bg-ink/[0.06]"
                          >
                            {g.title}
                            <Chevron open={isOpen} />
                          </button>
                          <AnimatePresence initial={false}>
                            {isOpen && (
                              <motion.ul
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.28, ease: EASE }}
                                className="m-0 list-none overflow-hidden p-0 pl-3"
                              >
                                <li>
                                  <a
                                    href={lp(pagePath(g.slug))}
                                    onClick={() => setOpen(false)}
                                    className="block rounded-xl px-4 py-2.5 text-sm font-semibold text-accent no-underline"
                                  >
                                    {ui.common.seeAll}
                                  </a>
                                </li>
                                {g.items.map((it) => (
                                  <li key={it.slug}>
                                    <a
                                      href={lp(pagePath(g.slug, it.slug))}
                                      onClick={() => setOpen(false)}
                                      className="block rounded-xl px-4 py-2.5 text-[0.9375rem] text-muted no-underline transition-colors hover:bg-ink/[0.06] hover:text-ink"
                                    >
                                      {it.title}
                                    </a>
                                  </li>
                                ))}
                              </motion.ul>
                            )}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  <div className="mt-1 border-t border-ink/10 px-2 pt-3 pb-2">
                    <span className="flex items-center gap-2 px-2 text-sm font-medium">
                      <Globe /> {ui.common.language}
                    </span>
                    <ul className="m-0 mt-2 flex list-none gap-2 overflow-x-auto p-0 pb-1">
                      {SITE_LOCALES.map((l) => (
                        <li key={l.code} className="shrink-0">
                          <a
                            href={hrefFor(l.code, links)}
                            hrefLang={hreflang(l.code)}
                            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm no-underline ${l.code === locale ? "bg-accent font-semibold text-accent-ink" : "bg-ink/[0.06]"}`}
                          >
                            <Flag code={l.flag} />
                            {l.name}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {[
                    [lp("/download"), ui.common.navDownloads],
                    [lp("/blog"), ui.common.blog],
                    [lp("/faq"), ui.common.faqAbbr],
                    [REPOSITORY_URL, "GitHub"],
                  ].map(([href, label]) => (
                    <a
                      key={label}
                      href={href}
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-between rounded-xl px-4 py-3.5 text-[1.0625rem] font-medium no-underline transition-colors hover:bg-ink/[0.06]"
                    >
                      {label}
                      <Arrow />
                    </a>
                  ))}
                </motion.nav>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.header>
    </>
  );
}
