import { useState } from "react";
import { Bench, Btn, Field, inputCls, levelOf, Meter, Rows } from "@/components/tools/kit";
import { fmt, type ToolStrings, useLp, useTools } from "@/lib/i18n";

// the passwords and fragments attackers try first (top of the public breach lists), plus common
// words in the site's languages; matched after undoing look-alike swaps, so "P@ssw0rd" counts too
const COMMON = [
  "123456", "12345678", "123456789", "1234567890", "password", "passw0rd", "qwerty", "qwertz", "azerty", "111111",
  "000000", "abc123", "123123", "654321", "admin", "root", "letmein", "welcome", "iloveyou", "monkey",
  "dragon", "master", "sunshine", "princess", "football", "baseball", "shadow", "superman", "michael", "trustno1",
  "login", "secret", "hello", "freedom", "whatever", "starwars", "pokemon", "asdf", "zxcv", "qazwsx",
  "sifre", "parola", "passwort", "motdepasse", "contrasena", "senha", "parol", "haslo", "wachtwoord", "salasana",
];
const KEYBOARD_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "qwertzuiop", "azertyuiop"];
const LEET: Record<string, string> = { "@": "a", "4": "a", "8": "b", "3": "e", "1": "i", "!": "i", "0": "o", "5": "s", $: "s", "7": "t", "2": "z" };

// letters in any script count, not only the Latin alphabet
const LOWER = /\p{Ll}/u;
const UPPER = /\p{Lu}/u;
const DIGIT = /\p{Nd}/u;
const SYMBOL = /[^\p{L}\p{Nd}]/u;
const OTHER_SCRIPT = /[^\p{Script=Latin}\p{Nd}\p{P}\p{S}\s]/u;

function analyse(pw: string, st: ToolStrings["strength"]) {
  const issues: string[] = [];
  const good: string[] = [];
  const kinds = { lower: LOWER.test(pw), upper: UPPER.test(pw), digit: DIGIT.test(pw), symbol: SYMBOL.test(pw) };
  let pool = (kinds.lower ? 26 : 0) + (kinds.upper ? 26 : 0) + (kinds.digit ? 10 : 0) + (kinds.symbol ? 33 : 0);
  if (OTHER_SCRIPT.test(pw)) pool += 40; // a non-Latin alphabet widens what an attacker has to try
  let bits = [...pw].length * Math.log2(Math.max(pool, 1));
  const lower = pw.toLowerCase();
  const plain = [...lower].map((c) => LEET[c] ?? c).join("");
  const len = [...pw].length;

  if (len < 12) issues.push(fmt(st.tooShort, { n: len }));
  else good.push(fmt(st.longEnough, { n: len }));

  const hit = COMMON.find((c) => lower.includes(c)) ?? COMMON.find((c) => c.length > 3 && plain.includes(c));
  if (hit) {
    issues.push(fmt(st.common, { hit }));
    if (!lower.includes(hit)) issues.push(st.leet);
    bits = Math.min(bits, 10 + (len - hit.length) * 4);
  }
  if (/(.)\1{2,}/u.test(pw)) {
    issues.push(st.repeat);
    bits *= 0.8;
  }
  const seq =
    KEYBOARD_ROWS.some((r) => [...Array(Math.max(0, r.length - 3))].some((_, i) => lower.includes(r.slice(i, i + 4)))) ||
    /abcd|bcde|cdef|defg|wxyz|9876|8765|7654/.test(lower);
  if (seq) {
    issues.push(st.sequence);
    bits *= 0.75;
  }
  if (/(19|20)\d{2}/.test(pw)) {
    issues.push(st.year);
    bits -= 6;
  }
  const n = Object.values(kinds).filter(Boolean).length;
  if (n >= 3) good.push(fmt(st.kinds, { n }));
  else if (pw) issues.push(st.moreKinds);
  return { bits: Math.max(0, Math.round(bits)), issues, good, kinds };
}

const crack = (bits: number, st: ToolStrings["strength"]) => {
  const s = 2 ** Math.max(0, bits - 1) / 1e10;
  if (s < 1) return st.instant;
  const limits = [60, 3600, 86400, 31557600, 31557600e3];
  const div = [1, 60, 3600, 86400, 31557600];
  for (let i = 0; i < limits.length; i++) if (s < limits[i]) return `~${Math.round(s / div[i])} ${st.units[i]}`;
  return s < 31557600e6 ? fmt(st.thousandYears, { n: Math.round(s / 31557600e3) }) : st.millions;
};

export function StrengthTool() {
  const lp = useLp();
  const { kit, strength: st } = useTools();
  const [pw, setPw] = useState(st.sample);
  const [show, setShow] = useState(true);
  const a = analyse(pw, st);
  const level = levelOf(a.bits);
  const chips: [boolean, string][] = [
    [a.kinds.lower, st.kindLower],
    [a.kinds.upper, st.kindUpper],
    [a.kinds.digit, st.kindDigit],
    [a.kinds.symbol, st.kindSymbol],
  ];

  return (
    <Bench
      controls={
        <>
          <Field label={kit.password} hint={st.hint}>
            <div className="flex gap-2">
              <input className={inputCls} type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" spellCheck={false} />
              <Btn ghost onClick={() => setShow((s) => !s)}>{show ? kit.hide : kit.show}</Btn>
            </div>
          </Field>
          <p className="text-sm text-muted">{st.note}</p>
          <div className="grid gap-2">
            <a href={lp("/features/password-generator")} className="text-sm font-semibold text-accent no-underline hover:underline">
              {st.generate}
            </a>
            <a href={lp("/tools/breached-password-checker")} className="text-sm font-semibold text-accent no-underline hover:underline">
              {st.checkBreach}
            </a>
          </div>
        </>
      }
      readout={
        <div className="grid gap-6">
          <div>
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-display text-[clamp(2.25rem,4.5vw,3.5rem)] leading-none font-semibold tracking-[-0.035em]">{pw ? st.levels[level] : "—"}</span>
              <span className="font-mono text-sm text-dot">~{a.bits} bit</span>
            </div>
            <div className="mt-4">
              <Meter level={level} active={Boolean(pw)} />
            </div>
          </div>
          <Rows
            rows={[
              [st.crack, crack(a.bits, st), st.crackNote],
              [
                st.kindsRow,
                <span key="k" className="flex flex-wrap gap-1.5">
                  {chips.map(([on, label]) => (
                    <span key={label} className={`rounded-full px-2.5 py-1 font-sans text-xs ${on ? "bg-accent-hi/20 text-paper" : "bg-paper/[0.06] text-dot line-through"}`}>
                      {label}
                    </span>
                  ))}
                </span>,
              ],
            ]}
          />
          {a.issues.length > 0 && (
            <ul className="m-0 grid list-none gap-2 p-0">
              {a.issues.map((i) => (
                <li key={i} className="flex gap-3 rounded-xl bg-red-400/10 px-4 py-3 text-sm text-red-200">
                  <span aria-hidden="true">✗</span>
                  {i}
                </li>
              ))}
            </ul>
          )}
          {a.good.length > 0 && (
            <ul className="m-0 grid list-none gap-2 p-0">
              {a.good.map((i) => (
                <li key={i} className="flex gap-3 rounded-xl bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
                  <span aria-hidden="true">✓</span>
                  {i}
                </li>
              ))}
            </ul>
          )}
        </div>
      }
    />
  );
}
