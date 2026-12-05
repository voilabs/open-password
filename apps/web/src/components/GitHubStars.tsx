import { animate, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { REPOSITORY_API } from "@/content/downloads";
import { EASE } from "@/components/Motion";

const CACHE = "op.stars";
let pending: Promise<number | null> | null = null;

/* the repository's star count, asked once per visit (GitHub allows 60 unsigned requests an hour) */
function fetchStars(): Promise<number | null> {
  const cached = sessionStorage.getItem(CACHE);
  if (cached) return Promise.resolve(Number(cached));
  pending ??= fetch(REPOSITORY_API, { headers: { Accept: "application/vnd.github+json" } })
    .then((r) => (r.ok ? r.json() : null))
    .then((r: { stargazers_count?: number } | null) => {
      if (typeof r?.stargazers_count !== "number") return null;
      sessionStorage.setItem(CACHE, String(r.stargazers_count));
      return r.stargazers_count;
    })
    .catch(() => null);
  return pending;
}

const compact = (n: number, locale: string) =>
  n < 1000 ? String(n) : new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(n);

/* counts up from zero once the number arrives; renders nothing until then */
export function GitHubStars({ locale = "en" }: { locale?: string }) {
  const reduce = useReducedMotion();
  const [stars, setStars] = useState<number | null>(null);
  const [shown, setShown] = useState(0);
  useEffect(() => { void fetchStars().then(setStars); }, []);
  useEffect(() => {
    if (stars === null) return;
    if (reduce || stars === 0) { setShown(stars); return; }
    const c = animate(0, stars, { duration: 1.6, ease: EASE, onUpdate: (n) => setShown(Math.round(n)) });
    return () => c.stop();
  }, [stars, reduce]);
  if (stars === null) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[0.8125rem] font-semibold tabular-nums" aria-label={`${stars} GitHub stars`}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2.5l2.94 6.06 6.56.92-4.78 4.6 1.17 6.52L12 17.5l-5.89 3.1 1.17-6.52L2.5 9.48l6.56-.92L12 2.5z" />
      </svg>
      {compact(shown, locale)}
    </span>
  );
}
