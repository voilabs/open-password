/**
 * 2FA kodu kartı (sağ üstte): sayfada tek kullanımlık kod alanı görününce çıkar.
 * Kod "123 456" biçiminde canlı gösterilir; üstüne basınca alana doldurulur
 * (otomatik gönderme açıksa form da gönderilir). Kod bu izole iframe'de hesaplanır;
 * sayfaya yalnızca kullanıcı tıklayınca, background üzerinden ve site eşleşiyorsa gider.
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { TotpConfig } from '@core/types';
import { useTotp } from '../popup/hooks/useTotp';
import { t as tr } from '../shared/i18n';
import { send, type OtpItem, type OtpPrompt } from '../shared/messages';
import { Spinner, useTransientError } from '../ui/ui';
import { CardHeader, MasterField, SABER_MS, Saber, Shell, btnPrimary, cardBox, close, groupBox, useEscape } from './common';
import { Avatar } from '../ui/brand';
import { IconCheck } from '../ui/icons';

const R = 15;
const C = 2 * Math.PI * R;

/** "123456" → "123 456", "12345678" → "1234 5678" */
function group(code: string): string {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)} ${code.slice(half)}`;
}

function CodeButton({ item, cfg, busy, done, onFill, host }: { host: string; item: OtpItem; cfg: TotpConfig; busy: boolean; done: boolean; onFill: () => void }): JSX.Element | null {
  const t = useTotp(cfg);
  if (!t) return null;
  const urgent = t.remaining <= 5;
  const ring = (
    <div className="relative grid h-9 w-9 shrink-0 place-items-center">
      <svg width="36" height="36" viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="18" cy="18" r={R} fill="none" strokeWidth="3" className="stroke-line/10" />
        <circle
          cx="18"
          cy="18"
          r={R}
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * t.progress}
          className={`transition-[stroke-dashoffset] duration-1000 ease-linear ${urgent ? 'stroke-danger' : 'stroke-accent'}`}
        />
      </svg>
      <span className={`text-[11px] font-semibold tabular-nums ${urgent ? 'text-danger' : 'text-muted'}`}>{t.remaining}</span>
    </div>
  );
  return (
    <div>
      <div className={groupBox}>
        <div className="op-shape flex items-center gap-3 rounded-full bg-line/[0.07] py-2 pl-2 pr-5">
          <Avatar name={item.title} url={`https://${host}`} size={40} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-medium text-fg">{item.title}</div>
            {item.username && <div className="truncate text-[12px] text-muted">{item.username}</div>}
          </div>
        </div>
        <div className="op-shape flex items-center gap-3 rounded-full bg-line/[0.07] py-2 pl-5 pr-2">
          <div className={`min-w-0 flex-1 font-mono text-[24px] font-medium leading-tight tracking-[0.12em] tabular-nums ${urgent ? 'text-danger' : 'text-fg'}`}>
            {group(t.code)}
          </div>
          {ring}
        </div>
      </div>
      <button type="button" onClick={onFill} disabled={busy} title={tr('otpClickToFill')} className={`${btnPrimary} mt-2.5 h-10 w-full ${done ? 'disabled:!opacity-100' : ''}`}>
        {busy ? done ? <IconCheck size={16} /> : <Spinner size={12} /> : tr('fill')}
      </button>
    </div>
  );
}

export function OtpCard(): JSX.Element {
  const [prompt, setPrompt] = useState<OtpPrompt | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pw, setPw] = useState('');
  const [err, setErr] = useTransientError();
  const dismiss = useCallback(() => close(), []);
  useEscape(dismiss);

  const load = useCallback((): void => {
    send('inline:otp-state', {}).then(
      (p) => (p.status === 'unlocked' && p.items.length === 0 ? close() : setPrompt(p)),
      () => close(),
    );
  }, []);
  useEffect(load, [load]);

  const fill = async (item: OtpItem): Promise<void> => {
    setBusy(item.id);
    setErr('');
    try {
      const r = await send('inline:otp-fill', { entryId: item.id });
      if (!r.filled) throw new Error(tr('otpNoCodeField'));
      // Bildirim yerine kart yerinde kalır; kenarında onay ışığı döner
      setDone(true);
      setTimeout(() => close(false, true), SABER_MS);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  };

  const unlock = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy('unlock');
    setErr('');
    try {
      await send('inline:unlock', { masterPassword: pw });
      setPw('');
      load();
    } catch (e2) {
      setErr((e2 as Error).message);
      setPw('');
    } finally {
      setBusy(null);
    }
  };

  if (!prompt) return <Shell>{null}</Shell>;
  const site = prompt.host.replace(/^www\./, '');

  return (
    <Shell>
      <div className={cardBox}>
        <CardHeader title={tr('otpTitle')} sub={site} onClose={dismiss} />

        {prompt.status === 'locked' && (
          <form onSubmit={(e) => void unlock(e)} className="flex">
            <MasterField value={pw} onChange={setPw} busy={busy === 'unlock'} placeholder={tr('otpMasterPwToView')} />
          </form>
        )}

        {prompt.status === 'unlocked' && (
          <div className="space-y-3">
            {prompt.items.map((it) => (
              <CodeButton key={it.id} host={prompt.host} item={it} cfg={it.totp} busy={busy === it.id} done={done} onFill={() => void fill(it)} />
            ))}
          </div>
        )}
        {err && <p className="mt-2 px-2 text-[12px] text-danger">{err}</p>}
        {done && <Saber />}
        <span className="sr-only" role="status">
          {done ? tr('otpFilled') : ''}
        </span>
      </div>
    </Shell>
  );
}
