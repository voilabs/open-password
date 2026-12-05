import { useCallback, useEffect, useState } from "react";
import { Bench, Btn, Field, levelOf, Meter, Out, randomIndex, Rows, Segmented, Toggle } from "@/components/tools/kit";
import { fmt, useI18n, useTools } from "@/lib/i18n";

const num = (n: number, locale: string) => {
  try {
    return n.toLocaleString(locale);
  } catch {
    return n.toLocaleString("en-US");
  }
};

// the EFF large list (7,776 words, ~12.9 bits each) lives in its own chunk, loaded when the tool mounts
const loadWords = () => import("@/components/tools/eff-words").then((m) => m.EFF_WORDS);

type Sep = "-" | "." | " " | "_";

function crackTime(bits: number, units: string[], forever: string, locale: string) {
  const s = 2 ** Math.max(0, bits - 1) / 1e10;
  const limits = [60, 3600, 86400, 31557600, 31557600e6];
  const div = [1, 60, 3600, 86400, 31557600];
  if (s < 1) return `< 1 ${units[0]}`;
  for (let i = 0; i < limits.length; i++) {
    if (s < limits[i]) return `~${num(Math.round(s / div[i]), locale)} ${units[i]}`;
  }
  return s < 31557600e6 * 13800 ? `~${num(Math.round(s / 31557600e6), locale)} ${units[5]}` : forever;
}

export function PassphraseTool() {
  const { passphrase: t, strength: st } = useTools();
  const { locale } = useI18n();
  const [count, setCount] = useState(6); // 6 EFF words ≈ 78 bits, enough for a master password
  const [words, setWords] = useState<string[] | null>(null);
  const [sep, setSep] = useState<Sep>("-");
  const [cap, setCap] = useState(true);
  const [withNum, setWithNum] = useState(true);
  const [value, setValue] = useState("");

  useEffect(() => {
    let live = true;
    loadWords().then((w) => live && setWords(w));
    return () => {
      live = false;
    };
  }, []);

  const generate = useCallback(() => {
    if (!words) return;
    const picked = Array.from({ length: count }, () => {
      const w = words[randomIndex(words.length)];
      return cap ? w[0].toUpperCase() + w.slice(1) : w;
    });
    if (withNum) {
      const idx = randomIndex(picked.length);
      picked[idx] = `${picked[idx]}${randomIndex(100)}`;
    }
    setValue(picked.join(sep));
  }, [words, count, sep, cap, withNum]);

  useEffect(() => {
    generate();
  }, [generate]);

  const pool = words?.length ?? 7776;
  const bits = Math.round(count * Math.log2(pool) + (withNum ? Math.log2(100 * count) : 0));

  return (
    <Bench
      controls={
        <>
          <Field label={t.words}>
            <Segmented
              value={count}
              onChange={setCount}
              options={[
                { v: 4, label: "4" },
                { v: 5, label: "5" },
                { v: 6, label: "6" },
                { v: 7, label: "7" },
                { v: 8, label: "8" },
                { v: 10, label: "10" },
              ]}
            />
          </Field>
          <Field label={t.separator}>
            <Segmented
              value={sep}
              onChange={setSep}
              options={[
                { v: "-", label: t.sepHyphen },
                { v: ".", label: t.sepDot },
                { v: "_", label: t.sepUnderscore },
                { v: " ", label: t.sepSpace },
              ]}
            />
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Toggle on={cap} onChange={setCap}>
              {t.capitalize}
            </Toggle>
            <Toggle on={withNum} onChange={setWithNum}>
              {t.includeNumber}
            </Toggle>
          </div>
          <Btn onClick={generate} disabled={!words}>{t.generate}</Btn>
          <p className="text-sm text-muted">{t.tip}</p>
        </>
      }
      readout={
        <div className="grid gap-6">
          <Out label={t.output} value={value || "…"} big tone="text-accent-hi" />
          <div className="grid gap-3">
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <span className="text-dot">{t.strength}</span>
              <span className="font-semibold">{st.levels[levelOf(bits)]}</span>
            </div>
            <Meter level={levelOf(bits)} />
          </div>
          <Rows
            rows={[
              [t.entropy, fmt(t.bits, { n: bits })],
              [t.pool, fmt(t.poolValue, { n: num(pool, locale), words: count })],
              [t.crack, crackTime(bits, t.units, t.forever, locale)],
            ]}
          />
        </div>
      }
    />
  );
}
