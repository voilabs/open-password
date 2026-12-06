/** Cihaz bağlama kodu: token'ı her cihazda yeniden üretmeden kurulum. */

import { useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { readLinkCode, type LinkPayload } from '@core/link';
import { storageLabel } from '@core/storage';
import { t } from '../../shared/i18n';
import { send } from '../../shared/messages';
import { Button, ErrorText, Field, PasswordInput, Spinner, TextArea } from '../../ui/ui';
import { requestOriginPermission } from './StorageForm';

/** Kurulum: başka cihazda oluşturulan kodu ana parolayla açıp aynı depoya bağlanır. */
export function LinkCodeForm({ onDone }: { onDone: () => void }): JSX.Element {
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [payload, setPayload] = useState<LinkPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const decode = (): void => {
    setErr('');
    setBusy(true);
    readLinkCode(code, pw)
      .then(setPayload)
      .catch((e2: Error) => setErr(e2.name === 'WrongPasswordError' ? t('linkWrongPassword') : t('linkInvalid')))
      .finally(() => setBusy(false));
  };

  const connect = (): void => {
    if (!payload) return;
    setErr('');
    const s = payload.storage;
    const origin =
      s.kind === 'webdav' || s.kind === 'desktop' ? new URL(s.url).origin : s.kind === 'gitlab' && !s.baseUrl.startsWith('https://gitlab.com') ? new URL(s.baseUrl).origin : null;
    const perm = requestOriginPermission(origin); // tıklamayla aynı anda
    setBusy(true);
    void perm
      .then(async () => {
        if (payload.name) await send('vaults:rename', { id: (await send('getState', {})).activeVault, name: payload.name });
        await send('setup', { storage: s, masterPassword: pw, createNew: false });
        onDone();
      })
      .catch((e2: Error) => setErr(e2.message))
      .finally(() => setBusy(false));
  };

  if (payload) {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl bg-line/[0.045] p-3 text-[13px]">
          {payload.name && <div className="font-semibold">{payload.name}</div>}
          <div className="font-mono text-[12px] text-muted">{storageLabel(payload.storage)}</div>
        </div>
        <ErrorText>{err}</ErrorText>
        <Button className="w-full" disabled={busy} onClick={connect}>
          {busy ? <Spinner /> : null} {t('setupConnectVault')}
        </Button>
      </div>
    );
  }

  return (
    // Kurulum ekranı zaten bir <form>; iç içe form olmasın diye düğmeyle çalışır
    <div className="space-y-3.5">
      <Field label={t('linkCodeLabel')} hint={t('linkCodeHint')}>
        <TextArea value={code} onChange={(e) => setCode(e.target.value)} rows={3} required className="font-mono text-[11px]" placeholder="opw-link:1.…" />
      </Field>
      <Field label={t('pkMasterPwPlaceholder')}>
        <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} required />
      </Field>
      <ErrorText>{err}</ErrorText>
      <Button className="w-full" disabled={busy || !code || !pw} onClick={decode}>
        {busy ? (
          <>
            <Spinner /> {t('setupDerivingKey')}
          </>
        ) : (
          t('linkOpen')
        )}
      </Button>
    </div>
  );
}

/** Ayarlar: yeni cihaz için kod + QR. */
export function LinkDeviceCard(): JSX.Element {
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);

  const show = (e: FormEvent): void => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    send('link:create', { masterPassword: pw })
      .then(async ({ code: c }) => {
        setCode(c);
        setPw('');
        setQr(await QRCode.toDataURL(c, { width: 240, margin: 2, errorCorrectionLevel: 'M' }));
      })
      .catch((e2: Error) => setErr(e2.message))
      .finally(() => setBusy(false));
  };

  if (code) {
    return (
      <div className="space-y-3">
        <div className="flex gap-4">
          {qr && <img src={qr} alt="" width={140} height={140} className="shrink-0 rounded-xl bg-white" />}
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-[12px] leading-snug text-muted">{t('linkShownHint')}</p>
            <div className="max-h-[72px] overflow-y-auto break-all rounded-xl bg-line/[0.06] p-2 font-mono text-[10.5px] select-all">{code}</div>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => { setCode(''); setQr(''); }}>
            {t('linkHide')}
          </Button>
          <Button onClick={() => void navigator.clipboard.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
            {copied ? t('copied') : t('linkCopy')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={show} className="space-y-3">
      <Field label={t('settingsCurrentMasterPw')}>
        <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} required />
      </Field>
      <ErrorText>{err}</ErrorText>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy || !pw}>
          {busy ? <Spinner /> : null} {t('linkShow')}
        </Button>
      </div>
    </form>
  );
}
