import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { StorageConfig, StorageKind } from '@core/types';
import { DEFAULT_DESKTOP_URL } from '@core/storage/desktop';
import { Field, Metal, Muted } from './kit';
import { IconCheck, IconGlobe, IconKey, IconLock, IconRefresh } from './icons';
import { useT, type TKey } from '../lib/i18n';
import { GithubLogin } from './DeviceLink';
import { useTheme } from '../lib/theme';

type Draft = Record<string, string>;

export const KINDS: { kind: StorageKind; title: TKey; desc: TKey; Icon: typeof IconLock }[] = [
  { kind: 'local', title: 'local', desc: 'localDesc', Icon: IconLock },
  { kind: 'github', title: 'github', desc: 'githubDesc', Icon: IconKey },
  { kind: 'gitlab', title: 'gitlab', desc: 'gitlabDesc', Icon: IconKey },
  { kind: 'webdav', title: 'webdav', desc: 'webdavDesc', Icon: IconGlobe },
  { kind: 'desktop', title: 'desktop', desc: 'desktopDesc', Icon: IconRefresh },
];

function initial(cfg?: StorageConfig): Draft {
  const d: Draft = { repo: '', token: '', branch: 'main', baseUrl: 'https://gitlab.com', project: '', url: '', username: '', password: '' };
  if (cfg) for (const [k, v] of Object.entries(cfg)) if (typeof v === 'string') d[k] = v;
  d.desktopUrl = cfg?.kind === 'desktop' ? cfg.url : DEFAULT_DESKTOP_URL;
  return d;
}

export function buildConfig(kind: StorageKind, d: Draft): StorageConfig {
  switch (kind) {
    case 'local': return { kind };
    case 'github': return { kind, repo: d.repo.trim(), token: d.token.trim(), branch: d.branch.trim() || 'main' };
    case 'gitlab': return { kind, baseUrl: d.baseUrl.trim(), project: d.project.trim(), token: d.token.trim(), branch: d.branch.trim() || 'main' };
    case 'webdav': return { kind, url: d.url.trim(), username: d.username.trim(), password: d.password };
    case 'desktop': return { kind, url: (d.desktopUrl ?? '').trim(), token: d.token.trim() };
  }
}

/** Kasa türü seçimi: büyük, dokunulabilir satırlar. */
export function KindPicker({ value, onPick }: { value?: StorageKind; onPick: (k: StorageKind) => void }) {
  const t = useT();
  const { c } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {KINDS.map(({ kind, title, desc, Icon }) => {
        const active = kind === value;
        return (
          <Pressable
            key={kind}
            onPress={() => onPick(kind)}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, paddingRight: 16, borderRadius: 999,
              borderWidth: 1, borderColor: active ? c.accentRing : c.line, backgroundColor: active ? c.accentSoft : c.elevated,
              transform: [{ scale: pressed ? 0.98 : 1 }],
            })}
          >
            <Metal radius={999} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={19} color={active ? c.accent : c.muted} />
            </Metal>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.fg, fontSize: 14.5, fontWeight: '600' }}>{t(title)}</Text>
              <Muted>{t(desc)}</Muted>
            </View>
            {active ? <IconCheck size={18} color={c.accent} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Seçilen türe özel alanlar. */
export function useStorageFields(kind: StorageKind, cfg?: StorageConfig) {
  const t = useT();
  const [d, setD] = useState<Draft>(() => initial(cfg));
  const f = (k: string, ph: string, secure = false, label?: string) => (
    <Field key={k} label={label ?? ph} placeholder={ph} value={d[k] ?? ''} secure={secure} onChangeText={(v) => setD((p) => ({ ...p, [k]: v }))} />
  );
  const fields =
    kind === 'local' ? null : (
      <View style={{ gap: 12 }}>
        {kind === 'github' && [
          <GithubLogin key="gh" repo={d.repo ?? ''} onDone={(r) => setD((p) => ({ ...p, repo: r.repo, token: r.token, branch: r.branch }))} />,
          f('repo', t('repo')), f('token', t('token'), true), f('branch', t('branch')),
        ]}
        {kind === 'gitlab' && [f('baseUrl', t('baseUrl')), f('project', t('project')), f('token', t('token'), true), f('branch', t('branch'))]}
        {kind === 'webdav' && [f('url', t('url')), f('username', t('username')), f('password', t('password'), true)]}
        {kind === 'desktop' && [<Muted key="h">{t('desktopHint')}</Muted>, f('desktopUrl', t('url')), f('token', t('pairingKey'), true)]}
      </View>
    );
  return { fields, config: () => buildConfig(kind, d) };
}
