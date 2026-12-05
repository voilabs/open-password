import { DOWNLOADS } from "@/content/downloads";

export function DownloadLinks({ slug }: { slug: string }) {
  const item = DOWNLOADS[slug as keyof typeof DOWNLOADS];
  if (!item) return null;
  return <div className="mt-5 flex flex-wrap items-center gap-3" aria-label={`${item.label} availability`}>
    {item.live && item.url ? <a href={item.url} className="inline-flex min-h-12 items-center gap-3 rounded-full bg-accent px-5 py-3 text-sm font-medium text-accent-ink no-underline transition-colors hover:bg-accent-hi">{item.label}<span aria-hidden="true">↗</span></a>
      : <span className="inline-flex min-h-12 items-center gap-3 rounded-full bg-paper-2 px-5 py-3 text-sm text-muted"><b className="font-medium text-ink">{item.label}</b><span>Coming soon</span></span>}
    {slug === "cli" && <code className="inline-flex min-h-12 items-center rounded-full bg-paper-2 px-5 py-3 font-mono text-sm text-ink">npm install -g @voilabs/open-password</code>}
  </div>;
}
