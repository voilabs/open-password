import { useEffect, useState, type FormEvent } from 'react';
import { parseTotpInput, toOtpauthUri } from '@core/totp';
import type { TotpConfig, UUID, VaultEntry, VaultEntryInput } from '@core/types';
import type { UrlMatchMode } from '@core/url';
import { emptyEntryInput } from '@core/vault';
import { getUILanguage, t } from '../../shared/i18n';
import { send, type QrResume } from '../../shared/messages';
import { Avatar } from '../../ui/brand';
import { IconQr, IconKey, IconPlus, IconStar, IconTrash } from '../../ui/icons';
import { useConfirm } from '../../ui/confirm';
import { scanVisibleTab } from '../qr';
import { Button, ErrorText, Field, IconButton, Input, PasswordInput, Spinner, TextArea, useTransientError, Select } from '../../ui/ui';
import { PasswordGenerator } from '../components/PasswordGenerator';
import { TotpBadge } from '../components/TotpBadge';

interface Props {
  readonly entry: VaultEntry | null;
  readonly defaultUrl?: string | undefined;
  /** QR seçimi için sayfanın sekmesi */
  readonly tabId?: number | undefined;
  /** Sayfada QR seçiminden dönülüyorsa: taslak + sonuç */
  readonly resume?: QrResume | null | undefined;
  /** Kaydedilen kaydın id'si veya iptalde null. */
  readonly onClose: (savedId: UUID | null) => void;
}

function initialInput(entry: VaultEntry | null, defaultUrl?: string): VaultEntryInput {
  if (entry) {
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = entry;
    return rest;
  }
  const base = emptyEntryInput();
  if (!defaultUrl?.startsWith('http')) return base;
  const u = new URL(defaultUrl);
  const name = u.hostname.replace(/^www./, '').split('.')[0] ?? '';
  return { ...base, title: name.charAt(0).toLocaleUpperCase(getUILanguage()) + name.slice(1), urls: [u.origin] };
}

export function EntryEditor({
  entry,
  defaultUrl,
  tabId,
  resume,
  onClose,
  vaultId: initialVault,
  vaults = [],
}: Props & { vaultId?: string | undefined; vaults?: ReadonlyArray<{ id: string; name: string }> }): JSX.Element {
  const [vaultId, setVaultId] = useState(initialVault ?? vaults[0]?.id);
  const [input, setInput] = useState<VaultEntryInput>(() => resume?.draft.input ?? initialInput(entry, defaultUrl));
  const [urlsText, setUrlsText] = useState(() => resume?.draft.urlsText ?? input.urls.join('\n'));
  const [totpText, setTotpText] = useState(input.totp ? toOtpauthUri(input.totp) : '');
  const [showGen, setShowGen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useTransientError();
  const confirm = useConfirm();

  /** Okunan QR metnini uygular: 2FA alanı + boşsa başlık/kullanıcı adı. */
  const applyQr = (text: string): void => {
    let cfg: TotpConfig;
    try {
      cfg = parseTotpInput(text);
    } catch {
      setErr(t('editorNotTotpQr'));
      return;
    }
    setTotpText(text.trim());
    const account = cfg.label?.includes(':') ? cfg.label.split(':').pop()!.trim() : (cfg.label ?? '');
    setInput((p) => ({ ...p, title: p.title || cfg.issuer || p.title, username: p.username || account }));
  };

  // Sayfada seçimden dönüş
  useEffect(() => {
    if (!resume) return;
    if (resume.text) applyQr(resume.text);
    else if (resume.error) setErr(resume.error);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Önce görünen sayfanın tamamında QR arar; bulamazsa sayfada "öğe seç / alan çiz" moduna geçer. */
  const scanQr = async (): Promise<void> => {
    setScanning(true);
    setErr('');
    try {
      const text = await scanVisibleTab();
      if (text) return applyQr(text);
      await pickOnPage();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setScanning(false);
    }
  };

  /** Sayfada QR seçicisini başlatır. Popup kapanır; seçimden sonra bu taslakla yeniden açılır. */
  const pickOnPage = async (): Promise<void> => {
    if (tabId === undefined) throw new Error(t('editorNoActiveTab'));
    await send('qrStart', { tabId, draft: { entryId: entry?.id ?? null, input, urlsText } });
    window.close();
  };


  let totpPreview: TotpConfig | undefined;
  let totpError = '';
  if (totpText.trim()) {
    try {
      totpPreview = parseTotpInput(totpText);
    } catch (e) {
      totpError = (e as Error).message;
    }
  }

  const set = <K extends keyof VaultEntryInput>(k: K, v: VaultEntryInput[K]): void => setInput((p) => ({ ...p, [k]: v }));

  const save = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (totpError) return setErr(totpError);
    setBusy(true);
    setErr('');
    const { totp: _old, ...rest } = input;
    const final: VaultEntryInput = {
      ...rest,
      urls: urlsText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean),
      ...(totpPreview ? { totp: totpPreview } : {}),
    };
    try {
      const saved = await send('saveEntry', entry ? { id: entry.id, input: final } : { input: final, ...(vaultId ? { vaultId } : {}) });
      onClose(saved.id);
    } catch (e2) {
      setErr((e2 as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void save(e)} className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b hairline px-5 py-4">
        <Avatar name={input.title || '?'} url={urlsText.split(/\n/)[0]?.trim() || undefined} size={46} />
        <input
          value={input.title}
          onChange={(e) => set('title', e.target.value)}
          placeholder={t('editorTitlePlaceholder')}
          required
          autoFocus={!entry}
          className="min-w-0 flex-1 bg-transparent font-display text-[20px] leading-tight outline-none placeholder:text-muted/60"
        />
        <IconButton
          label={input.favorite ? t('editorRemoveFavorite') : t('editorAddFavorite')}
          onClick={() => set('favorite', !input.favorite)}
          className={input.favorite ? '!text-warn' : ''}
        >
          <IconStar filled={input.favorite} size={17} />
        </IconButton>
      </div>

      <div className="scrollbar-thin flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
        {!entry && vaults.length > 1 && (
          <Field label={t('inlineVault')}>
            <Select<string>
              fullWidth
              align="left"
              ariaLabel={t('inlineVault')}
              value={vaultId ?? vaults[0]!.id}
              onChange={setVaultId}
              options={vaults.map((v) => ({ value: v.id, label: v.name }))}
            />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('editorUsernameLabel')}>
            <Input value={input.username} onChange={(e) => set('username', e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
          <Field label={t('detailEmail')}>
            <Input
              type="email"
              value={input.email ?? ''}
              onChange={(e) => set('email', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="ad@ornek.com"
            />
          </Field>
        </div>
        <Field label={t('storagePasswordLabel')}>
          <PasswordInput
            value={input.password}
            onChange={(e) => set('password', e.target.value)}
            trailing={
              <IconButton label={t('editorGeneratePassword')} onClick={() => setShowGen((s) => !s)} className={showGen ? '!text-accent' : ''}>
                <IconKey size={15} />
              </IconButton>
            }
          />
        </Field>
        {showGen && (
          <PasswordGenerator
            onUse={(pw) => {
              set('password', pw);
              setShowGen(false);
            }}
          />
        )}
        <Field label={t('editorWebsitesLabel')} hint={t('editorWebsitesHint')}>
          <TextArea value={urlsText} onChange={(e) => setUrlsText(e.target.value)} rows={2} className="font-mono text-xs" />
        </Field>
        <Field label={t('editorMatchLabel')} hint={t('editorMatchHint')}>
          <Select<'default' | UrlMatchMode>
            fullWidth
            align="left"
            ariaLabel={t('editorMatchLabel')}
            value={input.matchMode ?? 'default'}
            onChange={(m) =>
              setInput((cur) => {
                const { matchMode: _m, ...rest } = cur;
                return m === 'default' ? rest : { ...rest, matchMode: m };
              })
            }
            options={[
              { value: 'default', label: t('editorMatchDefault') },
              { value: 'host', label: t('editorMatchHost') },
              { value: 'domain', label: t('editorMatchDomain') },
              { value: 'origin', label: t('editorMatchOrigin') },
              { value: 'prefix', label: t('editorMatchPrefix') },
              { value: 'exact', label: t('editorMatchExact') },
            ]}
          />
        </Field>
        <Field label={t('editorTotpLabel')} hint={t('editorTotpHint')}>
          <PasswordInput
            value={totpText}
            onChange={(e) => setTotpText(e.target.value)}
            placeholder="otpauth://totp/…"
            trailing={
              <IconButton label={t('editorScanQrScreen')} onClick={() => void scanQr()} disabled={scanning}>
                {scanning ? <Spinner size={13} /> : <IconQr size={15} />}
              </IconButton>
            }
          />
        </Field>
        {!totpText && (
          <button
            type="button"
            onClick={() => void scanQr()}
            disabled={scanning}
            className="-mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed hairline py-2.5 text-[13px] text-muted transition hover:border-accent/50 hover:text-fg"
          >
            {scanning ? <Spinner size={13} /> : <IconQr size={16} />} {t('editorScanQrPage')}
          </button>
        )}
        {!totpText && (
          <button
            type="button"
            onClick={() => void pickOnPage().catch((e: Error) => setErr(e.message))}
            className="-mt-2 w-full text-center text-[12px] text-muted transition hover:text-fg"
          >
            {t('editorPickQrPage')}
          </button>
        )}
        {totpPreview && <TotpBadge config={totpPreview} />}
        {totpError && <p className="text-xs text-danger">{totpError}</p>}
        {/* Passkey'ler: liste + silme. Yeni passkey yalnızca sitenin kayıt akışıyla oluşur (özel anahtar sitede üretilemez). */}
        <Field label={t('editorPasskeysLabel')} hint={t('editorPasskeysHint')}>
          {(input.passkeys ?? []).length === 0 ? (
            <div className="rounded-full bg-line/[0.05] px-4 py-2.5 text-[12px] text-muted">{t('editorPasskeysEmpty')}</div>
          ) : (
            <div className="op-group space-y-0.5">
              {(input.passkeys ?? []).map((pk) => (
                <div key={pk.credentialId} className="op-shape flex items-center gap-3 bg-line/[0.05] py-2 pl-4 pr-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">{pk.userName || pk.userDisplayName || pk.rpName}</div>
                    <div className="truncate font-mono text-[11px] text-muted">
                      {pk.rpId} · {new Date(pk.createdAt).toLocaleDateString(getUILanguage())}
                    </div>
                  </div>
                  <IconButton
                    label={t('editorPasskeyRemove')}
                    onClick={async () => {
                      const ok = await confirm({
                        title: t('editorPasskeyRemove'),
                        message: t('editorPasskeyRemoveMsg', pk.rpId),
                        confirmLabel: t('editorPasskeyRemove'),
                        danger: true,
                      });
                      if (ok) set('passkeys', (input.passkeys ?? []).filter((x) => x.credentialId !== pk.credentialId));
                    }}
                    className="hover:!text-danger"
                  >
                    <IconTrash size={15} />
                  </IconButton>
                </div>
              ))}
            </div>
          )}
          {urlsText.trim() && (
            <button
              type="button"
              onClick={() => {
                const u = urlsText.split(/[\n,]+/)[0]!.trim();
                if (/^https?:\/\//.test(u)) void chrome.tabs.create({ url: u });
              }}
              className="mt-1.5 flex h-8 items-center gap-1.5 px-3 text-[12px] text-muted transition-colors hover:bg-line/[0.06] hover:text-fg"
            >
              <IconPlus size={13} /> {t('editorPasskeyAdd')}
            </button>
          )}
        </Field>
        <Field label={t('editorNotesLabel')}>
          <TextArea value={input.notes} onChange={(e) => set('notes', e.target.value)} rows={3} />
        </Field>
        <ErrorText>{err}</ErrorText>
      </div>

      <div className="flex justify-end gap-2 border-t hairline px-5 py-3">
        <Button variant="secondary" onClick={() => onClose(null)}>
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={busy} className="min-w-[120px]">
          {busy ? <Spinner /> : entry ? t('save') : t('editorAddToVault')}
        </Button>
      </div>
    </form>
  );
}
