import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { FaqList } from "@/components/FaqList";
import { EASE, Lines, Reveal, Rule } from "@/components/Motion";
import { fmt, useUi } from "@/lib/i18n";

const container = "mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-16";
const sectionTitle = "max-w-[13ch] text-[clamp(2.5rem,4.2vw+0.5rem,4.75rem)] font-medium leading-none tracking-[-0.035em]";
const lead = "mt-6 max-w-[40ch] text-[clamp(1.125rem,0.35vw+1rem,1.375rem)] leading-[1.45] text-muted";

const Lock = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4.5" y="11" width="15" height="10" rx="2.5" />
    <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
  </svg>
);
const Check = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7" />
  </svg>
);

/* ---------- autofill, shown working ---------- */

const DOTS = 14;
type Step = "idle" | "open" | "filling" | "done";

export function AutofillDemo() {
  const { autofill: af } = useUi();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.5 });
  const reduce = useReducedMotion();
  const [step, setStep] = useState<Step>("idle");
  const [typed, setTyped] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clear = () => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  };

  const play = useCallback(() => {
    clear();
    const total = af.account.length + DOTS;
    if (reduce) {
      setStep("done");
      setTyped(total);
      return;
    }
    setTyped(0);
    setStep("open");
    const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
    at(900, () => setStep("filling"));
    for (let i = 1; i <= total; i++) at(900 + i * 34, () => setTyped(i));
    at(900 + total * 34 + 250, () => setStep("done"));
  }, [reduce, af.account.length]);

  useEffect(() => {
    if (seen) play();
    return clear;
  }, [seen, play]);

  const email = af.account.slice(0, Math.min(typed, af.account.length));
  const dots = "•".repeat(Math.max(0, typed - af.account.length));

  return (
    <section className="relative py-20 lg:py-30" id="autofill">
      <Rule className="h-px bg-ink/15" />
      <div className={`${container} grid items-center gap-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-24`}>
        <div>
          <Lines className={sectionTitle} lines={af.lines} />
          <Reveal as="p" className={lead} delay={0.15}>
            {af.lead}
          </Reveal>
          <Reveal delay={0.25} className="mt-10">
            <motion.button
              type="button"
              onClick={play}
              whileTap={{ scale: 0.97 }}
              className="inline-flex min-h-[46px] items-center px-6 text-sm font-semibold text-accent ring-1 ring-accent ring-inset transition-colors hover:bg-accent hover:text-accent-ink"
            >
              {af.replay}
            </motion.button>
          </Reveal>
        </div>

        <div ref={ref} className="relative min-h-[440px] lg:min-h-[480px]">
          {/* the site's own login form */}
          <div className="relative w-full max-w-[420px] bg-paper-2 p-8">
            <p className="font-display text-[1.5625rem] font-semibold tracking-[-0.022em]">{af.formTitle}</p>
            <label className="mt-6 block text-sm text-muted" htmlFor="af-email">{af.email}</label>
            <div
              id="af-email"
              className={`mt-1 flex h-12 items-center bg-paper px-4 ring-inset transition-shadow ${step === "open" ? "ring-2 ring-accent" : "ring-1 ring-dot/40"}`}
            >
              {email}
              {step === "filling" && typed < af.account.length && <span className="ml-px h-5 w-0.5 bg-accent" />}
            </div>
            <label className="mt-4 block text-sm text-muted" htmlFor="af-pass">{af.password}</label>
            <div id="af-pass" className="mt-1 flex h-12 items-center bg-paper px-4 font-mono tracking-[0.12em] ring-1 ring-dot/40 ring-inset">
              {dots}
            </div>
            <motion.div
              layout
              className={`mt-6 flex h-12 items-center justify-center gap-2 font-semibold transition-colors ${
                step === "done" ? "bg-accent text-accent-ink" : "bg-ink text-paper"
              }`}
            >
              {step === "done" ? (
                <>
                  <Check /> {af.signedIn}
                </>
              ) : (
                af.signIn
              )}
            </motion.div>
          </div>

          {/* the Open Password card, anchored under the email field */}
          <AnimatePresence>
            {step !== "idle" && (
              <motion.div
                key="card"
                initial={{ opacity: 0, y: 10, scale: 0.97 }}
                animate={{ opacity: step === "done" ? 0.6 : 1, y: 0, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.45, ease: EASE }}
                className="absolute top-[150px] left-[38%] w-[300px] origin-top-left bg-ink p-4 text-paper shadow-[0_30px_60px_-24px_oklch(15%_0.01_286/0.6)] max-sm:relative max-sm:top-auto max-sm:left-auto max-sm:mt-3 max-sm:w-full"
              >
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <span className="grid size-6 place-items-center bg-accent text-accent-ink"><Lock size={13} /></span>
                  Open Password
                </p>
                <div className="mt-3 flex items-center gap-3 border-l-2 border-accent-hi bg-paper/10 p-3">
                  <span className="grid size-9 place-items-center bg-accent font-display font-semibold text-accent-ink">G</span>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-sm">{af.account}</strong>
                    <span className="block text-xs text-dot">github.com</span>
                  </span>
                  <span className="text-sm font-semibold text-accent-hi">{step === "done" ? af.filled : af.fill}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

/* ---------- import band: a slow marquee of where you can move from ---------- */

const SOURCES = ["Bitwarden", "Proton Pass", "Chrome", "Edge", "CSV", "JSON"];

export function ImportBand() {
  const { import: imp } = useUi();
  const row = [...SOURCES, ...SOURCES];
  return (
    <section className="relative pt-20 lg:pt-30">
      <Rule className="h-px bg-ink/15" />
      <div className={`${container} flex flex-wrap items-end justify-between gap-8`}>
        <Lines className={sectionTitle} lines={imp.lines} />
        <Reveal as="p" className="max-w-[36ch] text-muted" delay={0.15}>
          {imp.lead}
        </Reveal>
      </div>
      <div className="mt-16 overflow-clip bg-accent py-6 text-accent-ink" aria-label={fmt(imp.label, { list: SOURCES.join(", ") })}>
        <motion.div
          className="flex w-max gap-12 whitespace-nowrap"
          animate={{ x: ["0%", "-50%"] }}
          transition={{ duration: 28, ease: "linear", repeat: Number.POSITIVE_INFINITY }}
          aria-hidden="true"
        >
          {row.map((s, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the list repeats on purpose
            <span key={i} className="flex items-center gap-12 font-display text-[clamp(2.5rem,5vw,4.5rem)] font-medium tracking-[-0.035em]">
              {s}
              <span className="inline-block size-3 bg-accent-ink/60" />
            </span>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

/* ---------- FAQ ---------- */

export function Faq() {
  const ui = useUi();
  return (
    <section className="relative py-20 lg:py-30" id="faq">
      <Rule className="h-px bg-ink/15" />
      <div className={container}>
        <FaqList
          items={ui.homeFaq as [string, string][]}
          title={<Lines className={sectionTitle} lines={ui.common.faqLines} />}
        />
      </div>
    </section>
  );
}
