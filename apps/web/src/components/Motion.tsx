import { animate, motion, useInView, useReducedMotion, type Variants } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";

export const EASE = [0.23, 1, 0.32, 1] as const;

/* a rule that draws itself from the left when it scrolls into view */
export function Rule({ delay = 0, className = "h-px bg-ink/15" }: { delay?: number; className?: string }) {
  return (
    <motion.span
      aria-hidden="true"
      className={`absolute inset-x-0 top-0 block origin-left ${className}`}
      initial={{ scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true, amount: 1 }}
      transition={{ duration: 0.9, ease: EASE, delay }}
    />
  );
}

/* content that rises in once, on view */
export function Reveal({
  children,
  delay = 0,
  y = 18,
  className,
  as = "div",
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  as?: "div" | "li" | "p";
}) {
  const C = motion[as];
  return (
    <C
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.35 }}
      transition={{ duration: 0.7, ease: EASE, delay }}
    >
      {children}
    </C>
  );
}

/* a display heading whose lines slide up out of a mask, one after another */
export function Lines({
  lines,
  className,
  as = "h2",
  onLoad = false,
  delay = 0,
}: {
  lines: ReactNode[];
  className?: string;
  as?: "h1" | "h2";
  onLoad?: boolean;
  delay?: number;
}) {
  const Tag = as;
  // watch the heading itself: the masked lines are clipped, so they never count as in view
  const ref = useRef<HTMLHeadingElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  const show = onLoad || seen;
  return (
    <Tag ref={ref} className={className}>
      {lines.map((l, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lines are static
        // the padding leaves room for the dots of Ü/Ö on top and descenders and the ç/ş cedilla below
        <span key={i} className="-mt-[0.2em] -mb-[0.22em] block overflow-clip pt-[0.2em] pb-[0.22em]">
          <motion.span
            className="block"
            initial={{ y: "130%" }}
            animate={{ y: show ? "0%" : "130%" }}
            // later lines follow a little closer, so the group reads as one motion
            transition={{ duration: 0.85, ease: EASE, delay: delay + i * (0.1 - i * 0.015) }}
          >
            {l}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}

/* a number that counts up the first time it is seen; SSR shows the final value */
export function CountUp({ to, locale = "tr-TR" }: { to: number; locale?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 1 });
  const reduce = useReducedMotion();
  const [v, setV] = useState(to);
  useEffect(() => {
    if (!seen || reduce) return;
    const c = animate(0, to, { duration: 1.4, ease: EASE, onUpdate: (n) => setV(Math.round(n)) });
    return () => c.stop();
  }, [seen, reduce, to]);
  return (
    <span ref={ref} className="tabular-nums">
      {v.toLocaleString(locale)}
    </span>
  );
}

/* hover variants shared by links and buttons: parent sets "rest" / "hover" */
export const nudge: Variants = { rest: { x: 0 }, hover: { x: 4 } };
const underline: Variants = { rest: { scaleX: 0, originX: 1 }, hover: { scaleX: 1, originX: 0 } };

export function Arrow() {
  return (
    <motion.svg
      variants={nudge}
      transition={{ duration: 0.22, ease: EASE }}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </motion.svg>
  );
}

/* a text link that grows a purple underline on hover */
export function NavLink({
  href,
  children,
  className = "text-muted hover:text-ink",
  line = "bg-accent",
}: {
  href: string;
  children: ReactNode;
  className?: string;
  line?: string;
}) {
  return (
    <motion.a
      href={href}
      initial="rest"
      animate="rest"
      whileHover="hover"
      className={`relative text-sm no-underline transition-colors ${className}`}
    >
      {children}
      <motion.span
        aria-hidden="true"
        variants={underline}
        transition={{ duration: 0.26, ease: EASE }}
        className={`absolute inset-x-0 -bottom-1 block h-[1.5px] ${line}`}
      />
    </motion.a>
  );
}

/* the square buttons: the arrow nudges on hover, the block gives on press */
// [solid, quiet] per surface the button sits on
export const SQ = {
  light: ["bg-accent text-accent-ink hover:bg-accent-hi", "bg-paper-2 text-ink hover:bg-paper-3"],
  dark: ["bg-accent text-accent-ink hover:bg-accent-hi", "bg-paper/10 text-paper hover:bg-paper/20"],
  accent: ["bg-paper text-accent hover:bg-paper-2", "bg-accent-ink/15 text-accent-ink hover:bg-accent-ink/25"],
} as const;

export function Sq({
  href,
  children,
  solid = false,
  tone = "light",
}: {
  href: string;
  children: ReactNode;
  solid?: boolean;
  tone?: keyof typeof SQ;
}) {
  return (
    <motion.a
      href={href}
      initial="rest"
      animate="rest"
      whileHover="hover"
      whileTap={{ scale: 0.98 }}
      transition={{ duration: 0.16, ease: EASE }}
      className={`flex min-h-16 flex-1 items-end justify-between gap-4 p-4 font-medium no-underline transition-colors ${SQ[tone][solid ? 0 : 1]}`}
    >
      {children}
      <Arrow />
    </motion.a>
  );
}
