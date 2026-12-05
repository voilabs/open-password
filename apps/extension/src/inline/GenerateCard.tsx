/**
 * Sayfa içi şifre öneri kartı (?mode=generate).
 * Kayıt veya şifre değiştirme formunda kullanıcı şifre alanına girince, alanın hemen
 * altında açılır; güçlü bir şifre önerir ve tüm yeni şifre alanlarını (şifre + tekrar) doldurur.
 */

import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_PASSWORD_OPTIONS, estimateEntropy, generatePassword, type PasswordOptions } from '@core/generator';
import { t } from '../shared/i18n';
import { send } from '../shared/messages';
import { IconCheck, IconRefresh } from '../ui/icons';
import { KeyStrength, useTransientError } from '../ui/ui';
import { CardHeader, Shell, btnPrimary, cardBox, close, useEscape } from './common';


function strength(bits: number): { label: string; level: 1 | 2 | 3 | 4 } {
  if (bits >= 100) return { label: t('strengthVeryStrong'), level: 4 };
  if (bits >= 75) return { label: t('strengthStrong'), level: 3 };
  if (bits >= 50) return { label: t('strengthMedium'), level: 2 };
  return { label: t('strengthWeak'), level: 1 };
}

/** Rakam ve sembolleri renklendirir; her yeni şifrede karakterler sırayla belirir. */
function Colored({ value }: { value: string }): JSX.Element {
  return (
    <>
      {[...value].map((c, i) => (
        <span
          key={`${value}-${i}`}
          style={{ '--i': i } as React.CSSProperties}
          className={`inline-block ${/\d/.test(c) ? 'text-muted' : /[^a-z0-9]/i.test(c) ? 'text-muted' : ''}`}
        >
          {c}
        </span>
      ))}
    </>
  );
}

export function GenerateCard(): JSX.Element {
  const [opts, setOpts] = useState<PasswordOptions>({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 });
  const [password, setPassword] = useState(() => generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 }));
  const [spin, setSpin] = useState(0);
  const [copyOnFill, setCopyOnFill] = useState(true);
  const [done, setDone] = useState(false);
  const [err, setErr] = useTransientError();

  useEscape(() => close());

  useEffect(() => {
    try {
      void chrome.storage?.local?.get('cfg:prefs').then((r) => {
        const p = r?.['cfg:prefs'] as { copyGeneratedPassword?: boolean } | undefined;
        if (p?.copyGeneratedPassword !== undefined) setCopyOnFill(p.copyGeneratedPassword);
      });
    } catch {
      /* yoksay */
    }
  }, []);

  const regen = (next: PasswordOptions = opts): void => {
    setOpts(next);
    setSpin((n) => n + 1);
    try {
      setPassword(generatePassword(next));
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const s = useMemo(() => strength(estimateEntropy(opts)), [opts]);

  const apply = async (): Promise<void> => {
    setErr('');
    try {
      const r = await send('inline:generate-fill', { password });
      if (!r.filled) throw new Error(t('genNoPasswordField'));
      if (copyOnFill) await navigator.clipboard.writeText(password).catch(() => undefined);
      setDone(true);
      setTimeout(() => close(), 1100);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const toggle = (key: 'symbols' | 'digits'): void => {
    const next = { ...opts, [key]: !opts[key] };
    if (!next.lowercase && !next.uppercase && !next.digits && !next.symbols) return;
    regen(next);
  };

  const set = (n: number): void => regen({ ...opts, length: Math.min(Math.max(n, 8), 64) });

  return (
    <Shell>
      <div className={cardBox}>
        {/* Başlık */}
        <CardHeader
          title={t('genTitle')}
          sub={copyOnFill ? t('genSubCopy') : t('genSubNoCopy')}
          onClose={() => close()}
        />

        {/* Şifre: tek hap; tıklayınca doldurur */}
        <div className="mt-1 flex items-center gap-1 rounded-full bg-line/[0.06] py-1 pl-4 pr-1">
          <button
            type="button"
            onClick={() => void apply()}
            disabled={done}
            title={t('genUsePasswordTitle')}
            className="op-shape min-w-0 flex-1 py-1.5 text-left"
          >
            {done ? (
              <span className="animate-in flex items-center gap-2 text-[14px] font-medium text-ok">
                <IconCheck size={15} />
                {copyOnFill ? t('genFilledAndCopied') : t('genFilled')}
              </span>
            ) : err ? (
              <span className="text-[13px] text-danger">{err}</span>
            ) : (
              <code className="block truncate font-mono text-[15px] tracking-wide text-fg">
                <Colored value={password} />
              </code>
            )}
          </button>
          {!done && (
            <button
              type="button"
              onClick={() => regen()}
              aria-label={t('regenerate')}
              title={t('regenerate')}
              className="grid h-8 w-8 shrink-0 place-items-center text-muted transition-colors hover:bg-line/[0.08] hover:text-fg"
            >
              <IconRefresh size={15} style={{ transform: `rotate(${spin * 180}deg)` }} className="transition-transform duration-500 ease-spring" />
            </button>
          )}
        </div>

        {/* Uzunluk kaydırıcısı + güç */}
        <div className="px-3 pt-3">
          <div className="flex items-center justify-between text-[12px] text-muted">
            <span>{t('genLength')}</span>
            <span className="font-mono tabular-nums text-fg">{opts.length}</span>
          </div>
          <input
            type="range"
            min={8}
            max={64}
            value={opts.length}
            onChange={(e) => set(Number(e.target.value))}
            aria-label={t('genLength')}
            className="op-range mt-2 w-full"
            style={{ background: `linear-gradient(to right, rgb(var(--accent)) ${((opts.length - 8) / 56) * 100}%, rgb(var(--line) / 0.12) 0)` }}
          />
          <div className="mt-2">
            <KeyStrength level={s.level} label={s.label} />
          </div>
        </div>

        {/* Seçenekler + kullan */}
        <div className="flex items-center gap-1.5 px-1 pb-1 pt-3 text-[12px]">
          {(
            [
              ['digits', '123'],
              ['symbols', '#$&'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={opts[k]}
              onClick={() => toggle(k)}
              className={`h-9 px-4 font-mono transition-colors duration-200 ${
                opts[k] ? 'bg-line/[0.1] text-fg' : 'text-muted hover:bg-line/[0.05] hover:text-fg'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            disabled={done}
            onClick={() => void apply()}
            className={`ml-auto h-10 ${btnPrimary}`}
          >
            {t('genUse')}
          </button>
        </div>
      </div>
    </Shell>
  );
}
