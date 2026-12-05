import { useEffect, useState } from "react";
import { DESKTOP_FILES, DESKTOP_VERSION, DOWNLOADS, type DesktopFile } from "@/content/downloads";
import { SQ } from "@/components/Motion";
import { Arrow } from "@/components/Motion";
import { useUi } from "@/lib/i18n";

type Tone = keyof typeof SQ;

/* the installer that fits the visitor's system; Windows until the browser says otherwise */
function useDesktopFile(): DesktopFile {
  const [file, setFile] = useState<DesktopFile>("windows");
  useEffect(() => {
    const ua = navigator.userAgent;
    const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? "";
    if (/Mac/i.test(platform) || /Macintosh/.test(ua)) setFile("macArm");
    else if (/Linux|X11/i.test(platform + ua) && !/Android/i.test(ua)) setFile("appImage");
  }, []);
  return file;
}

const btn = "flex min-h-16 flex-1 items-end justify-between gap-4 p-4 font-medium no-underline transition-colors";

/* the hero's main button on a platform page: downloads the app, or says it is coming */
export function PlatformDownload({ slug, tone = "light" }: { slug: string; tone?: Tone }) {
  const ui = useUi();
  const file = useDesktopFile();
  const item = DOWNLOADS[slug as keyof typeof DOWNLOADS];
  if (!item) return null;
  if (!item.live) {
    return <span className={`${btn} ${SQ[tone][0]} pointer-events-none opacity-80`}>{item.label}<span className="text-sm opacity-80">{ui.common.comingSoon}</span></span>;
  }
  const href = slug === "desktop-app" ? DESKTOP_FILES[file].url : item.url;
  return (
    <a href={href} className={`${btn} ${SQ[tone][0]}`}>
      {ui.common.download}
      <Arrow />
    </a>
  );
}

/* the small print under that button: what you get, and the other ways in */
export function PlatformDownloadNote({ slug, tone = "light" }: { slug: string; tone?: Tone }) {
  const file = useDesktopFile();
  const muted = tone === "accent" ? "text-accent-muted" : tone === "dark" ? "text-dot" : "text-muted";
  const link = `underline decoration-current/40 underline-offset-4 ${tone === "accent" ? "hover:text-accent-ink" : tone === "dark" ? "hover:text-paper" : "hover:text-ink"}`;
  if (slug === "desktop-app") {
    const others = (Object.keys(DESKTOP_FILES) as DesktopFile[]).filter((k) => k !== file);
    const f = DESKTOP_FILES[file];
    return (
      <p className={`mt-4 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.8125rem] ${muted}`}>
        <span>{f.name} · {f.ext} · v{DESKTOP_VERSION}</span>
        {others.map((k) => <a key={k} href={DESKTOP_FILES[k].url} className={link}>{DESKTOP_FILES[k].name} · {DESKTOP_FILES[k].ext}</a>)}
      </p>
    );
  }
  if (slug === "cli") return <p className={`mt-4 font-mono text-[0.8125rem] ${muted}`}>$ npm install -g @voilabs/open-password</p>;
  const item = DOWNLOADS[slug as keyof typeof DOWNLOADS];
  if (item?.live) return <p className={`mt-4 font-mono text-[0.8125rem] ${muted}`}>{item.label}</p>;
  return null;
}

/* the platforms overview: one button per product */
export function DownloadLinks({ slug }: { slug: string }) {
  return (
    <div className="mt-6 max-w-[320px]">
      <div className="flex"><PlatformDownload slug={slug} /></div>
      <PlatformDownloadNote slug={slug} />
    </div>
  );
}
