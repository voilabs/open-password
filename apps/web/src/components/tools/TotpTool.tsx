import { motion } from "motion/react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { EASE } from "@/components/Motion";
import { Bench, Btn, CopyBtn, Field, Flash, fromBase32, hotp, inputCls, Out, randomBytes, Rows, Segmented, toBase32 } from "@/components/tools/kit";
import { fmt, useTools } from "@/lib/i18n";

type Algo = "SHA-1" | "SHA-256" | "SHA-512";

function useSecret(raw: string) {
  const { totp } = useTools();
  return useMemo(() => {
    try {
      const b = fromBase32(raw);
      return b.length ? { bytes: b, err: null } : { bytes: null, err: null };
    } catch (e) {
      return { bytes: null, err: fmt(totp.badBase32, { c: (e as Error).message }) };
    }
  }, [raw, totp.badBase32]);
}

function parseUri(uri: string, uriMustStart: string) {
  const u = new URL(uri);
  if (u.protocol !== "otpauth:") throw new Error(uriMustStart);
  const p = u.searchParams;
  const label = decodeURIComponent(u.pathname.slice(1));
  const [issuerFromLabel, accountFromLabel] = label.includes(":") ? label.split(/:(.+)/) : ["", label];
  const algo = (p.get("algorithm") || "SHA1").toUpperCase().replace("SHA", "SHA-") as Algo;
  return {
    secret: p.get("secret") || "",
    issuer: p.get("issuer") || issuerFromLabel || "Open Password",
    account: accountFromLabel || label || "user@example.com",
    digits: Number(p.get("digits") || 6),
    period: Number(p.get("period") || 30),
    algo: (["SHA-1", "SHA-256", "SHA-512"].includes(algo) ? algo : "SHA-1") as Algo,
  };
}

const groupCode = (c: string) => (c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c.length === 8 ? `${c.slice(0, 4)} ${c.slice(4)}` : c);

export function TotpTool() {
  const { kit, totp } = useTools();
  const [secret, setSecret] = useState("JBSWY3DPEHPK3PXP");
  const [issuer, setIssuer] = useState("Open Password");
  const [account, setAccount] = useState("user@example.com");
  const [uri, setUri] = useState("");
  const [uriErr, setUriErr] = useState<string | null>(null);
  const [digits, setDigits] = useState(6);
  const [period, setPeriod] = useState(30);
  const [algo, setAlgo] = useState<Algo>("SHA-1");
  const [now, setNow] = useState(0);
  const [codes, setCodes] = useState<{ prev: string; cur: string; next: string } | null>(null);
  const [check, setCheck] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const s = useSecret(secret);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  const step = Math.floor(now / 1000 / period);
  const left = period - ((now / 1000) % period);

  useEffect(() => {
    if (!s.bytes || !now) return setCodes(null);
    let live = true;
    Promise.all([hotp(s.bytes, step - 1, digits, algo), hotp(s.bytes, step, digits, algo), hotp(s.bytes, step + 1, digits, algo)]).then(
      ([prev, cur, next]) => live && setCodes({ prev, cur, next }),
    );
    return () => {
      live = false;
    };
  }, [s.bytes, step, digits, algo]); // eslint-disable-line react-hooks/exhaustive-deps

  const otpauth = s.bytes
    ? `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret.replace(/\s/g, "").toUpperCase()}&issuer=${encodeURIComponent(issuer)}&algorithm=${algo.replace("-", "")}&digits=${digits}&period=${period}`
    : "";

  useEffect(() => {
    if (!otpauth) {
      setQrUrl("");
      return;
    }
    let live = true;
    QRCode.toDataURL(otpauth, { width: 176, margin: 2, color: { dark: "#17161a", light: "#ffffff" } })
      .then((url) => live && setQrUrl(url))
      .catch(() => live && setQrUrl(""));
    return () => {
      live = false;
    };
  }, [otpauth]);

  const onUri = (v: string) => {
    if (!v) return setUriErr(null);
    try {
      const p = parseUri(v, totp.uriMustStart);
      setSecret(p.secret);
      setIssuer(p.issuer);
      setAccount(p.account);
      setDigits(p.digits);
      setPeriod(p.period);
      setAlgo(p.algo);
      setUriErr(null);
    } catch (e) {
      setUriErr(fmt(totp.uriUnreadable, { msg: (e as Error).message }));
    }
  };

  const typed = check.replace(/\s/g, "");
  const verdict = !typed || !codes
    ? null
    : typed === codes.cur
      ? { msg: totp.valid, ok: true }
      : typed === codes.prev || typed === codes.next
        ? { msg: totp.adjacent, ok: true }
        : { msg: totp.noMatch, ok: false };

  return (
    <Bench
      controls={
        <>
          <Field label={totp.secret} hint="Base32">
            <div className="flex gap-2">
              <input className={inputCls} value={secret} onChange={(e) => setSecret(e.target.value)} spellCheck={false} autoComplete="off" />
              <Btn ghost onClick={() => setSecret(toBase32(randomBytes(20)))}>
                {kit.random}
              </Btn>
            </div>
          </Field>
          {s.err && <p className="text-sm text-red-700">{s.err}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={totp.issuerLabel}>
              <input className={inputCls} value={issuer} onChange={(e) => setIssuer(e.target.value)} spellCheck={false} />
            </Field>
            <Field label={totp.accountLabel}>
              <input className={inputCls} value={account} onChange={(e) => setAccount(e.target.value)} spellCheck={false} />
            </Field>
          </div>
          <Field label={totp.uriLabel} hint={totp.uriHint}>
            <input
              className={inputCls}
              value={uri}
              placeholder={totp.uriPlaceholder}
              onChange={(e) => {
                setUri(e.target.value);
                onUri(e.target.value);
              }}
              spellCheck={false}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={totp.digits}>
              <Segmented value={digits} onChange={setDigits} options={[{ v: 6, label: "6" }, { v: 7, label: "7" }, { v: 8, label: "8" }]} />
            </Field>
            <Field label={totp.period} hint={totp.seconds}>
              <Segmented value={period} onChange={setPeriod} options={[{ v: 15, label: "15" }, { v: 30, label: "30" }, { v: 60, label: "60" }]} />
            </Field>
          </div>
          <Field label={totp.algorithm}>
            <Segmented value={algo} onChange={setAlgo} options={[{ v: "SHA-1", label: "SHA-1" }, { v: "SHA-256", label: "SHA-256" }, { v: "SHA-512", label: "SHA-512" }]} />
          </Field>
          <Field label={totp.check}>
            <input className={inputCls} value={check} onChange={(e) => setCheck(e.target.value)} inputMode="numeric" placeholder="123 456" />
          </Field>
        </>
      }
      readout={
        <div className="grid gap-6">
          <Flash msg={uriErr} />
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div>
              <span className="text-xs text-dot">{totp.current}</span>
              <div className="mt-3 flex items-center gap-5">
                <motion.span
                  key={codes?.cur}
                  className="font-mono text-[clamp(2.5rem,5.5vw,4rem)] leading-none tracking-[0.04em] tabular-nums"
                  initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  transition={{ duration: 0.35, ease: EASE }}
                >
                  {codes ? groupCode(codes.cur) : "— — —"}
                </motion.span>
                <svg width="52" height="52" viewBox="0 0 56 56" className="shrink-0 -rotate-90" aria-label={fmt(totp.secondsLeft, { n: Math.ceil(left) })}>
                  <circle cx="28" cy="28" r="24" fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="5" />
                  <circle
                    cx="28"
                    cy="28"
                    r="24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={150.8}
                    strokeDashoffset={150.8 * (1 - left / period)}
                    className={left < 5 ? "text-red-300" : "text-accent-hi"}
                  />
                  <text x="28" y="28" textAnchor="middle" dominantBaseline="central" transform="rotate(90 28 28)" className="fill-paper font-mono text-[15px]">
                    {now ? Math.ceil(left) : ""}
                  </text>
                </svg>
              </div>
              <CopyBtn value={codes?.cur ?? ""} label={totp.copyCode} className="-ml-2.5 mt-3" />
            </div>
            {qrUrl && (
              <div className="flex flex-col items-center gap-2 rounded-2xl bg-card p-3 text-ink">
                <img src={qrUrl} alt={totp.qrTitle} width={132} height={132} className="size-[132px] rounded-lg" />
                <span className="max-w-[16ch] text-center text-[11px] leading-tight text-muted">{totp.qrHint}</span>
                <a href={qrUrl} download={`${(issuer || "totp").replace(/[^\p{L}\p{N}._-]+/gu, "-")}-qr.png`} className="text-xs font-semibold text-accent no-underline hover:underline">
                  {totp.qrDownload}
                </a>
              </div>
            )}
          </div>
          {verdict && <Flash msg={verdict.msg} tone={verdict.ok ? "ok" : "err"} />}
          <Rows
            rows={[
              [totp.prev, codes ? groupCode(codes.prev) : "—"],
              [totp.next, codes ? groupCode(codes.next) : "—"],
              [totp.step, now ? String(step) : "—", fmt(totp.stepNote, { period })],
            ]}
          />
          <Out label={totp.uriOut} value={otpauth} />
        </div>
      }
    />
  );
}
