import { useCallback, useEffect, useState } from "react";
import { Bench, Btn, Field, Flash, inputCls, Out, randomIndex, Segmented } from "@/components/tools/kit";
import { fmt, useTools } from "@/lib/i18n";

const ADJ = [
  "amber", "brisk", "calm", "clear", "coral", "crisp", "daring", "deep", "eager", "early",
  "fair", "fast", "firm", "fleet", "fresh", "gentle", "glad", "golden", "grand", "green",
  "happy", "hardy", "keen", "kind", "lively", "lucky", "lunar", "mellow", "merry", "mild",
  "mint", "misty", "modern", "noble", "north", "olive", "open", "outer", "plain", "prime",
  "proud", "pure", "quick", "quiet", "rapid", "ready", "river", "royal", "rustic", "safe",
];
const NOUN = [
  "acorn", "anchor", "arrow", "badger", "bamboo", "beacon", "birch", "bison", "brook", "canyon",
  "cedar", "cliff", "cloud", "clover", "comet", "copper", "creek", "crown", "daisy", "delta",
  "eagle", "ember", "falcon", "finch", "fjord", "flame", "flora", "forest", "fox", "glacier",
  "grove", "harbor", "hawk", "hazel", "heron", "horizon", "island", "jade", "kestrel", "lagoon",
  "larch", "lark", "leaf", "lichen", "maple", "meadow", "mesa", "moon", "moss", "nebula",
];
const ALNUM = "abcdefghijklmnopqrstuvwxyz0123456789";
const CONS = "bcdfghjklmnpqrstvwxz";
const VOW = "aeiou";

type Style = "words" | "random" | "pronounce";

function makeHandle(style: Style) {
  if (style === "words") {
    return `${ADJ[randomIndex(ADJ.length)]}_${NOUN[randomIndex(NOUN.length)]}${randomIndex(90) + 10}`;
  }
  if (style === "random") {
    return `u_${Array.from({ length: 10 }, () => ALNUM[randomIndex(ALNUM.length)]).join("")}`;
  }
  return Array.from({ length: 4 }, () => CONS[randomIndex(CONS.length)] + VOW[randomIndex(VOW.length)]).join("") + String(randomIndex(90) + 10);
}

export function UsernameTool() {
  const { kit, username: t } = useTools();
  const [tab, setTab] = useState<"handle" | "alias">("handle");
  const [style, setStyle] = useState<Style>("words");
  const [count, setCount] = useState(5);
  const [list, setList] = useState<string[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [email, setEmail] = useState("name@example.com");
  const [site, setSite] = useState("github");

  const generate = useCallback(() => {
    setList(Array.from({ length: count }, () => makeHandle(style)));
    setCopiedIdx(null);
  }, [style, count]);

  useEffect(() => {
    generate();
  }, [generate]);

  const at = email.indexOf("@");
  const validEmail = at > 0 && email.indexOf(".", at) > at + 1;
  const cleanSite = site.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
  const alias = validEmail && cleanSite ? `${email.slice(0, at)}+${cleanSite}${email.slice(at)}` : "";

  return (
    <Bench
      controls={
        <>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { v: "handle", label: t.tabHandle },
              { v: "alias", label: t.tabAlias },
            ]}
          />
          {tab === "handle" ? (
            <>
              <Field label={t.styleLabel}>
                <Segmented
                  value={style}
                  onChange={setStyle}
                  options={[
                    { v: "words", label: t.styleWords },
                    { v: "pronounce", label: t.stylePronounce },
                    { v: "random", label: t.styleRandom },
                  ]}
                />
              </Field>
              <Field label={t.countLabel}>
                <Segmented value={count} onChange={setCount} options={[{ v: 5, label: "5" }, { v: 10, label: "10" }, { v: 20, label: "20" }]} />
              </Field>
              <Btn onClick={generate}>{t.generateBtn}</Btn>
            </>
          ) : (
            <>
              <Field label={t.baseEmailLabel}>
                <input className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} spellCheck={false} />
              </Field>
              <Field label={t.siteLabel}>
                <input className={inputCls} value={site} onChange={(e) => setSite(e.target.value)} placeholder={t.sitePlaceholder} spellCheck={false} />
              </Field>
            </>
          )}
        </>
      }
      readout={
        tab === "handle" ? (
          <div className="grid gap-4">
            <span className="text-xs text-dot">{t.listTitle}</span>
            <ul className="m-0 grid list-none gap-2 p-0">
              {list.map((u, i) => (
                <li key={`${u}-${i}`} className="flex items-center justify-between gap-3 rounded-xl bg-paper/[0.06] px-4 py-3">
                  <code className="font-mono text-[1rem] text-paper">{u}</code>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(u);
                        setCopiedIdx(i);
                        setTimeout(() => setCopiedIdx(null), 1400);
                      } catch {}
                    }}
                    className="rounded-md px-2.5 py-1 text-xs font-medium text-dot transition-colors hover:bg-paper/10 hover:text-paper"
                  >
                    {copiedIdx === i ? kit.copied : kit.copy}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="grid gap-6">
            {!validEmail && <Flash msg={t.badEmail} />}
            <Out label={t.aliasOutput} value={alias} big tone="text-accent-hi" />
            {validEmail && <p className="text-sm text-dot">{fmt(t.aliasNote, { email })}</p>}
          </div>
        )
      }
    />
  );
}
