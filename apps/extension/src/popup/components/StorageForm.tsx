/** Depolama seçimi + alanları (kurulum ve "depolamayı değiştir" ekranları ortak kullanır). */

import { useState } from 'react';
import { DEFAULT_DESKTOP_URL } from '@core/storage/desktop';
import type { StorageConfig, StorageKind } from '@core/types';
import { t } from '../../shared/i18n';
import { Field, Input, PasswordInput } from '../../ui/ui';
import { GithubLoginBox } from './DeviceLink';

const Svg = ({ children }: { children: React.ReactNode }): JSX.Element => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export function getStorageOptions(): ReadonlyArray<{ kind: StorageKind; title: string; sub: string; icon: JSX.Element }> {
  return [
    {
      kind: 'local',
      title: t('storageLocalTitle'),
      sub: t('storageLocalSub'),
      icon: (
        <Svg>
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8 20h8M12 16v4" />
        </Svg>
      ),
    },
    {
      kind: 'github',
      title: t('storageGithubTitle'),
      sub: t('storageGithubSub'),
      icon: (
        <Svg>
          <path d="M9 19c-4 1.5-4-2-6-2.5M15 21v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12 12 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
        </Svg>
      ),
    },
    {
      kind: 'gitlab',
      title: t('storageGitlabTitle'),
      sub: t('storageGitlabSub'),
      icon: (
        <Svg>
          <path d="m12 21-9-7 2-9 3 6h8l3-6 2 9z" />
        </Svg>
      ),
    },
    {
      kind: 'webdav',
      title: t('storageWebdavTitle'),
      sub: t('storageWebdavSub'),
      icon: (
        <Svg>
          <path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z" />
        </Svg>
      ),
    },
    {
      kind: 'desktop',
      title: t('storageDesktopTitle'),
      sub: t('storageDesktopSub'),
      icon: (
        <Svg>
          <rect x="4" y="3" width="16" height="12" rx="2" />
          <path d="M2 19h20" />
        </Svg>
      ),
    },
  ];
}

export interface StorageFormState {
  readonly kind: StorageKind;
  readonly setKind: (k: StorageKind) => void;
  readonly config: () => StorageConfig;
  /** Kendi sunucuna (WebDAV / kendi GitLab'ın) bağlanmak için izin istenecek origin */
  readonly permissionOrigin: () => string | null;
  readonly fields: JSX.Element;
}

export function useStorageForm(initial: StorageKind = 'github'): StorageFormState {
  const [kind, setKind] = useState<StorageKind>(initial);
  const [repo, setRepo] = useState('');
  const [token, setToken] = useState('');
  const [branch, setBranch] = useState('main');
  const [glUrl, setGlUrl] = useState('https://gitlab.com');
  const [glProject, setGlProject] = useState('');
  const [glToken, setGlToken] = useState('');
  const [davUrl, setDavUrl] = useState('');
  const [davUser, setDavUser] = useState('');
  const [davPass, setDavPass] = useState('');
  const [desktopUrl, setDesktopUrl] = useState(DEFAULT_DESKTOP_URL);
  const [desktopToken, setDesktopToken] = useState('');

  const config = (): StorageConfig => {
    switch (kind) {
      case 'local':
        return { kind };
      case 'github':
        return { kind, repo, token, branch };
      case 'gitlab':
        return { kind, baseUrl: glUrl, project: glProject, token: glToken, branch };
      case 'webdav':
        return { kind, url: davUrl, username: davUser, password: davPass };
      case 'desktop':
        return { kind, url: desktopUrl || DEFAULT_DESKTOP_URL, token: desktopToken };
    }
  };

  const permissionOrigin = (): string | null => {
    try {
      if (kind === 'webdav') return new URL(davUrl).origin;
      if (kind === 'desktop') return new URL(desktopUrl || DEFAULT_DESKTOP_URL).origin;
      if (kind === 'gitlab') {
        const o = new URL(glUrl || 'https://gitlab.com').origin;
        return o === 'https://gitlab.com' ? null : o;
      }
    } catch {
      /* doğrulama background'da */
    }
    return null;
  };

  const fields = (
    <div className="space-y-3.5">
      {kind === 'local' && (
        <p className="rounded-xl bg-line/[0.04] p-3 text-[12px] leading-snug text-muted">
          {t('storageLocalNotice')}
        </p>
      )}
      {kind === 'github' && (
        <>
          <GithubLoginBox
            repo={repo}
            onDone={(r) => {
              setRepo(r.repo);
              setToken(r.token);
              setBranch(r.branch);
            }}
          />
          <Field label={t('storageGithubRepoLabel')}>
            <Input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder={t('storageRepoPlaceholder')} required className="font-mono" />
          </Field>
          <Field label={t('storageGithubTokenLabel')} hint={t('storageGithubTokenHint')}>
            <PasswordInput value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" required />
          </Field>
          <Field label={t('storageBranchLabel')}>
            <Input value={branch} onChange={(e) => setBranch(e.target.value)} required className="font-mono" />
          </Field>
        </>
      )}
      {kind === 'gitlab' && (
        <>
          <Field label={t('storageGitlabUrlLabel')}>
            <Input value={glUrl} onChange={(e) => setGlUrl(e.target.value)} placeholder="https://gitlab.com" required className="font-mono" />
          </Field>
          <Field label={t('storageGitlabProjectLabel')} hint={t('storageGitlabProjectHint')}>
            <Input value={glProject} onChange={(e) => setGlProject(e.target.value)} placeholder={t('storageRepoPlaceholder')} required className="font-mono" />
          </Field>
          <Field label={t('storageGitlabTokenLabel')} hint={t('storageGitlabTokenHint')}>
            <PasswordInput value={glToken} onChange={(e) => setGlToken(e.target.value)} placeholder="glpat-…" required />
          </Field>
          <Field label={t('storageBranchLabel')}>
            <Input value={branch} onChange={(e) => setBranch(e.target.value)} required className="font-mono" />
          </Field>
        </>
      )}
      {kind === 'webdav' && (
        <>
          <Field label={t('storageWebdavUrlLabel')} hint="https://">
            <Input
              value={davUrl}
              onChange={(e) => setDavUrl(e.target.value)}
              placeholder="https://cloud.example.com/remote.php/dav/files/user/OpenPassword/"
              required
              className="font-mono text-xs"
            />
          </Field>
          <Field label={t('storageUsernameLabel')}>
            <Input value={davUser} onChange={(e) => setDavUser(e.target.value)} autoComplete="off" required />
          </Field>
          <Field label={t('storagePasswordLabel')} hint={t('storageWebdavPassHint')}>
            <PasswordInput value={davPass} onChange={(e) => setDavPass(e.target.value)} required />
          </Field>
        </>
      )}
      {kind === 'desktop' && (
        <>
          <p className="rounded-xl bg-line/[0.04] p-3 text-[12px] leading-snug text-muted">
            {t('storageDesktopNotice')}
          </p>
          <Field label={t('storageDesktopUrlLabel')}>
            <Input
              value={desktopUrl}
              onChange={(e) => setDesktopUrl(e.target.value)}
              placeholder={DEFAULT_DESKTOP_URL}
              required
              className="font-mono text-xs"
            />
          </Field>
          <Field label={t('storageDesktopTokenLabel')} hint={t('storageOptionalHint')}>
            <PasswordInput value={desktopToken} onChange={(e) => setDesktopToken(e.target.value)} placeholder="OPEN_PW_TOKEN" />
          </Field>
        </>
      )}
    </div>
  );

  return { kind, setKind, config, permissionOrigin, fields };
}

/** 2x2 depolama kartları */
export function StoragePicker({
  value,
  onChange,
  current,
}: {
  value: StorageKind;
  onChange: (k: StorageKind) => void;
  /** Şu anki depolama (rozetle işaretlenir) */
  current?: StorageKind | null;
}): JSX.Element {
  return (
    <div className="grid grid-cols-2 gap-2">
      {getStorageOptions().map((o) => (
        <button
          key={o.kind}
          type="button"
          onClick={() => onChange(o.kind)}
          aria-pressed={value === o.kind}
          className={`relative flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition ${
            value === o.kind ? 'metal ring-1 ring-accent/40' : 'hairline hover:bg-line/[0.04]'
          }`}
        >
          <span className={value === o.kind ? 'text-fg' : 'text-muted'}>{o.icon}</span>
          <span className="min-w-0">
            <span className="block text-[13px] font-semibold">{o.title}</span>
            <span className="block truncate text-[11px] text-muted">{current === o.kind ? t('storageCurrentBadge') : o.sub}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** İzin isteği kullanıcı tıklamasıyla AYNI anda başlamalı (herhangi bir await'ten önce çağır). */
export function requestOriginPermission(origin: string | null): Promise<void> {
  if (!origin) return Promise.resolve();
  return chrome.permissions.request({ origins: [`${origin}/*`] }).then((ok) => {
    if (!ok) throw new Error(t('storageOriginDenied', new URL(origin).hostname));
  });
}
