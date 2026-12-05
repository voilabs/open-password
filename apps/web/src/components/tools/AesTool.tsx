import { useState } from "react";
import { b64, Bench, Btn, Field, Flash, fromUtf8, inputCls, Out, randomBytes, Rows, Segmented, utf8 } from "@/components/tools/kit";
import { useTools } from "@/lib/i18n";

const PREFIX = "OP1:";
const ITERS = 600_000;

async function deriveKey(passphrase: string, salt: Uint8Array, usage: KeyUsage[]) {
  const base = await crypto.subtle.importKey("raw", utf8(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: ITERS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    usage,
  );
}

export function AesTool() {
  const { kit, aes: t } = useTools();
  const [mode, setMode] = useState<"encrypt" | "decrypt">("encrypt");
  const [text, setText] = useState("");
  const [pass, setPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [output, setOutput] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text || !pass) return;
    setBusy(true);
    setErr(null);
    setOutput("");
    try {
      if (mode === "encrypt") {
        const salt = randomBytes(16);
        const iv = randomBytes(12);
        const key = await deriveKey(pass, salt, ["encrypt"]);
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, utf8(text)));
        const packed = new Uint8Array(16 + 12 + ct.length);
        packed.set(salt, 0);
        packed.set(iv, 16);
        packed.set(ct, 28);
        setOutput(`${PREFIX}${b64(packed)}`);
      } else {
        const trimmed = text.trim();
        if (!trimmed.startsWith(PREFIX)) {
          setErr(t.badFormat);
          return;
        }
        const raw = Uint8Array.from(atob(trimmed.slice(PREFIX.length)), (c) => c.charCodeAt(0));
        const salt = raw.slice(0, 16);
        const iv = raw.slice(16, 28);
        const ct = raw.slice(28);
        const key = await deriveKey(pass, salt, ["decrypt"]);
        const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, ct);
        setOutput(fromUtf8(pt));
      }
    } catch {
      setErr(t.badDecrypt);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Bench
      controls={
        <form onSubmit={run} className="grid gap-6">
          <Segmented
            value={mode}
            onChange={(m) => {
              setMode(m);
              setOutput("");
              setErr(null);
            }}
            options={[
              { v: "encrypt", label: t.modeEncrypt },
              { v: "decrypt", label: t.modeDecrypt },
            ]}
          />
          <Field label={mode === "encrypt" ? t.textLabel : t.cipherLabel}>
            <textarea
              className={`${inputCls} min-h-[140px] resize-y py-3 leading-[1.5]`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={mode === "encrypt" ? t.textPlaceholder : t.cipherPlaceholder}
              spellCheck={false}
            />
          </Field>
          <Field label={t.passphraseLabel} hint={t.passphraseHint}>
            <div className="flex gap-2">
              <input
                className={inputCls}
                type={showPass ? "text" : "password"}
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <Btn ghost onClick={() => setShowPass((s) => !s)}>
                {showPass ? kit.hide : kit.show}
              </Btn>
            </div>
          </Field>
          <Btn type="submit" disabled={!text || !pass || busy}>
            {busy ? t.working : mode === "encrypt" ? t.encryptBtn : t.decryptBtn}
          </Btn>
          <p className="text-sm text-muted">{t.workingNote}</p>
        </form>
      }
      readout={
        <div className="grid gap-6">
          <Flash msg={err} />
          {!output && !err && (
            <div className="grid min-h-[260px] place-items-center text-center">
              <p className="max-w-[36ch] text-dot">{t.empty}</p>
            </div>
          )}
          {output && (
            <>
              <Out label={mode === "encrypt" ? t.outputEncrypt : t.outputDecrypt} value={output} tone="text-accent-hi" />
              <Rows rows={[[t.algoRow, t.algoValue]]} />
              {mode === "encrypt" && (
                <Btn
                  ghost
                  onClick={() => {
                    setMode("decrypt");
                    setText(output);
                    setOutput("");
                  }}
                >
                  {t.tryDecrypt}
                </Btn>
              )}
            </>
          )}
        </div>
      }
    />
  );
}
