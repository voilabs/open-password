import { Check, ListChecks, Minus, Tag, X } from "lucide-react";
import { motion } from "motion/react";
import { Arrow, EASE, Lines, Reveal, Rule, Sq } from "@/components/Motion";
import { container, type Crumb, Crumbs } from "@/components/PageParts";
import { type Item, pagePath } from "@/content/site";
import { useLp, useUi } from "@/lib/i18n";

/* what each source's export carries into Open Password. Checked against the importer
   (shared-core/transfer.ts): these are facts about file formats, not translations */
type Move = "yes" | "no" | "tags" | "fields" | "none";
type Source = { name: string; logo: string; formats: string[]; file?: string; moves: Record<"logins" | "notes" | "totp" | "folders" | "passkeys" | "cards", Move> };

export const SOURCES: Record<string, Source> = {
  bitwarden: { name: "Bitwarden", logo: "/brands/bitwarden.svg", formats: ["JSON", "CSV"], moves: { logins: "yes", notes: "yes", totp: "yes", folders: "tags", passkeys: "yes", cards: "fields" } },
  "1password": { name: "1Password", logo: "/brands/1password.svg", formats: ["1PUX", "CSV"], moves: { logins: "yes", notes: "yes", totp: "yes", folders: "tags", passkeys: "no", cards: "fields" } },
  lastpass: { name: "LastPass", logo: "/brands/lastpass.svg", formats: ["CSV"], moves: { logins: "yes", notes: "yes", totp: "yes", folders: "tags", passkeys: "no", cards: "fields" } },
  "proton-pass": { name: "Proton Pass", logo: "/brands/proton-pass.svg", formats: ["ZIP", "JSON", "CSV"], moves: { logins: "yes", notes: "yes", totp: "yes", folders: "tags", passkeys: "yes", cards: "fields" } },
  keepassxc: { name: "KeePassXC", logo: "/brands/keepassxc.svg", formats: ["XML", "PASSKEY"], moves: { logins: "yes", notes: "yes", totp: "yes", folders: "tags", passkeys: "yes", cards: "none" } },
  chrome: { name: "Google Chrome", logo: "/brands/chrome.svg", formats: ["CSV"], file: "Chrome Passwords.csv", moves: { logins: "yes", notes: "yes", totp: "none", folders: "none", passkeys: "no", cards: "no" } },
  edge: { name: "Microsoft Edge", logo: "/brands/edge.svg", formats: ["CSV"], file: "Microsoft Edge Passwords.csv", moves: { logins: "yes", notes: "yes", totp: "none", folders: "none", passkeys: "no", cards: "no" } },
  firefox: { name: "Firefox", logo: "/brands/firefox.svg", formats: ["CSV"], file: "logins.csv", moves: { logins: "yes", notes: "none", totp: "none", folders: "none", passkeys: "no", cards: "none" } },
};

const enter = (delay: number) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, ease: EASE, delay } });

// eslint-disable-next-line @next/next/no-img-element
const Img = ({ src, size }: { src: string; size: number }) => <img src={src} alt="" aria-hidden="true" width={size} height={size} className="object-contain" style={{ width: size, height: size }} />;

const Chip = ({ children }: { children: React.ReactNode }) => <span className="bg-paper-2 px-2.5 py-1 font-mono text-[0.75rem]">{children}</span>;

/* the source's tile, a line of dots travelling across, and Open Password's tile */
function Transfer({ s, labels }: { s: Source; labels: Record<string, string> }) {
  const tile = "flex size-20 items-center justify-center bg-card shadow-[0_10px_30px_-16px_oklch(15%_0.01_286/0.35)] lg:size-24";
  return (
    <motion.div className="bg-card p-6 sm:p-8" {...enter(0.35)}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col items-center gap-3">
          <span className={`${tile} bg-paper/60`}><Img src={s.logo} size={44} /></span>
          <span className="font-mono text-[0.75rem] text-muted">{labels.from}</span>
        </div>
        <div className="relative h-px flex-1 overflow-hidden bg-[repeating-linear-gradient(90deg,oklch(15%_0.01_286/0.25)_0_4px,transparent_4px_10px)]" aria-hidden="true">
          <motion.span
            className="absolute top-1/2 left-0 size-2 -translate-y-1/2 rounded-full bg-accent"
            animate={{ left: ["0%", "100%"], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut", times: [0, 0.15, 0.85, 1] }}
          />
        </div>
        <div className="flex flex-col items-center gap-3">
          <span className={`${tile} bg-accent`}><img src="/logo.png" alt="" aria-hidden="true" width={52} height={52} className="size-13 rounded-[14px]" /></span>
          <span className="font-mono text-[0.75rem] text-muted">{labels.to}</span>
        </div>
      </div>
      <dl className="m-0 mt-8 grid gap-4 border-t border-ink/10 pt-6 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted">{labels.format}</dt>
          <dd className="m-0 mt-2 flex flex-wrap gap-2">{s.formats.map((f) => <Chip key={f}>{f}</Chip>)}</dd>
        </div>
        {s.file && (
          <div>
            <dt className="text-sm text-muted">{labels.file}</dt>
            <dd className="m-0 mt-2 font-mono text-[0.8125rem]">{s.file}</dd>
          </div>
        )}
      </dl>
    </motion.div>
  );
}

/* a migration page's head: words on the left, the move itself drawn on the right */
export function MigrateHero({ slug, crumbs, h1, lead, labels }: { slug: string; crumbs: Crumb[]; h1: string; lead: string; labels: Record<string, string> }) {
  const ui = useUi();
  const lp = useLp();
  const s = SOURCES[slug];
  return (
    <section className="relative bg-paper pt-32 pb-16 lg:pt-40 lg:pb-24">
      <div className={`${container} grid items-center gap-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`}>
        <div>
          <Crumbs crumbs={crumbs} tone="light" />
          <Lines as="h1" onLoad delay={0.05} className="mt-6 max-w-[16ch] text-[clamp(2.75rem,5vw+0.5rem,5.5rem)] font-medium leading-[0.98] tracking-[-0.04em]" lines={[h1]} />
          <motion.p className="mt-8 max-w-[46ch] text-[1.25rem] leading-[1.5] text-muted" {...enter(0.3)}>{lead}</motion.p>
          <motion.div className="mt-10 flex max-w-[460px] flex-col gap-3 sm:flex-row" {...enter(0.4)}>
            <Sq href={lp("/download")} solid>{ui.common.download}</Sq>
            <Sq href="#steps">{labels.steps}</Sq>
          </motion.div>
        </div>
        {s && <Transfer s={s} labels={labels} />}
      </div>
    </section>
  );
}

const MARK: Record<Move, { icon: typeof Check; tone: string }> = {
  yes: { icon: Check, tone: "bg-accent text-accent-ink" },
  tags: { icon: Tag, tone: "bg-accent/15 text-accent" },
  fields: { icon: ListChecks, tone: "bg-accent/15 text-accent" },
  no: { icon: X, tone: "bg-ink/[0.07] text-muted" },
  none: { icon: Minus, tone: "bg-ink/[0.04] text-muted/70" },
};

/* what comes over and what stays behind, one row per kind of data */
export function MovesTable({ slug, labels }: { slug: string; labels: Record<string, string> }) {
  const s = SOURCES[slug];
  if (!s) return null;
  const rows = Object.entries(s.moves) as [keyof Source["moves"], Move][];
  return (
    <section className="relative py-16 lg:py-24">
      <Rule className="h-px bg-ink/15" />
      <div className={`${container} grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]`}>
        <Lines className="max-w-[12ch] text-[clamp(2.25rem,3.6vw+0.5rem,4rem)] font-medium leading-none tracking-[-0.035em]" lines={[labels.what]} />
        <Reveal delay={0.1}>
          <ul className="m-0 grid list-none gap-px overflow-hidden bg-ink/10 p-0 sm:grid-cols-2">
            {rows.map(([k, v]) => {
              const M = MARK[v];
              return (
                <li key={k} className="flex items-center gap-4 bg-card p-5">
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${M.tone}`}><M.icon size={16} strokeWidth={2.25} aria-hidden="true" /></span>
                  <span className="flex flex-col gap-0.5">
                    <span className="font-medium">{labels[k]}</span>
                    <span className="text-sm text-muted">{labels[v]}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

/* every guide as a card with its product's logo */
export function MigrateGrid({ items, title, labels }: { items: Item[]; title?: string; labels: Record<string, string> }) {
  const lp = useLp();
  return (
    <section className="relative py-16 lg:py-24">
      <Rule className="h-px bg-ink/15" />
      <div className={container}>
        {title && <Lines className="mb-10 max-w-[18ch] text-[clamp(2rem,3vw+0.5rem,3.25rem)] font-medium leading-none tracking-[-0.035em]" lines={[title]} />}
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((it, i) => {
            const s = SOURCES[it.slug];
            return (
              <Reveal as="li" key={it.slug} delay={0.04 * i}>
                <motion.a
                  href={lp(pagePath("migrate", it.slug))}
                  initial="rest"
                  animate="rest"
                  whileHover="hover"
                  className="flex h-full min-h-48 flex-col justify-between gap-8 bg-card p-6 no-underline transition-[box-shadow,translate] duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-14px_oklch(15%_0.01_286/0.35)]"
                >
                  <span className="flex items-start justify-between">
                    <span className="flex size-14 items-center justify-center bg-paper/60">{s && <Img src={s.logo} size={30} />}</span>
                    <Arrow />
                  </span>
                  <span className="flex flex-col gap-2">
                    <span className="text-[1.25rem] font-medium">{s?.name ?? it.title}</span>
                    <span className="text-sm text-muted">{it.short}</span>
                    {s && <span className="mt-1 flex gap-2">{s.formats.map((f) => <Chip key={f}>{f}</Chip>)}</span>}
                  </span>
                </motion.a>
              </Reveal>
            );
          })}
        </ul>
        {!title && <p className="sr-only">{labels.choose}</p>}
      </div>
    </section>
  );
}
