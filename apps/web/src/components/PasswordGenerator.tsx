import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { EASE } from "@/components/Motion";
import { useUi } from "@/lib/i18n";

const SETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/~",
} as const;
type SetKey = keyof typeof SETS;
const CHIP: Record<SetKey, string> = { lower: "a–z", upper: "A–Z", digits: "0–9", symbols: "!#$" };

// characters people misread: 0/O, 1/l/I, and friends
const AMBIGUOUS = new Set("0Oo1lI|`'\"");

export type GeneratorStrings = {
  title: string;
  note: string;
  length: string;
  ambiguous: string;
  copy: string;
  copied: string;
  again: string;
  bits: string; // "~$1 bits"
  strength: [string, string, string, string, string]; // very weak … very strong
  crack?: { label: string; units: [string, string, string, string, string, string]; forever: string }; // s, min, h, days, years, million years
};

const TR: GeneratorStrings = {
  title: "Şifre üretici",
  note: "Şifre tarayıcında, kriptografik rastgele sayılarla üretilir ve hiçbir yere gönderilmez.",
  length: "Uzunluk",
  ambiguous: "Karışan karakterleri çıkar",
  copy: "Kopyala",
  copied: "Kopyalandı",
  again: "Yeniden üret",
  bits: "~$1 bit",
  strength: ["Çok zayıf", "Zayıf", "Orta", "Güçlü", "Çok güçlü"],
  crack: { label: "Saniyede 10 milyar denemeyle kırılma süresi", units: ["saniye", "dakika", "saat", "gün", "yıl", "milyon yıl"], forever: "evrenin yaşından uzun" },
};
const EN: GeneratorStrings = {
  title: "Password generator",
  note: "The password is generated in your browser with cryptographic random numbers and is never sent anywhere.",
  length: "Length",
  ambiguous: "Leave out look-alikes",
  copy: "Copy",
  copied: "Copied",
  again: "Generate again",
  bits: "~$1 bits",
  strength: ["Very weak", "Weak", "Fair", "Strong", "Very strong"],
  crack: { label: "Time to crack at 10 billion guesses a second", units: ["seconds", "minutes", "hours", "days", "years", "million years"], forever: "longer than the age of the universe" },
};
export const GENERATOR_STRINGS = { tr: TR, en: EN };

/* an unbiased index in [0, n): reject the top slice of the 32-bit range that would favour low values */
function randomIndex(n: number) {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
}

function generate(length: number, on: SetKey[], noAmbiguous: boolean) {
  const pools = on.map((k) => [...SETS[k]].filter((c) => !(noAmbiguous && AMBIGUOUS.has(c))).join(""));
  const all = pools.join("");
  // draw until every chosen set appears at least once; with these sizes it almost never repeats
  for (;;) {
    let out = "";
    for (let i = 0; i < length; i++) out += all[randomIndex(all.length)];
    if (pools.every((p) => [...out].some((c) => p.includes(c)))) return { value: out, pool: all.length };
  }
}

const kindOf = (c: string) => (/[0-9]/.test(c) ? "digit" : /[a-zA-Z]/.test(c) ? "letter" : "symbol");
const CHAR = { letter: "text-paper", digit: "text-accent-hi", symbol: "text-amber-300" } as const;

/* average time to find it: half the space, at 1e10 guesses per second */
function crackTime(bits: number, c: NonNullable<GeneratorStrings["crack"]>) {
  const s = 2 ** (bits - 1) / 1e10;
  const steps: [number, number][] = [
    [60, 1],
    [3600, 60],
    [86400, 3600],
    [31557600, 86400],
    [31557600e6, 31557600],
    [31557600e6 * 13800, 31557600e6],
  ];
  if (s < 1) return `< 1 ${c.units[0]}`;
  for (let i = 0; i < steps.length; i++) {
    if (s < steps[i][0]) return `${Math.round(s / steps[i][1]).toLocaleString("en-US").replace(/,/g, " ")} ${c.units[i]}`;
  }
  return c.forever;
}

export function PasswordGenerator({ strings }: { locale?: string; strings?: GeneratorStrings }) {
  const ui = useUi();
  const t = strings ?? (ui.generator as unknown as GeneratorStrings);
  const [length, setLength] = useState(20);
  const [on, setOn] = useState<Record<SetKey, boolean>>({ lower: true, upper: true, digits: true, symbols: true });
  const [noAmbiguous, setNoAmbiguous] = useState(true);
  const [pw, setPw] = useState({ value: "", pool: 1, n: 0 });
  const [copied, setCopied] = useState(false);

  const chosen = (Object.keys(on) as SetKey[]).filter((k) => on[k]);
  const regenerate = useCallback(() => {
    if (chosen.length === 0) return;
    setPw((p) => ({ ...generate(length, chosen, noAmbiguous), n: p.n + 1 }));
    setCopied(false);
  }, [length, noAmbiguous, chosen.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  // a fresh password whenever a setting changes (and on first load, in the browser only)
  useEffect(() => {
    regenerate();
  }, [regenerate]);

  const toggle = (k: SetKey) =>
    setOn((s) => {
      const next = { ...s, [k]: !s[k] };
      return Object.values(next).some(Boolean) ? next : s; // keep at least one set
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pw.value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  };

  // entropy of a uniformly random password: length × log2(pool size)
  const bits = Math.round(length * Math.log2(Math.max(pw.pool, 2)));
  const level = bits < 36 ? 0 : bits < 50 ? 1 : bits < 70 ? 2 : bits < 100 ? 3 : 4;
  const SEG = ["bg-red-400", "bg-orange-400", "bg-amber-300", "bg-accent-hi", "bg-emerald-400"];
  const fill = (length - 8) / (64 - 8);

  return (
    <div className="overflow-clip rounded-[28px] bg-ink text-paper">
      {/* the output: one big monospaced line, every character dropping in on each draw */}
      <div className="relative px-5 pt-6 pb-8 sm:px-10 sm:pt-8 sm:pb-10">
        <div className="flex items-center justify-between gap-4 text-sm">
          <span className="font-medium text-dot">{t.title}</span>
          <span className="font-mono text-dot" aria-hidden="true">
            {length} · {pw.pool}
          </span>
        </div>
        <output
          aria-live="polite"
          aria-label={pw.value}
          className="mt-6 block min-h-[2.6em] font-mono text-[clamp(1.375rem,3.2vw,2.5rem)] leading-[1.3] tracking-[0.02em] break-all"
        >
          {[...pw.value].map((c, i) => (
            <motion.span
              key={`${pw.n}-${i}`}
              className={`inline-block ${CHAR[kindOf(c)]}`}
              initial={{ opacity: 0, y: "0.35em", filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.35, ease: EASE, delay: Math.min(i * 0.012, 0.4) }}
            >
              {c}
            </motion.span>
          ))}
        </output>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <motion.button
            type="button"
            onClick={copy}
            whileTap={{ scale: 0.97 }}
            className="relative min-h-14 flex-1 overflow-clip rounded-2xl bg-accent px-6 font-semibold text-accent-ink transition-colors hover:bg-accent-hi sm:max-w-[260px]"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={copied ? "y" : "n"}
                className="flex items-center justify-center gap-2"
                initial={{ y: 18, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -18, opacity: 0 }}
                transition={{ duration: 0.2, ease: EASE }}
              >
                {copied ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="9" y="9" width="11" height="11" rx="2.5" />
                    <path d="M5 15V6a2 2 0 0 1 2-2h8" />
                  </svg>
                )}
                {copied ? t.copied : t.copy}
              </motion.span>
            </AnimatePresence>
          </motion.button>
          <motion.button
            type="button"
            onClick={regenerate}
            whileTap={{ scale: 0.97 }}
            className="group flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-paper/10 px-6 font-semibold transition-colors hover:bg-paper/15"
          >
            <motion.svg
              key={pw.n}
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              initial={{ rotate: -180 }}
              animate={{ rotate: 0 }}
              transition={{ duration: 0.5, ease: EASE }}
            >
              <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
            </motion.svg>
            {t.again}
          </motion.button>
        </div>
      </div>

      {/* strength: five segments, the entropy and a time-to-crack estimate */}
      <div className="grid gap-6 border-t border-paper/10 px-5 py-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:px-10">
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="font-display text-[1.75rem] font-semibold tracking-[-0.025em]">{t.strength[level]}</span>
            <span className="font-mono text-sm text-dot">{t.bits.replace("$1", String(bits))}</span>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1.5" role="meter" aria-valuemin={0} aria-valuemax={4} aria-valuenow={level} aria-label={t.strength[level]}>
            {SEG.map((c, i) => (
              <span key={c} className="h-2 overflow-clip rounded-full bg-paper/10">
                <motion.span
                  className={`block h-full origin-left rounded-full ${SEG[level]}`}
                  initial={false}
                  animate={{ scaleX: i <= level ? 1 : 0 }}
                  transition={{ duration: 0.35, ease: EASE, delay: i * 0.04 }}
                />
              </span>
            ))}
          </div>
        </div>
        {t.crack && (
          <div className="sm:max-w-[260px] sm:text-right">
            <span className="block text-xs text-dot">{t.crack.label}</span>
            <span className="mt-1 block font-mono text-[1.0625rem] text-paper">{crackTime(bits, t.crack)}</span>
          </div>
        )}
      </div>

      {/* controls */}
      <div className="grid gap-8 bg-paper-2 px-5 py-7 text-ink sm:px-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <label className="grid gap-3">
          <span className="flex items-baseline justify-between text-sm font-medium">
            {t.length}
            <span className="font-display text-[1.75rem] font-semibold tabular-nums tracking-[-0.03em]">{length}</span>
          </span>
          {/* a native range for keyboard and touch, drawn over with a filled track */}
          <span className="relative block h-8">
            <span className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-paper-3" />
            <span className="absolute top-1/2 left-0 h-2 -translate-y-1/2 rounded-full bg-accent" style={{ width: `${fill * 100}%` }} />
            <span
              className="pointer-events-none absolute top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-accent bg-card shadow-[0_4px_14px_-4px_oklch(41%_.27_286/0.6)]"
              style={{ left: `calc(${fill * 100}% + ${(0.5 - fill) * 28}px)` }}
            />
            <input
              type="range"
              min={8}
              max={64}
              value={length}
              onChange={(e) => setLength(Number(e.target.value))}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </span>
          <span className="flex gap-2">
            {[12, 16, 20, 32, 64].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setLength(n)}
                className={`min-h-9 rounded-lg px-3 font-mono text-sm transition-colors ${length === n ? "bg-ink text-paper" : "bg-paper-3 text-muted hover:text-ink"}`}
              >
                {n}
              </button>
            ))}
          </span>
        </label>

        <div className="flex flex-wrap gap-2 lg:max-w-[340px] lg:justify-end">
          {(Object.keys(SETS) as SetKey[]).map((k) => (
            <motion.button
              key={k}
              type="button"
              aria-pressed={on[k]}
              onClick={() => toggle(k)}
              whileTap={{ scale: 0.95 }}
              className={`flex min-h-12 min-w-[72px] items-center justify-center gap-2 rounded-xl px-4 font-mono text-[0.9375rem] font-medium transition-colors ${
                on[k] ? "bg-ink text-paper" : "bg-paper-3 text-muted hover:text-ink"
              }`}
            >
              <span className={`size-1.5 rounded-full ${on[k] ? "bg-accent-hi" : "bg-dot"}`} />
              {CHIP[k]}
            </motion.button>
          ))}
          <motion.button
            type="button"
            aria-pressed={noAmbiguous}
            onClick={() => setNoAmbiguous((v) => !v)}
            whileTap={{ scale: 0.95 }}
            className={`flex min-h-12 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${
              noAmbiguous ? "bg-ink text-paper" : "bg-paper-3 text-muted hover:text-ink"
            }`}
          >
            <span className={`size-1.5 rounded-full ${noAmbiguous ? "bg-accent-hi" : "bg-dot"}`} />
            {t.ambiguous}
          </motion.button>
        </div>

        <p className="text-sm text-muted lg:col-span-2">{t.note}</p>
      </div>
    </div>
  );
}
