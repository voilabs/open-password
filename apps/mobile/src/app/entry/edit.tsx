import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { appAlert } from '../../ui/AppAlert';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import type { CustomField, PasskeyCredential, TotpConfig, VaultEntryInput } from '@core/types';
import { emptyEntryInput } from '@core/vault';
import { generatePassword, passwordStrength } from '@core/generator';
import { parseTotpInput, toOtpauthUri } from '@core/totp';
import { Button, ErrorText, FormInput, FormRow, Group, IconButton, Label, Muted, Pill, Screen, StrengthBar, ToggleRow, VaultDot, tap } from '../../ui/kit';
import { IconExternal, IconPlus, IconQr, IconSparkles, IconTrash } from '../../ui/icons';
import { useSession } from '../../lib/session';
import { useT } from '../../lib/i18n';
import { useTheme } from '../../lib/theme';
import { onScan } from '../../lib/scanBus';

/** Kaydın gideceği kasa: her kaydetmede seçilir (yalnızca açık kasalar). */
function VaultPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { c } = useTheme();
  const { vaults } = useSession();
  const open = vaults.filter((v) => v.open);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
      {open.map((v) => {
        const active = v.id === value;
        return (
          <Pressable
            key={v.id}
            onPress={() => { tap(); onChange(v.id); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: active ? c.accentSoft : c.fieldBg, borderWidth: 1.5, borderColor: active ? c.accentRing : 'transparent' }}
          >
            <VaultDot index={v.index} />
            <Text style={{ color: c.fg, fontSize: 14, fontWeight: active ? '600' : '500' }}>{v.name}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export default function EntryEditor() {
  const t = useT();
  const { c } = useTheme();
  const nav = useNavigation();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { entries, add, move, settings, vaults, vaultOf, activeVaultId } = useSession();
  const existing = id ? entries.find((e) => e.id === id) : undefined;

  const base: VaultEntryInput = existing
    ? (({ id: _i, createdAt: _c, updatedAt: _u, passwordHistory: _h, deletedAt: _d, ...rest }) => rest)(existing)
    : emptyEntryInput();
  const [vaultId, setVaultId] = useState(existing ? vaultOf(existing.id) : activeVaultId);
  const [title, setTitle] = useState(base.title);
  const [username, setUsername] = useState(base.username);
  const [email, setEmail] = useState(base.email ?? '');
  const [password, setPassword] = useState(base.password);
  const [url, setUrl] = useState(base.urls.join(', '));
  const [notes, setNotes] = useState(base.notes);
  const [tags, setTags] = useState(base.tags.join(', '));
  const [favorite, setFavorite] = useState(base.favorite);
  const [totpText, setTotpText] = useState(base.totp ? toOtpauthUri(base.totp) : '');
  const [fields, setFields] = useState<CustomField[]>([...base.customFields]);
  const [passkeys, setPasskeys] = useState<PasskeyCredential[]>([...(base.passkeys ?? [])]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => nav.setOptions({ title: existing ? t('editEntry') : t('newEntry') }), [nav, existing, t]);
  useEffect(() => onScan(setTotpText), []);

  const save = async () => {
    setErr(null);
    let totp: TotpConfig | undefined;
    try {
      totp = totpText.trim() ? parseTotpInput(totpText.trim()) : undefined;
    } catch (e) {
      return setErr((e as Error).message);
    }
    const input: VaultEntryInput = {
      ...base,
      title: title || totp?.issuer || url,
      username,
      email: email.trim(),
      password,
      urls: url.split(',').map((s) => s.trim()).filter(Boolean),
      notes,
      tags: tags.split(',').map((s) => s.trim()).filter(Boolean),
      favorite,
      totp,
      customFields: fields.filter((f) => f.name.trim()),
      passkeys,
    };
    setBusy(true);
    try {
      if (existing) await move(existing.id, input, vaultId);
      else await add(input, vaultId);
      router.back();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removePasskey = (p: PasskeyCredential) =>
    appAlert(t('editorPasskeyRemove'), t('editorPasskeyRemoveMsg', p.rpName || p.rpId), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete'), style: 'destructive', onPress: () => setPasskeys((ps) => ps.filter((x) => x.credentialId !== p.credentialId)) },
    ]);

  const strength = passwordStrength(password);
  const setField = (i: number, patch: Partial<CustomField>) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const firstUrl = url.split(',')[0]?.trim();

  return (
    <Screen>
      {vaults.filter((v) => v.open).length > 1 ? (
        <>
          <Label>{t('inlineVault')}</Label>
          <VaultPicker value={vaultId} onChange={setVaultId} />
        </>
      ) : null}

      <Group>
        <FormInput label={t('title')} value={title} onChangeText={setTitle} autoCapitalize="sentences" placeholder={t('title')} />
        <FormInput label={t('username')} value={username} onChangeText={setUsername} textContentType="username" placeholder="—" />
        <FormInput label={t('detailEmail')} value={email} onChangeText={setEmail} keyboardType="email-address" textContentType="emailAddress" placeholder="—" />
        <FormInput
          label={t('password')}
          value={password}
          onChangeText={setPassword}
          secure
          placeholder="—"
          right={<IconButton label="generate" onPress={() => setPassword(generatePassword(settings.generator))}><IconSparkles size={17} color={c.accent} /></IconButton>}
        />
        <FormInput label={t('website')} value={url} onChangeText={setUrl} keyboardType="url" placeholder="example.com" />
      </Group>
      {password ? (
        <View style={{ gap: 4, paddingHorizontal: 18 }}>
          <StrengthBar score={strength.score} />
          <Text style={{ color: c.muted, fontSize: 12 }}>{strength.label} · {Math.round(strength.bits)} bit</Text>
        </View>
      ) : null}

      <Label>2FA</Label>
      <Group>
        <FormInput label="TOTP" value={totpText} onChangeText={setTotpText} placeholder={t('totpSecret')} mono />
      </Group>
      <Pill small icon={(col) => <IconQr size={16} color={col} />} title={t('scanQr')} onPress={() => router.push('/scan')} />

      {existing ? (
        <>
          <Label>{t('editorPasskeysLabel')}</Label>
          <Group>
            {passkeys.length === 0 ? <Muted>{t('editorPasskeysEmpty')}</Muted> : null}
            {passkeys.map((p) => (
              <FormRow key={p.credentialId} label={p.rpId} right={<IconButton label={t('editorPasskeyRemove')} onPress={() => removePasskey(p)}><IconTrash size={16} color={c.danger} /></IconButton>}>
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 15 }}>{p.userName || p.userDisplayName || p.rpName}</Text>
                <Muted>{new Date(p.createdAt).toLocaleDateString()}</Muted>
              </FormRow>
            ))}
          </Group>
          <Muted style={{ marginHorizontal: 18 }}>{t('editorPasskeysHint')}</Muted>
          {firstUrl ? (
            <Pill small icon={(col) => <IconExternal size={15} color={col} />} title={t('editorPasskeyAdd')} onPress={() => Linking.openURL(/^https?:/i.test(firstUrl) ? firstUrl : `https://${firstUrl}`)} />
          ) : null}
        </>
      ) : null}

      <Label>{t('customFields')}</Label>
      {fields.map((f, i) => (
        <Group key={i}>
          <FormInput label={t('fieldName')} value={f.name} onChangeText={(v) => setField(i, { name: v })} />
          <FormInput label={t('fieldValue')} value={f.value} secure={f.hidden} onChangeText={(v) => setField(i, { value: v })} />
          <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 6 }}>
            <Pill small title={`${t('hidden')}: ${f.hidden ? '✓' : '—'}`} onPress={() => setField(i, { hidden: !f.hidden })} />
            <Button small variant="danger" icon={(col) => <IconTrash size={15} color={col} />} title={t('delete')} onPress={() => setFields((fs) => fs.filter((_, j) => j !== i))} />
          </View>
        </Group>
      ))}
      <Pill small icon={(col) => <IconPlus size={15} color={col} />} title={t('addField')} onPress={() => setFields((fs) => [...fs, { name: '', value: '', hidden: false }])} />

      <Group>
        <FormInput label={t('tags')} value={tags} onChangeText={setTags} placeholder="a, b" />
        <FormInput label={t('notes')} value={notes} onChangeText={setNotes} multiline autoCapitalize="sentences" />
        <ToggleRow label={t('favorite')} value={favorite} onChange={setFavorite} />
      </Group>

      <ErrorText>{err}</ErrorText>
      <Button variant="primary" title={t('save')} loading={busy} onPress={save} disabled={!title && !url && !totpText} />
      <Button variant="ghost" title={t('cancel')} onPress={() => router.back()} />
    </Screen>
  );
}
