import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_PASSWORD_OPTIONS, estimateEntropy, generatePassword, type PasswordOptions } from '@core/generator';
import { t } from '../../shared/i18n';
import { IconRefresh } from '../../ui/icons';
import { Button, IconButton, KeyStrength } from '../../ui/ui';

type Toggle = Exclude<keyof PasswordOptions, 'length'>;

function getToggles(): ReadonlyArray<readonly [Toggle, string]> {
  return [
    ['lowercase', 'abc'],
    ['uppercase', 'ABC'],
    ['digits', '123'],
    ['symbols', '#$&'],
    ['excludeAmbiguous', t('excludeAmbiguous')],
  ];
}

function strength(bits: number): { label: string; level: 1 | 2 | 3 | 4 } {
  if (bits >= 100) return { label: t('strengthVeryStrong'), level: 4 };
  if (bits >= 75) return { label: t('strengthStrong'), level: 3 };
  if (bits >= 50) return { label: t('strengthMedium'), level: 2 };
  return { label: t('strengthWeak'), level: 1 };
}

/** Rakam/sembolleri renklendirerek okunabilir gösterir. */
function Colored({ value }: { value: string }): JSX.Element {
  return (
    <>
      {[...value].map((c, i) => (
        <span key={i} className={/\d/.test(c) ? 'text-muted' : /[^a-z0-9]/i.test(c) ? 'text-accent' : ''}>
          {c}
        </span>
      ))}
    </>
  );
}

export function PasswordGenerator({ onUse, useLabel = t('useThisPassword') }: { onUse: (pw: string) => void; useLabel?: string }): JSX.Element {
  const [opts, setOpts] = useState<PasswordOptions>(DEFAULT_PASSWORD_OPTIONS);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');

  const regen = useCallback(() => {
    try {
      setPw(generatePassword(opts));
      setErr('');
    } catch (e) {
      setPw('');
      setErr((e as Error).message);
    }
  }, [opts]);
  useEffect(regen, [regen]);

  const s = strength(estimateEntropy(opts));

  return (
    <div className="animate-in space-y-3 rounded-2xl border hairline bg-line/[0.03] p-3">
      <div className="flex items-start gap-1">
        <div className="min-h-[3rem] flex-1 break-all font-mono text-[16px] leading-relaxed tracking-wide">
          {pw ? <Colored value={pw} /> : <span className="text-danger">{err}</span>}
        </div>
        <IconButton label={t('regenerate')} onClick={regen}>
          <IconRefresh size={15} />
        </IconButton>
      </div>

      <KeyStrength level={s.level} label={s.label} meta={<span className="font-mono"> · {t('entropyBits', estimateEntropy(opts))}</span>} />

      <div className="flex items-center gap-3">
        <span className="w-6 text-right font-mono text-xs text-muted">{opts.length}</span>
        <input
          type="range"
          min={8}
          max={64}
          value={opts.length}
          className="h-1 flex-1 cursor-pointer accent-[rgb(var(--accent))]"
          onChange={(e) => setOpts({ ...opts, length: Number(e.target.value) })}
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {getToggles().map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setOpts({ ...opts, [k]: !opts[k] })}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
              opts[k] ? 'border-transparent bg-fg text-bg' : 'hairline text-muted hover:text-fg'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <Button className="w-full" disabled={!pw} onClick={() => onUse(pw)}>
        {useLabel}
      </Button>
    </div>
  );
}
