import { useEffect, useRef, useState } from "react";
import { Bench, Btn, Field, Flash, hex, inputCls, Rows, utf8 } from "@/components/tools/kit";
import { fmt, useI18n, useTools } from "@/lib/i18n";

type Result = {
  prefix: string;
  candidates: number;
  count: number;
};

export function BreachTool() {
  const { locale } = useI18n();
  const { kit, breach: t } = useTools();
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pw) return;
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setBusy(true);
    setErr(null);
    try {
      const digest = hex(await crypto.subtle.digest("SHA-1", utf8(pw))).toUpperCase();
      const prefix = digest.slice(0, 5);
      const suffix = digest.slice(5);
      // Add-Padding: the service pads every answer with fake zero-count lines, so the size of the
      // response says nothing about the prefix either
      const r = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { headers: { "Add-Padding": "true" }, signal: ctl.signal });
      if (!r.ok) throw new Error("HTTP error");
      const text = await r.text();
      const lines = text.split("\n");
      let count = 0;
      let candidates = 0;
      for (const line of lines) {
        if (!line.trim().endsWith(":0")) candidates++;
      }
      for (const line of lines) {
        const [hashSuffix, n] = line.trim().split(":");
        if (hashSuffix === suffix) {
          count = Number(n) || 0;
          break;
        }
      }
      setRes({ prefix, candidates, count });
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setErr(t.networkErr);
    } finally {
      if (abort.current === ctl) setBusy(false);
    }
  };

  return (
    <Bench
      controls={
        <form onSubmit={check} className="grid gap-6">
          <Field label={t.inputLabel} hint={t.inputHint}>
            <div className="flex gap-2">
              <input
                className={inputCls}
                type={show ? "text" : "password"}
                value={pw}
                onChange={(e) => {
                  setPw(e.target.value);
                  setRes(null);
                }}
                autoComplete="off"
                spellCheck={false}
              />
              <Btn ghost onClick={() => setShow((s) => !s)}>
                {show ? kit.hide : kit.show}
              </Btn>
            </div>
          </Field>
          <Btn type="submit" disabled={!pw || busy}>
            {busy ? t.checking : t.checkBtn}
          </Btn>
          <p className="text-sm text-muted">{t.sampleNote}</p>
          <p className="text-sm text-muted">{t.paddingNote}</p>
        </form>
      }
      readout={
        <div className="grid gap-6">
          <Flash msg={err} />
          {!res && !err && (
            <div className="grid min-h-[240px] place-items-center text-center">
              <p className="max-w-[36ch] text-dot">{t.idle}</p>
            </div>
          )}
          {res && (
            <>
              <div className={`rounded-2xl p-6 ${res.count > 0 ? "bg-red-400/15 text-red-200" : "bg-emerald-400/15 text-emerald-200"}`}>
                <p className="font-display text-[1.5rem] font-semibold tracking-[-0.02em]">
                  {res.count > 0 ? t.pwnedTitle : t.safeTitle}
                </p>
                <p className="mt-2 text-sm opacity-90">
                  {res.count > 0
                    ? fmt(t.pwnedDesc, { n: res.count.toLocaleString(locale) })
                    : t.safeDesc}
                </p>
              </div>
              <Rows
                rows={[
                  [t.prefixRow, res.prefix, t.prefixNote],
                  [t.candidatesRow, res.candidates.toLocaleString(locale), t.candidatesNote],
                ]}
              />
            </>
          )}
        </div>
      }
    />
  );
}
