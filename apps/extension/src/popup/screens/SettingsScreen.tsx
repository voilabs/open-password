import { LinkDeviceCard } from '../components/DeviceLink';
import { VaultsPanel } from '../components/VaultsPanel';
import { DuplicatesPanel, mergeSuggestions } from '../components/DuplicatesPanel';
import { EmptyVaultWizard } from '../components/EmptyVaultWizard';
/** Proton Pass tarzı tam ekran, üstten sekmeli Ayarlar görünümü. */

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { exportVaultCsv, exportVaultJson, parseImportFile } from '@core/transfer';
import type { VaultEntry } from '@core/types';
import type { LastUsed } from '@core/usage';
import { chosenLanguage, getUILanguage, setLanguage, t as tr } from '../../shared/i18n';
import { send, type ExtensionPrefs, type StateInfo, type ThemePreference } from '../../shared/messages';
import { Logo, refreshFavicons } from '../../ui/brand';
import { useConfirm } from '../../ui/confirm';
import { IconCheck, IconExternal, IconKey, IconTrash } from '../../ui/icons';
import { applyTheme } from '../../ui/theme';
import { Button, ErrorText, Field, Input, PasswordInput, Select, type SelectOption, Tabs, useTransientError } from '../../ui/ui';

type SettingsTab = 'general' | 'security' | 'import' | 'export' | 'storage' | 'device';

function getTabs(suggested: number): ReadonlyArray<{ id: SettingsTab; label: ReactNode }> {
  return [
    { id: 'general', label: tr('settingsTabGeneral') },
    {
      id: 'security',
      label: suggested ? (
        <>
          {tr('settingsTabSecurity')}
          <span title={tr('dupSuggestions')} className="ml-1.5 rounded-full bg-line/10 px-1.5 text-[11px] tabular-nums">
            {suggested}
          </span>
        </>
      ) : (
        tr('settingsTabSecurity')
      ),
    },
    { id: 'import', label: tr('settingsTabImport') },
    { id: 'export', label: tr('settingsTabExport') },
    { id: 'storage', label: tr('vaultsTitle') },
    { id: 'device', label: tr('settingsTabDevice') },
  ];
}

const LOCALES = ["am", "ar", "bg", "bn", "ca", "cs", "da", "de", "el", "en", "en_AU", "en_GB", "en_US", "es", "es_419", "et", "fa", "fi", "fil", "fr", "gu", "he", "hi", "hr", "hu", "id", "it", "ja", "kn", "ko", "lt", "lv", "ml", "mr", "ms", "nl", "no", "pl", "pt_BR", "pt_PT", "ro", "ru", "sk", "sl", "sr", "sv", "sw", "ta", "te", "th", "tr", "uk", "vi", "zh_CN", "zh_TW"];

/** Dil listesi: her dil kendi adıyla (ör. "Deutsch"), yanında arayüz dilindeki adı. */
function getLanguageOptions(): ReadonlyArray<SelectOption<string>> {
  const ui = getUILanguage();
  const name = (code: string, inLang: string): string => {
    try {
      return new Intl.DisplayNames([inLang], { type: 'language' }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  const items = LOCALES.map((c) => {
    const tag = c.replace('_', '-');
    const own = name(tag, tag);
    const local = name(tag, ui);
    const label = own.charAt(0).toLocaleUpperCase(tag) + own.slice(1);
    return { value: c, label: own.toLowerCase() === local.toLowerCase() ? label : `${label} — ${local}` };
  }).sort((a, b) => a.label.localeCompare(b.label, ui));
  return [{ value: '', label: tr('settingsLanguageAuto') }, ...items];
}

function getAutoLockOptions(): ReadonlyArray<SelectOption<number>> {
  return [
    { label: tr('autoLockNever'), value: 0 },
    { label: tr('autoLock1m'), value: 1 },
    { label: tr('autoLock5m'), value: 5 },
    { label: tr('autoLock15m'), value: 15 },
    { label: tr('autoLock30m'), value: 30 },
    { label: tr('autoLock60m'), value: 60 },
  ];
}

function getClipboardOptions(): ReadonlyArray<SelectOption<number>> {
  return [
    { label: tr('clipOff'), value: 0 },
    { label: tr('clip15s'), value: 15 },
    { label: tr('clip30s'), value: 30 },
    { label: tr('clip60s'), value: 60 },
  ];
}

function ThemePreview({ kind }: { kind: ThemePreference }): JSX.Element {
  const mini = (dark: boolean): JSX.Element => (
    <div className={`flex h-full w-full ${dark ? 'bg-[#0b0b0f] text-white/40' : 'bg-[#dfdfe2] text-black/30'}`}>
      <div className={`w-[30%] space-y-1.5 border-r p-2 ${dark ? 'border-white/10 bg-[#121217]' : 'border-black/10 bg-[#fafafc]'}`}>
        <div className="h-1.5 w-3/4 rounded bg-current" />
        <div className="h-1.5 w-full rounded bg-accent/60" />
        <div className="h-1.5 w-2/3 rounded bg-current" />
        <div className="h-1.5 w-4/5 rounded bg-current" />
      </div>
      <div className="flex-1 space-y-1.5 p-2">
        <div className="flex justify-end">
          <div className="h-1.5 w-3 rounded-full bg-accent" />
        </div>
        <div className="h-2 w-1/2 rounded bg-current" />
        <div className="h-1.5 w-4/5 rounded bg-current opacity-60" />
        <div className="h-1.5 w-3/5 rounded bg-current opacity-60" />
      </div>
    </div>
  );

  if (kind === 'system') {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border hairline">
        {mini(false)}
        <div className="absolute inset-0" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}>
          {mini(true)}
        </div>
      </div>
    );
  }
  return <div className="aspect-video w-full overflow-hidden rounded-xl border hairline">{mini(kind === 'dark')}</div>;
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }): JSX.Element {
  return (
    // Sitenin bölüm düzeni: solda display başlık + açıklama, sağda kart yüzeyinde kontroller; bölümler ince çizgiyle ayrılır
    <section className="animate-in grid gap-4 py-8 first:pt-0 sm:grid-cols-[188px_minmax(0,1fr)] sm:gap-8">
      <div>
        <h2 className="font-display text-[22px] leading-[1.05] tracking-[-0.035em]">{title}</h2>
        {subtitle && <p className="mt-2 text-[13px] leading-snug text-muted">{subtitle}</p>}
      </div>
      <div className="min-w-0 rounded-[24px] border hairline bg-elevated p-4">{children}</div>
    </section>
  );
}

function CheckRow({
  checked,
  disabled,
  title,
  description,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  title: string;
  description: string;
  onToggle: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      className="flex w-full items-start gap-3 rounded-xl py-1.5 text-left transition hover:opacity-90 disabled:opacity-50"
    >
      <span
        className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[4px] border transition ${
          checked ? 'border-accent bg-accent text-accentInk' : 'border-line/40 bg-elevated'
        }`}
      >
        {checked && <IconCheck size={11} />}
      </span>
      <div>
        <div className="text-[14px] font-medium leading-tight">{title}</div>
        <div className="mt-0.5 text-[12px] text-muted">{description}</div>
      </div>
    </button>
  );
}

export function SettingsScreen({
  state,
  entries,
  entryVault,
  lastUsed,
  onMerged,
  onState,
  onImported,
  onReset,
  onClose,
  closeLabel = tr('settingsBackToVault'),
}: {
  state: StateInfo;
  entries: readonly VaultEntry[];
  /** With several vaults open: entry id → vault id. */
  entryVault?: Readonly<Record<string, string>> | undefined;
  lastUsed: LastUsed;
  onMerged: () => void;
  onState: (s: StateInfo) => void;
  onImported: () => void;
  onReset: (s: StateInfo) => void;
  onClose: () => void;
  closeLabel?: string;
}): JSX.Element {
  // Yalnızca geliştirme önizlemesi: ?tab=security gibi bir sekmeyle açılır (üretim derlemesinde silinir)
  const [tab, setTab] = useState<SettingsTab>(() => (import.meta.env.DEV ? (new URLSearchParams(location.search).get('tab') as SettingsTab | null) : null) ?? 'general');
  const [err, setErr] = useTransientError();
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [emptyOpen, setEmptyOpen] = useState(false);
  const suggestions = useMemo(() => mergeSuggestions(entries, entryVault), [entries, entryVault]);
  const suggested = suggestions.sure.length + suggestions.maybe.length;
  const tabs = useMemo(() => getTabs(suggested), [suggested]);
  const [pauseInput, setPauseInput] = useState('');
  const [commands, setCommands] = useState<chrome.commands.Command[]>([]);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();

  useEffect(() => {
    try {
      void chrome.commands?.getAll?.().then(setCommands);
    } catch {
      /* yoksay */
    }
  }, []);

  const run = (fn: () => Promise<StateInfo>): void => {
    setErr('');
    setInfo('');
    setBusy(true);
    void fn()
      .then(onState)
      .catch((e: Error) => setErr(e.message))
      .finally(() => setBusy(false));
  };

  const togglePref = (key: keyof ExtensionPrefs): void => {
    run(() => send('setPrefs', { [key]: !state.prefs[key] }));
  };

  const addPauseDomain = (e: FormEvent): void => {
    e.preventDefault();
    if (!pauseInput.trim()) return;
    run(async () => {
      const next = await send('addNeverSave', { host: pauseInput });
      setPauseInput('');
      return next;
    });
  };

  const download = (name: string, content: string, mime: string): void => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setErr('');
    setInfo('');
    setBusy(true);
    try {
      const parsed = await parseImportFile(new Uint8Array(await file.arrayBuffer()));
      if (parsed.length === 0) throw new Error(tr('settingsImportEmpty'));
      const { added } = await send('importEntries', { entries: parsed });
      setInfo(tr('settingsImportSuccess', added));
      onImported();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleRekey = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setErr('');
    setInfo('');
    if (newPw.length < 12) return setErr(tr('settingsNewPwTooShort'));
    if (newPw !== newPw2) return setErr(tr('settingsNewPwMismatch'));
    setBusy(true);
    try {
      const next = await send('changeMasterPassword', { currentPassword: curPw, newPassword: newPw });
      onState(next);
      setCurPw('');
      setNewPw('');
      setNewPw2('');
      setInfo(tr('settingsRekeySuccess'));
    } catch (err2) {
      setErr((err2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (): Promise<void> => {
    const ok = await confirm({
      title: tr('resetDeviceTitle'),
      message: tr('settingsResetMsg'),
      confirmLabel: tr('settingsResetConfirm'),
      danger: true,
    });
    if (!ok) return;
    setErr('');
    setBusy(true);
    try {
      const next = await send('resetDevice', {});
      onReset(next);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full flex-col">
      {/* Üst bilgi çubuğu */}
      <header className="mx-auto flex w-full max-w-[720px] items-end justify-between px-6 pt-10 pb-5">
        <div>
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <Logo size={18} />
            <span className="font-mono">{state.vaults.length > 1 ? tr('vaultsCountDevice', state.vaults.length) : (state.repo ?? state.storageKind ?? tr('settingsLocalVault'))}</span>
          </div>
          <h1 className="mt-3 font-display text-[48px] leading-[0.95] tracking-[-0.05em]">{tr('settingsHeading')}</h1>
        </div>
        <Button variant="secondary" onClick={onClose}>
          {closeLabel}
        </Button>
      </header>

      {/* Yatay sekme çubuğu */}
      <div className="border-b hairline">
        <Tabs<SettingsTab>
          className="mx-auto w-full max-w-[720px] gap-7 px-6 [&>button]:px-0 [&>button]:pb-3 [&>button]:text-[15px]"
          value={tab}
          tabs={tabs}
          onChange={(id) => {
            setTab(id);
            setErr('');
            setInfo('');
          }}
        />
      </div>

      {/* İçerik */}
      <main className="scrollbar-thin flex-1 overflow-y-auto px-6 py-8">
        <div key={tab} className="animate-tab mx-auto max-w-[672px] divide-y divide-line/15">
          {tab === 'general' && (
            <>
              <Card title={tr('settingsLanguage')} subtitle={tr('settingsLanguageDesc')}>
                <Select<string>
                  fullWidth
                  align="left"
                  ariaLabel={tr('settingsLanguage')}
                  value={chosenLanguage()}
                  onChange={(lang) => void setLanguage(lang).then(() => location.reload())}
                  options={getLanguageOptions()}
                />
              </Card>

              <Card title={tr('settingsTheme')}>
                <div className="grid grid-cols-3 gap-3.5">
                  {(
                    [
                      { id: 'system', label: tr('settingsThemeAuto') },
                      { id: 'dark', label: tr('settingsThemeDark') },
                      { id: 'light', label: tr('settingsThemeLight') },
                    ] as const
                  ).map((t) => {
                    const active = state.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          applyTheme(t.id, true);
                          run(() => send('setTheme', { theme: t.id }));
                        }}
                        className="group flex flex-col items-center gap-1.5 text-center outline-none"
                      >
                        <div
                          className={`w-full rounded-[14px] p-0.5 transition ${
                            active ? 'ring-2 ring-accent' : 'ring-1 ring-transparent group-hover:ring-line/20'
                          }`}
                        >
                          <ThemePreview kind={t.id} />
                        </div>
                        <span className={`text-[12px] ${active ? 'font-semibold text-fg' : 'text-muted group-hover:text-fg'}`}>
                          {t.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Card>

              <Card title={tr('settingsAutofill')}>
                <div className="space-y-2.5">
                  <CheckRow
                    checked={state.prefs.loginAutofill}
                    disabled={busy}
                    title={tr('settingsLoginAutofillTitle')}
                    description={tr('settingsLoginAutofillDesc')}
                    onToggle={() => togglePref('loginAutofill')}
                  />
                  <CheckRow
                    checked={state.prefs.matchWholeDomain}
                    disabled={busy}
                    title={tr('settingsMatchDomainTitle')}
                    description={tr('settingsMatchDomainDesc')}
                    onToggle={() => togglePref('matchWholeDomain')}
                  />
                  <CheckRow
                    checked={state.prefs.otpAutofill}
                    disabled={busy}
                    title={tr('settingsOtpAutofillTitle')}
                    description={tr('settingsOtpAutofillDesc')}
                    onToggle={() => togglePref('otpAutofill')}
                  />
                  <CheckRow
                    checked={state.prefs.autoCopyTotp}
                    disabled={busy}
                    title={tr('settingsAutoCopyTotpTitle')}
                    description={tr('settingsAutoCopyTotpDesc')}
                    onToggle={() => togglePref('autoCopyTotp')}
                  />
                  <CheckRow
                    checked={state.autoSubmit}
                    disabled={busy}
                    title={tr('vaultAutoSubmit')}
                    description={tr('settingsAutoSubmitDesc')}
                    onToggle={() => run(() => send('setAutoSubmit', { enabled: !state.autoSubmit }))}
                  />
                </div>
              </Card>

              <Card title={tr('settingsAutoSave')}>
                <CheckRow
                  checked={state.prefs.promptAutoSave}
                  disabled={busy}
                  title={tr('settingsPromptAutoSaveTitle')}
                  description={tr('settingsPromptAutoSaveDesc')}
                  onToggle={() => togglePref('promptAutoSave')}
                />
              </Card>

              <Card title={tr('settingsAutoSuggest')}>
                <div className="space-y-2.5">
                  <CheckRow
                    checked={state.prefs.suggestPasswords}
                    disabled={busy}
                    title={tr('settingsSuggestPasswordsTitle')}
                    description={tr('settingsSuggestPasswordsDesc')}
                    onToggle={() => togglePref('suggestPasswords')}
                  />
                  <CheckRow
                    checked={state.prefs.copyGeneratedPassword}
                    disabled={busy}
                    title={tr('settingsCopyGeneratedTitle')}
                    description={tr('settingsCopyGeneratedDesc')}
                    onToggle={() => togglePref('copyGeneratedPassword')}
                  />
                </div>
              </Card>

              <Card title={tr('settingsPasskeys')}>
                <div className="space-y-2.5">
                  <CheckRow
                    checked={state.prefs.savePasskeys}
                    disabled={busy}
                    title={tr('settingsSavePasskeysTitle')}
                    description={tr('settingsSavePasskeysDesc')}
                    onToggle={() => togglePref('savePasskeys')}
                  />
                  <CheckRow
                    checked={state.prefs.authPasskeys}
                    disabled={busy}
                    title={tr('settingsAuthPasskeysTitle')}
                    description={tr('settingsAuthPasskeysDesc')}
                    onToggle={() => togglePref('authPasskeys')}
                  />
                </div>
              </Card>

              <Card title={tr('settingsAppearance')}>
                <CheckRow
                  checked={state.prefs.showFavicons}
                  disabled={busy}
                  title={tr('settingsShowFaviconsTitle')}
                  description={tr('settingsShowFaviconsDesc')}
                  onToggle={() => togglePref('showFavicons')}
                />
                {state.prefs.showFavicons && (
                  <div className="mt-3 flex items-center justify-between gap-4 border-t hairline pl-7 pt-3">
                    <div className="text-[12px] text-muted">{tr('settingsRefreshFaviconsDesc')}</div>
                    <Button
                      variant="secondary"
                      className="shrink-0 whitespace-nowrap"
                      disabled={busy}
                      onClick={() =>
                        void refreshFavicons().then(() => {
                          setInfo(tr('settingsFaviconsRefreshed'));
                        })
                      }
                    >
                      {tr('settingsRefreshFavicons')}
                    </Button>
                  </div>
                )}
              </Card>

              <Card
                title={tr('settingsPauseListTitle')}
                subtitle={tr('settingsPauseListSub')}
              >
                <div className="space-y-3">
                  <form onSubmit={addPauseDomain} className="flex gap-2">
                    <Input
                      value={pauseInput}
                      onChange={(e) => setPauseInput(e.target.value)}
                      placeholder={tr('settingsPauseDomainPlaceholder')}
                      className="flex-1 font-mono text-[13px]"
                    />
                    <Button type="submit" variant="secondary" disabled={busy || !pauseInput.trim()}>
                      {tr('settingsAddDomain')}
                    </Button>
                  </form>
                  {state.neverSaveHosts.length > 0 && (
                    <div className="space-y-1.5">
                      {state.neverSaveHosts.map((host) => (
                        <div key={host} className="flex items-center justify-between rounded-xl border hairline bg-bg px-3 py-2 text-[12px]">
                          <span className="font-mono">{host}</span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => run(() => send('removeNeverSave', { host }))}
                            aria-label={tr('settingsRemoveHostAria', host)}
                            className="text-muted transition hover:text-danger"
                          >
                            <IconTrash size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Card>

              <Card title={tr('settingsShortcuts')}>
                <div className="space-y-3">
                  {commands.map((c) => (
                    <div key={c.name} className="flex items-center justify-between gap-4">
                      <div className="text-[13px] font-medium">
                        {c.name === '_execute_action' ? tr('cmdOpenPopup') : c.description || c.name}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {c.shortcut ? (
                          c.shortcut.split('+').map((k) => (
                            <kbd
                              key={k}
                              className="rounded-lg border hairline bg-bg px-2 py-1 font-mono text-[12px] font-medium text-fg shadow-sm"
                            >
                              {k}
                            </kbd>
                          ))
                        ) : (
                          <span className="text-[12px] text-muted">{tr('settingsShortcutUnassigned')}</span>
                        )}
                      </div>
                    </div>
                  ))}
                  <div className="pt-1">
                    <Button
                      variant="secondary"
                      onClick={() => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}
                    >
                      <IconExternal size={14} /> {tr('settingsConfigureShortcuts')}
                    </Button>
                  </div>
                </div>
              </Card>
            </>
          )}

          {tab === 'security' && (
            <>
              <Card title={tr('dupSuggestions')} {...(suggestions.sure.length > 0 ? { subtitle: tr('dupDescription') } : {})}>
                <DuplicatesPanel suggestions={suggestions} lastUsed={lastUsed} onMerged={onMerged} />
              </Card>
              <Card title={tr('settingsAutoLock')}>
                <div className="space-y-2">
                  <p className="text-[12px] text-muted">
                    {state.autoLockMinutes === 0
                      ? tr('settingsAutoLockOffDesc')
                      : tr('settingsAutoLockOnDesc')}
                  </p>
                  <Select<number>
                    fullWidth
                    align="left"
                    ariaLabel={tr('settingsAutoLockAria')}
                    disabled={busy}
                    value={state.autoLockMinutes}
                    options={getAutoLockOptions()}
                    onChange={(minutes) => run(() => send('setAutoLock', { minutes }))}
                  />
                </div>
              </Card>

              <Card title={tr('settingsClipboardClear')}>
                <div className="space-y-2">
                  <p className="text-[12px] text-muted">{tr('settingsClipboardClearDesc')}</p>
                  <Select<number>
                    fullWidth
                    align="left"
                    ariaLabel={tr('settingsClipboardClearAria')}
                    disabled={busy}
                    value={state.clipboardClearSeconds}
                    options={getClipboardOptions()}
                    onChange={(seconds) => run(() => send('setClipboardClear', { seconds }))}
                  />
                </div>
              </Card>

              <Card title={tr('settingsChangeMasterPw')}>
                <form onSubmit={(e) => void handleRekey(e)} className="space-y-3">
                  <Field label={tr('settingsCurrentMasterPw')}>
                    <PasswordInput value={curPw} onChange={(e) => setCurPw(e.target.value)} required />
                  </Field>
                  <div className="grid gap-3">
                    <Field label={tr('settingsNewMasterPw')} hint={tr('setupMasterPwHint')}>
                      <PasswordInput value={newPw} onChange={(e) => setNewPw(e.target.value)} required />
                    </Field>
                    <Field label={tr('settingsNewPwRepeat')}>
                      <PasswordInput value={newPw2} onChange={(e) => setNewPw2(e.target.value)} required />
                    </Field>
                  </div>
                  <div className="flex justify-end pt-1">
                    <Button type="submit" disabled={busy || !curPw || !newPw || !newPw2}>
                      <IconKey size={14} /> {tr('update')}
                    </Button>
                  </div>
                </form>
              </Card>
            </>
          )}

          {tab === 'import' && (
            <Card title={tr('settingsImportTitle')}>
              <div className="space-y-3">
                <p className="text-[12px] text-muted">
                  {tr('settingsImportDesc')}
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.json,.xml,.1pux,.zip,.passkey,text/csv,application/json,text/xml,application/zip"
                  className="hidden"
                  onChange={(e) => void handleImportFile(e.target.files?.[0])}
                />
                <Button variant="primary" disabled={busy} onClick={() => fileRef.current?.click()}>
                  {tr('settingsChooseFile')}
                </Button>
              </div>
            </Card>
          )}

          {tab === 'export' && (
            <Card title={tr('settingsExportTitle', entries.length)}>
              <div className="space-y-3">
                <p className="text-[12px] text-muted">
                  {tr('settingsExportDesc')}
                </p>
                <div className="flex items-center gap-2.5">
                  <Button
                    variant="secondary"
                    disabled={busy || entries.length === 0}
                    onClick={() => download('open-password.csv', exportVaultCsv(entries), 'text/csv;charset=utf-8')}
                  >
                    {tr('settingsDownloadCsv')}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busy || entries.length === 0}
                    onClick={() => download('open-password.json', exportVaultJson(entries), 'application/json;charset=utf-8')}
                  >
                    {tr('settingsDownloadJson')}
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {tab === 'storage' && (
            <>
              <Card title={tr('vaultsTitle')} subtitle={tr('vaultsSettingsDesc')}>
                <VaultsPanel state={state} onState={onState} onReload={() => location.reload()} />
              </Card>
              {state.storageKind && state.storageKind !== 'local' && (
                <Card title={tr('linkTitle')} subtitle={tr('linkDesc')}>
                  <LinkDeviceCard />
                </Card>
              )}
              <Card title={tr('vaultsBehavior')}>
                <CheckRow
                  checked={state.prefs.keepVaultsUnlocked}
                  disabled={busy}
                  title={tr('settingsKeepVaultsTitle')}
                  description={tr('settingsKeepVaultsDesc')}
                  onToggle={() => togglePref('keepVaultsUnlocked')}
                />
              </Card>
            </>
          )}

          {tab === 'device' && (
            <Card title={tr('settingsDangerZone')}>
              <div className="mb-4 flex items-center justify-between gap-4 border-b hairline pb-4">
                <div>
                  <div className="text-[14px] font-medium text-danger">{tr('emptyVaultTitle')}</div>
                  <div className="mt-0.5 text-[12px] text-muted">{tr('emptyVaultDesc')}</div>
                </div>
                <Button variant="danger" disabled={busy || !state.vaults.some((v) => v.open)} onClick={() => setEmptyOpen(true)}>
                  {tr('emptyVaultButton')}
                </Button>
              </div>
              <EmptyVaultWizard
                open={emptyOpen}
                state={state}
                onClose={() => setEmptyOpen(false)}
                onDone={(st) => {
                  setEmptyOpen(false);
                  onState(st);
                  onImported();
                  setInfo(tr('emptyVaultDone'));
                }}
              />
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[14px] font-medium text-danger">{tr('resetThisDevice')}</div>
                  <div className="mt-0.5 text-[12px] text-muted">{tr('settingsResetDesc')}</div>
                </div>
                <Button variant="danger" disabled={busy} onClick={() => void handleReset()}>
                  {tr('reset')}
                </Button>
              </div>
            </Card>
          )}

          {info && <p className="rounded-xl border border-ok/25 bg-ok/10 px-3.5 py-2.5 text-[12px] text-ok">{info}</p>}
          <ErrorText>{err}</ErrorText>
        </div>
      </main>
    </div>
  );
}
