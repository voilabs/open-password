// Shared parts and helpers for the browser-only auth tools. Nothing here talks to a server.
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useState } from "react";
import { EASE } from "@/components/Motion";
import { useTools } from "@/lib/i18n";

/* ---------- encoding ---------- */

export const utf8 = (s: string) => new TextEncoder().encode(s);
export const fromUtf8 = (b: ArrayBuffer | Uint8Array) => new TextDecoder().decode(b);

export function b64url(buf: ArrayBuffer | Uint8Array) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string) {
  const norm = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(norm + "===".slice((norm.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

export const hex = (buf: ArrayBuffer | Uint8Array) => [...(buf instanceof Uint8Array ? buf : new Uint8Array(buf))].map((b) => b.toString(16).padStart(2, "0")).join("");

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function fromBase32(input: string) {
  const s = input.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const c of s) {
    const i = B32.indexOf(c);
    if (i < 0) throw new Error(`"${c}"`);
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}
export function toBase32(bytes: Uint8Array) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/* unbiased index in [0, n) using rejection sampling */
export function randomIndex(n: number) {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
}

/* RFC 4226: HMAC over the 8-byte counter, dynamic truncation, then the last `digits` digits */
export async function hotp(secret: Uint8Array, counter: number, digits = 6, algo: "SHA-1" | "SHA-256" | "SHA-512" = "SHA-1") {
  const msg = new ArrayBuffer(8);
  const view = new DataView(msg);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const key = await crypto.subtle.importKey("raw", secret as BufferSource, { name: "HMAC", hash: algo }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const off = mac[mac.length - 1] & 15;
  const bin = ((mac[off] & 127) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}

/* ---------- UI ---------- */

/* the tool's frame: a light control side and a dark readout side */
export function Bench({ controls, readout }: { controls: ReactNode; readout: ReactNode }) {
  return (
    <div className="grid overflow-clip rounded-[28px] bg-paper-2 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="grid content-start gap-6 p-5 sm:p-8">{controls}</div>
      <div className="min-w-0 bg-ink p-5 text-paper sm:p-8">{readout}</div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-2">
      <span className="flex items-baseline justify-between gap-3 text-sm font-medium">
        {label}
        {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export const inputCls =
  "min-h-12 w-full rounded-xl border border-ink/10 bg-card px-4 font-mono text-[0.9375rem] text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-accent";

export function Btn({ children, onClick, ghost, disabled, type = "button" }: { children: ReactNode; onClick?: () => void; ghost?: boolean; disabled?: boolean; type?: "button" | "submit" }) {
  return (
    <motion.button
      type={type}
      onClick={onClick}
      disabled={disabled}
      whileTap={{ scale: 0.97 }}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        ghost ? "bg-paper-3 text-ink hover:bg-dot/40" : "bg-accent text-accent-ink hover:bg-accent-hi"
      }`}
    >
      {children}
    </motion.button>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl bg-paper-3 p-1">
      {options.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          aria-pressed={o.v === value}
          onClick={() => onChange(o.v)}
          className={`relative min-h-10 flex-1 rounded-lg px-3 font-mono text-sm transition-colors ${o.v === value ? "text-paper" : "text-muted hover:text-ink"}`}
        >
          {o.v === value && <motion.span layoutId={`seg-${options.map((x) => x.v).join("")}`} className="absolute inset-0 rounded-lg bg-ink" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/* a labelled value on the dark side, with a copy button */
export function Out({ label, value, big, tone = "text-paper", copy, copied }: { label: string; value: string; big?: boolean; tone?: string; copy?: string; copied?: string }) {
  const { kit } = useTools();
  const [done, setDone] = useState(false);
  const copyText = copy ?? kit.copy;
  const copiedText = copied ?? kit.copied;
  return (
    <div className="grid gap-2">
      <span className="flex items-center justify-between gap-3 text-xs text-dot">
        {label}
        {value && (
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(value);
                setDone(true);
                setTimeout(() => setDone(false), 1400);
              } catch {}
            }}
            className="rounded-md px-2 py-1 font-medium text-dot transition-colors hover:bg-paper/10 hover:text-paper"
          >
            {done ? copiedText : copyText}
          </button>
        )}
      </span>
      <code className={`block font-mono break-all ${big ? "text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.2]" : "text-[0.875rem] leading-[1.6]"} ${tone}`}>{value || "—"}</code>
    </div>
  );
}

/* a key/value table for decoded fields */
export function Rows({ rows }: { rows: [string, ReactNode, string?][] }) {
  return (
    <dl className="m-0 grid divide-y divide-paper/10 border-y border-paper/10">
      {rows.map(([k, v, note]) => (
        <div key={k} className="grid gap-1 py-3 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-4">
          <dt className="font-mono text-xs text-dot">{k}</dt>
          <dd className="m-0 min-w-0">
            <span className="block font-mono text-sm break-all">{v}</span>
            {note && <span className="mt-1 block text-xs text-dot">{note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Flash({ msg, tone = "err" }: { msg: string | null; tone?: "err" | "ok" }) {
  return (
    <AnimatePresence>
      {msg && (
        <motion.p
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE }}
          className={`rounded-xl px-4 py-3 text-sm ${tone === "err" ? "bg-red-400/15 text-red-300" : "bg-emerald-400/15 text-emerald-300"}`}
        >
          {msg}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

export const Pre = ({ children }: { children: string }) => (
  <pre className="m-0 max-h-[320px] overflow-auto rounded-xl bg-paper/[0.06] p-4 font-mono text-[0.8125rem] leading-[1.6] whitespace-pre-wrap break-all text-paper">{children}</pre>
);

/* an on/off switch for an option; reads as a checkbox to screen readers */
export function Toggle({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-paper-3 px-4 text-left text-sm font-medium transition-colors hover:bg-dot/30"
    >
      {children}
      <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-dot/50"}`}>
        <motion.span
          className="absolute top-1 left-1 size-4 rounded-full bg-paper shadow-sm"
          animate={{ x: on ? 16 : 0 }}
          transition={{ type: "spring", stiffness: 600, damping: 36 }}
        />
      </span>
    </button>
  );
}

/* the five-step strength bar the generator, passphrase and strength tools share */
export const LEVEL_COLORS = ["bg-red-400", "bg-orange-400", "bg-amber-300", "bg-accent-hi", "bg-emerald-400"];
export const levelOf = (bits: number) => (bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4);

export function Meter({ level, active = true }: { level: number; active?: boolean }) {
  return (
    <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
      {LEVEL_COLORS.map((c, i) => (
        <span key={c} className="h-2 overflow-clip rounded-full bg-paper/10">
          <motion.span
            className={`block h-full origin-left rounded-full ${LEVEL_COLORS[level]}`}
            initial={false}
            animate={{ scaleX: active && i <= level ? 1 : 0 }}
            transition={{ duration: 0.3, ease: EASE, delay: i * 0.04 }}
          />
        </span>
      ))}
    </div>
  );
}

/* a small copy button for one value, with its own "copied" state */
export function CopyBtn({ value, label, className = "" }: { value: string; label?: string; className?: string }) {
  const { kit } = useTools();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      disabled={!value}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        } catch {}
      }}
      className={`rounded-md px-2.5 py-1 text-xs font-medium text-dot transition-colors hover:bg-paper/10 hover:text-paper disabled:opacity-40 ${className}`}
    >
      {done ? kit.copied : (label ?? kit.copy)}
    </button>
  );
}
