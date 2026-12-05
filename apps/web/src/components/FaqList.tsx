import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useState } from "react";
import { EASE, Rule } from "@/components/Motion";
import type { Faq } from "@/content/site";

/* a ruled list of questions; one answer open at a time, the plus turns into a cross */
export function FaqList({ items, title }: { items: Faq[]; title: ReactNode }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="grid gap-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-24">
      {title}
      <ul className="m-0 list-none border-b border-ink/15 p-0">
        {items.map(([q, a], i) => {
          const isOpen = open === i;
          return (
            <li key={q} className="relative">
              <Rule delay={0.05 * i} />
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : i)}
                className="group flex w-full items-center justify-between gap-6 py-6 text-left"
              >
                <span
                  className={`font-display text-[1.25rem] font-semibold tracking-[-0.022em] transition-colors group-hover:text-accent sm:text-[1.5625rem] ${isOpen ? "text-accent" : ""}`}
                >
                  {q}
                </span>
                <motion.span
                  aria-hidden="true"
                  animate={{ rotate: isOpen ? 45 : 0 }}
                  transition={{ duration: 0.3, ease: EASE }}
                  className="grid size-9 flex-none place-items-center text-accent"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </motion.span>
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    key="a"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.35, ease: EASE }}
                    className="overflow-hidden"
                  >
                    <p className="max-w-[56ch] pb-6 text-muted">{a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
