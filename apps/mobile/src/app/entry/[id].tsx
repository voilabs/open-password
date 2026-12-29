import React, { useLayoutEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { appAlert } from '../../ui/AppAlert';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import type { UUID } from '@core/types';
import { findDuplicateGroups, sameSiteEntries, type KeepBy, type MergeChoice } from '@core/duplicates';
import { Avatar, Button, FormRow, Group, H, IconButton, Label, Muted, Screen, VaultDot } from '../../ui/kit';
import { IconCopy, IconExternal, IconEye, IconEyeOff, IconStar, IconTrash } from '../../ui/icons';
import { KeepByChips, MergePicker } from '../../ui/MergePicker';
import { TotpView } from '../../ui/Totp';
import { HeaderButton } from '../../ui/AppHeader';
import { useSession } from '../../lib/session';
import { useT } from '../../lib/i18n';
import { useTheme } from '../../lib/theme';
import { markUsed, useLastUsed } from '../../lib/usage';
import { copySecret } from '../../lib/clipboard';

/** Salt-okunur form satırı: etiket sütunu + değer + göster/aç/kopyala. */
function ValueRow({ label, value, secret, onCopy, onOpen }: { label: string; value: string; secret?: boolean; onCopy: () => void; onOpen?: () => void }) {
  const { c } = useTheme();
  const [shown, setShown] = useState(!secret);
  return (
    <FormRow
      label={label}
      onPress={onCopy}
      right={
        <View style={{ flexDirection: 'row' }}>
          {secret ? <IconButton label="show" onPress={() => setShown((s) => !s)}>{shown ? <IconEyeOff size={17} color={c.muted} /> : <IconEye size={17} color={c.muted} />}</IconButton> : null}
          {onOpen ? <IconButton label="open" onPress={onOpen}><IconExternal size={17} color={c.muted} /></IconButton> : null}
          <IconButton label="copy" onPress={onCopy}><IconCopy size={17} color={c.muted} /></IconButton>
        </View>
      }
    >
      <Text numberOfLines={1} selectable={!secret} style={{ color: c.fg, fontSize: 16, fontFamily: secret && shown ? (Platform.OS === 'ios' ? 'Menlo' : 'monospace') : undefined }}>
        {shown ? value : '••••••••••••'}
      </Text>
    </FormRow>
  );
}

export default function EntryDetail() {
  const t = useT();
  const { c } = useTheme();
  const nav = useNavigation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { entries, trash, settings, vaults, vaultOf, trashEntry, restore, removeForever } = useSession();
  const e = entries.find((x) => x.id === id) ?? trash.find((x) => x.id === id);
  const inTrash = !!e?.deletedAt;
  const others = e && !inTrash ? sameSiteEntries(e, entries.filter((x) => vaultOf(x.id) === vaultOf(e.id))) : [];
  const [merging, setMerging] = useState(false);
  const [by, setBy] = useState<KeepBy>('used');
  const [choice, setChoice] = useState<MergeChoice | null>(null);
  const lastUsed = useLastUsed(merging);
  const vault = e ? vaults.find((v) => v.id === vaultOf(e.id)) : undefined;

  useLayoutEffect(() => {
    nav.setOptions({
      title: e?.title ?? '',
      headerRight: () =>
        e && !inTrash ? (
          <HeaderButton label={t('edit')} onPress={() => router.push({ pathname: '/entry/edit', params: { id: e.id } })}>{t('edit')}</HeaderButton>
        ) : null,
    });
  }, [nav, e, inTrash, t, c]);

  if (!e) return <Screen><Muted>—</Muted></Screen>;
  /** Copying the password or the 2FA code counts as using the entry. */
  const use = (v: string) => { void markUsed(e.id); return copy(v); };
  const copy = (v: string) => copySecret(v, settings.clipboardClearSeconds, t('copied'));

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar title={e.title} url={e.urls[0]} icon={e.icon} size={52} />
        <View style={{ flex: 1, gap: 2 }}>
          <H>{e.title}</H>
          {vaults.length > 1 && vault ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <VaultDot index={vault.index} />
              <Muted>{vault.name}</Muted>
            </View>
          ) : null}
          {e.tags.length ? <Muted>{e.tags.map((x) => `#${x}`).join('  ')}</Muted> : null}
        </View>
        {e.favorite ? <IconStar size={20} color={c.accent} fill={c.accent} /> : null}
      </View>

      {e.username || e.email || e.password || e.urls.length ? (
        <Group>
          {e.username ? <ValueRow label={t('username')} value={e.username} onCopy={() => copy(e.username)} /> : null}
          {e.email ? <ValueRow label={t('detailEmail')} value={e.email} onCopy={() => copy(e.email!)} /> : null}
          {e.password ? <ValueRow label={t('password')} value={e.password} secret onCopy={() => use(e.password)} /> : null}
          {e.urls.map((u) => (
            <ValueRow key={u} label={t('website')} value={u} onCopy={() => copy(u)} onOpen={() => Linking.openURL(/^https?:/i.test(u) ? u : `https://${u}`)} />
          ))}
        </Group>
      ) : null}

      {e.totp ? (
        <>
          <Label>2FA</Label>
          <TotpView cfg={e.totp} account={e.username || e.email} onCopy={use} />
        </>
      ) : null}

      {e.customFields.length ? (
        <>
          <Label>{t('customFields')}</Label>
          <Group>
            {e.customFields.map((f, i) => (
              <ValueRow key={i} label={f.name} value={f.value} secret={f.hidden} onCopy={() => copy(f.value)} />
            ))}
          </Group>
        </>
      ) : null}

      {e.notes ? (
        <>
          <Label>{t('notes')}</Label>
          <Group><Text selectable style={{ color: c.fg, fontSize: 15, lineHeight: 21, paddingVertical: 10 }}>{e.notes}</Text></Group>
        </>
      ) : null}

      {e.passkeys?.length ? (
        <>
          <Label>{t('editorPasskeysLabel')}</Label>
          <Group>
            {e.passkeys.map((p) => (
              <View key={p.credentialId} style={{ paddingVertical: 8 }}>
                <Text style={{ color: c.fg, fontWeight: '600' }}>{p.rpName || p.rpId}</Text>
                <Muted>{p.userName} · {new Date(p.createdAt).toLocaleDateString()}</Muted>
              </View>
            ))}
          </Group>
          <Muted style={{ marginLeft: 18 }}>{t('passkeyNote')}</Muted>
        </>
      ) : null}

      {e.passwordHistory?.length ? (
        <>
          <Label>{t('history')}</Label>
          <Group>
            {e.passwordHistory.slice().reverse().map((h, i) => (
              <ValueRow key={i} label={new Date(h.changedAt).toLocaleDateString()} value={h.password} secret onCopy={() => copy(h.password)} />
            ))}
          </Group>
        </>
      ) : null}

      <Muted style={{ textAlign: 'center' }}>{t('updated')}: {new Date(e.updatedAt).toLocaleString()}</Muted>

      {e && others.length ? (
        merging ? (
          <>
            <Label>{t('dupMerge')}</Label>
            <Muted style={{ marginHorizontal: 18, marginTop: 6 }}>{t('dupMaybeDescription')}</Muted>
            <KeepByChips value={by} onChange={setBy} />
            <MergePicker
              key={[e, ...others].map((x) => x.id).join()}
              entries={[e, ...others]}
              choice={choice ?? { ids: (findDuplicateGroups([e, ...others]).find((g) => g.includes(e)) ?? (others.length === 1 ? [e, ...others] : [e])).map((x) => x.id) }}
              onChoice={setChoice}
              by={by}
              lastUsed={lastUsed}
              onMerged={(kept) => { setMerging(false); setChoice(null); router.setParams({ id: kept }); }}
            />
          </>
        ) : (
          <Button variant="secondary" title={t('dupMerge')} onPress={() => setMerging(true)} />
        )
      ) : null}

      {inTrash ? (
        <View style={{ gap: 8 }}>
          <Button variant="primary" title={t('restore')} onPress={() => restore(e.id as UUID).then(() => router.back())} />
          <Button
            variant="danger"
            title={t('deleteForever')}
            onPress={() =>
              appAlert(t('deleteForever'), t('confirmDeleteForever'), [
                { text: t('cancel'), style: 'cancel' },
                { text: t('delete'), style: 'destructive', onPress: () => removeForever(e.id).then(() => router.back()) },
              ])
            }
          />
        </View>
      ) : (
        <Button
          variant="danger"
          icon={(col) => <IconTrash size={16} color={col} />}
          title={t('moveToTrash')}
          onPress={() =>
            appAlert(t('moveToTrash'), t('confirmDelete'), [
              { text: t('cancel'), style: 'cancel' },
              { text: t('delete'), style: 'destructive', onPress: () => trashEntry(e.id).then(() => router.back()) },
            ])
          }
        />
      )}
    </Screen>
  );
}
