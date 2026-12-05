import { useState, type FormEvent } from 'react';
import type { Vault } from '../../../src/core/vault';
import { emptyEntryInput } from '../../../src/core/vault';
import { generatePassword } from '../../../src/core/generator';
import { parseTotpInput } from '../../../src/core/totp';
import { native } from './platform';
import { ScreenQrCapture } from './ScreenQrCapture';
import logo from './assets/logo.png';
import type { SyncState } from '../src/auto-sync';
import { useT } from './i18n';

export function QuickSave({ vault, name, syncState }: { vault: Vault; name: string; syncState?: SyncState }) {
  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');
  const [totp, setTotp] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const t = useT();
  const save = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      await vault.add({ ...emptyEntryInput(), title, username, password, urls: url.trim() ? [url.trim()] : [], ...(totp.trim() ? { totp: parseTotpInput(totp) } : {}) });
      setTitle(''); setUsername(''); setPassword(''); setUrl(''); setTotp(''); setSaved(true);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <section className="quick-save"><header><img src={logo} width={32} height={32} alt=""/><div className="grow"><b>{t('saveTo')}</b><small className="muted">{name}</small></div><button type="button" className="iconbtn" aria-label={t('closeQuickSave')} onClick={() => void native('hide_window')}>×</button></header>
    {saved ? <div className="quick-saved" role="status"><h2>{t('savedSecurely')}</h2><p className="muted">{!syncState ? t('savedLocalApp') : syncState === 'synced' ? t('savedSynced') : syncState === 'retrying' ? t('savedRetrying') : t('savedSyncing')}</p><button type="button" className="btn primary" onClick={() => void native('hide_window')}>{t('done')}</button><button type="button" className="btn ghost" onClick={() => setSaved(false)}>{t('saveAnother')}</button></div> : <form onSubmit={event => void save(event)}>
      <p className="muted small">{t('quickSaveIntro')}</p>
      <label className="lbl">{t('appOrSite')}<input className="field" autoFocus required value={title} onChange={e => setTitle(e.target.value)}/></label>
      <label className="lbl">{t('userOrEmail')}<input className="field" value={username} onChange={e => setUsername(e.target.value)} autoComplete="off"/></label>
      <label className="lbl">{t('password')}<div className="fbox"><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password"/><button type="button" className="btn ghost xs" onClick={() => setPassword(generatePassword())}>{t('generate')}</button></div></label>
      <label className="lbl">{t('websiteOptional')}<input className="field" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…"/></label>
      <details><summary>{t('twoFaOptional')}</summary><label className="lbl">{t('secretOrUri')}<input className="field" type="password" value={totp} onChange={e => setTotp(e.target.value)}/></label><ScreenQrCapture onValue={setTotp} onError={setError}/></details>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? t('saving') : t('saveLogin')}</button>
    </form>}
  </section>;
}
