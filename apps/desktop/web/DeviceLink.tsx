/* Device link codes: set up another device without creating a new token. */
import { useState } from 'react';
import QRCode from 'qrcode';
import { readLinkCode, type LinkPayload } from '../../../src/core/link';
import { copyText } from './platform';
import { useT } from './i18n';

/** Add vault → "Link code": open a code made on another device and connect to the same storage. */
export function LinkCodeFields({ onReady }: { onReady: (p: LinkPayload, password: string) => Promise<void> }) {
  const t = useT();
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    setErr('');
    setBusy(true);
    try {
      const p = await readLinkCode(code, pw);
      await onReady(p, pw);
    } catch (x) {
      const e = x as Error;
      setErr(e.name === 'WrongPasswordError' ? t('wrongPassword') : e.name === 'InvalidLinkCodeError' ? t('linkInvalid') : e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <label className="lbl">{t('linkCodeLabel')}<textarea className="field mono" rows={3} placeholder="opw-link:1.…" value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} /></label>
      <p className="muted small">{t('linkCodeHint')}</p>
      <label className="lbl">{t('masterPassword')}<input className="field" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" /></label>
      {err && <p className="err">{err}</p>}
      <button type="button" className="btn primary lg" disabled={busy || !code || !pw} onClick={() => void submit()}>{busy ? t('working') : t('connect')}</button>
    </>
  );
}

/** Settings → Link a new device: master password → code + QR. */
export function LinkDevice({ makeCode }: { makeCode: (password: string) => Promise<string> }) {
  const t = useT();
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const show = async () => {
    setErr('');
    setBusy(true);
    try {
      const c = await makeCode(pw);
      setCode(c);
      setPw('');
      setQr(await QRCode.toDataURL(c, { width: 240, margin: 2, errorCorrectionLevel: 'M' }));
    } catch (x) {
      const e = x as Error;
      setErr(e.name === 'WrongPasswordError' ? t('wrongPassword') : e.message);
    } finally {
      setBusy(false);
    }
  };
  if (code) {
    return (
      <div className="linkbox">
        {qr && <img src={qr} alt="" width={150} height={150} />}
        <div className="grow">
          <p className="muted small">{t('linkShownHint')}</p>
          <div className="linkcode">{code}</div>
          <div className="row gap">
            <button type="button" className="btn primary sm" onClick={() => void copyText(code, 120_000).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{copied ? t('copied') : t('linkCopy')}</button>
            <button type="button" className="btn ghost sm" onClick={() => { setCode(''); setQr(''); }}>{t('linkHide')}</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="row gap">
      <input className="field grow" type="password" placeholder={t('masterPassword')} value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && pw) void show(); }} autoComplete="off" />
      <button type="button" className="btn primary sm" disabled={busy || !pw} onClick={() => void show()}>{busy ? t('working') : t('linkShow')}</button>
      {err && <p className="err small">{err}</p>}
    </div>
  );
}
