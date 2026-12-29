import type { TotpConfig } from '@core/types';
import { t as tr } from '../../shared/i18n';
import { IconCopy } from '../../ui/icons';
import { CopyButton } from '../../ui/ui';
import { useTotp } from '../hooks/useTotp';

const R = 7;
const C = 2 * Math.PI * R;

/** Canlı 2FA kodu + dairesel geri sayım. */
export function TotpBadge({ config, onCopied }: { config: TotpConfig; onCopied?: () => void }): JSX.Element | null {
  const t = useTotp(config);
  if (!t) return null;
  const urgent = t.remaining <= 5;
  const half = Math.ceil(t.code.length / 2);
  return (
    <div className="inline-flex items-center gap-2 rounded-lg bg-line/[0.05] py-0.5 pl-2 pr-0.5">
      <svg width="16" height="16" viewBox="0 0 18 18" className="-rotate-90" aria-label={tr('totpSecondsLeft', t.remaining)}>
        <circle cx="9" cy="9" r={R} fill="none" strokeWidth="2.2" className="stroke-line/10" />
        <circle
          cx="9"
          cy="9"
          r={R}
          fill="none"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * t.progress}
          className={`transition-[stroke-dashoffset] duration-1000 ease-linear ${urgent ? 'stroke-danger' : 'stroke-accent2'}`}
        />
      </svg>
      <span className={`font-mono text-[13px] font-semibold tabular-nums tracking-wider ${urgent ? 'text-danger' : 'text-fg'}`}>
        {t.code.slice(0, half)}&thinsp;{t.code.slice(half)}
      </span>
      <span className="w-5 text-[10px] tabular-nums text-muted">{tr('totpSecondsShort', t.remaining)}</span>
      <CopyButton value={t.code} label={tr('totpCopyCode')} onCopied={onCopied}>
        <IconCopy size={14} />
      </CopyButton>
    </div>
  );
}
