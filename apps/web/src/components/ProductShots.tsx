import { motion, useInView } from "motion/react";
import { type ReactNode, useRef } from "react";
import { EASE } from "@/components/Motion";

/* ---------------------------------------------------------------
   Real screenshots of the extension, the phone apps, the desktop
   app and the command line, framed and brought in on scroll. They
   are pictures, so they stay out of the a11y tree.
   --------------------------------------------------------------- */

/* in-view trigger shared by the animated views */
function useSeen<T extends Element>(amount = 0.4) {
  const ref = useRef<T>(null);
  const seen = useInView(ref, { once: true, amount });
  return [ref, seen] as const;
}

const rise = (seen: boolean, delay: number, y = 16) => ({
  initial: { opacity: 0, y },
  animate: seen ? { opacity: 1, y: 0 } : { opacity: 0, y },
  transition: { duration: 0.7, ease: EASE, delay },
});

function Frame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div aria-hidden="true" className={`relative select-none ${className}`}>{children}</div>;
}

/* a real screenshot, saved at 2x in public/shots */
function Shot({ src, w, h, className = "", alt = "" }: { src: string; w: number; h: number; className?: string; alt?: string }) {
  return <img src={`/shots/${src}`} width={w / 2} height={h / 2} alt={alt} loading="lazy" decoding="async" className={`block h-auto w-full ${className}`} />;
}

const lift = "shadow-[0_30px_80px_-40px_oklch(15%_0.01_286/0.55)]";

/* ================= browser extension ================= */

export function ExtensionShot() {
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    <Frame className="w-full">
      <div ref={ref} className="relative pb-16 sm:pb-24 lg:pr-28">
        {/* a browser on Google's sign-in page, with the inline card the extension shows */}
        <motion.div className={`overflow-hidden rounded-[18px] bg-card ring-1 ring-ink/10 ${lift}`} {...rise(seen, 0, 24)}>
          <div className="flex items-center gap-3 border-b border-ink/10 bg-paper px-4 py-2.5">
            <span className="flex gap-1.5">
              <span className="size-2.5 rounded-full bg-ink/15" />
              <span className="size-2.5 rounded-full bg-ink/15" />
              <span className="size-2.5 rounded-full bg-ink/15" />
            </span>
            <span className="flex h-7 flex-1 items-center rounded-full bg-card px-4 font-mono text-[0.75rem] text-muted">accounts.google.com</span>
            <img src="/logo.png" alt="" className="size-6 rounded-[6px]" />
          </div>
          <Shot src="extension-google.webp" w={2560} h={1240} />
        </motion.div>
        {/* the toolbar popup, opened over the page */}
        <motion.div
          className={`absolute right-0 bottom-0 hidden w-[52%] overflow-hidden rounded-[18px] ring-1 ring-ink/10 sm:block ${lift}`}
          initial={{ opacity: 0, y: 40 }}
          animate={seen ? { opacity: 1, y: 0 } : { opacity: 0, y: 40 }}
          transition={{ type: "spring", stiffness: 200, damping: 26, delay: 0.35 }}
        >
          <Shot src="extension-popup.webp" w={1560} h={1160} />
        </motion.div>
      </div>
    </Frame>
  );
}

/* ================= phones ================= */

/* a screenshot from the phone, inside a plain bezel */
function Phone({ src, h, className = "" }: { src: string; h: number; className?: string }) {
  return (
    <div className={`rounded-[40px] bg-ink p-[7px] ${lift} ${className}`}>
      <div className="overflow-hidden rounded-[33px] bg-paper">
        <Shot src={src} w={899} h={h} />
      </div>
    </div>
  );
}

export function PhoneShot({ kind = "ios" }: { kind?: "ios" | "android" }) {
  const [ref, seen] = useSeen<HTMLDivElement>(0.3);
  const h = kind === "ios" ? 1880 : 1788;
  // the vault in the middle, unlocking and a login with its 2FA code on either side
  const screens = [
    [`${kind}-lock.webp`, "hidden sm:block translate-y-10"],
    [`${kind}-list.webp`, ""],
    [`${kind}-detail.webp`, "translate-y-10"],
  ] as const;
  return (
    <Frame className="w-full">
      <div ref={ref} className="mx-auto grid max-w-[760px] grid-cols-2 gap-4 pb-12 sm:grid-cols-3 sm:gap-6">
        {screens.map(([src, cls], i) => (
          <motion.div key={src} className={cls} {...rise(seen, 0.12 * i, 30)}>
            <Phone src={src} h={h} />
          </motion.div>
        ))}
      </div>
    </Frame>
  );
}

/* ================= desktop app ================= */

export function DesktopShot() {
  const [ref, seen] = useSeen<HTMLDivElement>(0.3);
  const panels = [
    ["desktop-list.webp", "translate-y-6"],
    ["desktop-detail.webp", ""],
    ["desktop-2fa.webp", "translate-y-10"],
  ] as const;
  return (
    <Frame className="w-full">
      {/* the tray panel, three of its screens side by side */}
      <div ref={ref} className="grid grid-cols-2 gap-4 pb-10 sm:grid-cols-3 sm:gap-6">
        {panels.map(([src, offset], i) => (
          <motion.div key={src} className={`${offset} ${i === 2 ? "hidden sm:block" : ""}`} {...rise(seen, 0.12 * i, 30)}>
            <Shot src={src} w={784} h={1280} className={`rounded-[20px] ${lift}`} />
          </motion.div>
        ))}
      </div>
    </Frame>
  );
}

/* ================= command line ================= */

export function CliShot() {
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    <Frame className="w-full">
      <div ref={ref} className="relative pb-16 sm:pb-28 lg:pr-24">
        {/* the full-screen interface, then the same commands typed in a shell */}
        <motion.div {...rise(seen, 0, 24)}>
          <Shot src="cli-list.webp" w={1748} h={1194} />
        </motion.div>
        <motion.div
          className="absolute right-0 bottom-0 hidden w-[56%] sm:block"
          initial={{ opacity: 0, y: 40 }}
          animate={seen ? { opacity: 1, y: 0 } : { opacity: 0, y: 40 }}
          transition={{ type: "spring", stiffness: 200, damping: 26, delay: 0.35 }}
        >
          <Shot src="cli-script.webp" w={1376} h={872} />
        </motion.div>
      </div>
    </Frame>
  );
}

export function PlatformShot({ slug }: { slug: string }) {
  if (slug === "browser-extension") return <ExtensionShot />;
  if (slug === "android") return <PhoneShot kind="android" />;
  if (slug === "ios") return <PhoneShot kind="ios" />;
  if (slug === "desktop-app") return <DesktopShot />;
  if (slug === "cli") return <CliShot />;
  return null;
}

export const hasShot = (slug: string) => ["browser-extension", "android", "ios", "desktop-app", "cli"].includes(slug);
