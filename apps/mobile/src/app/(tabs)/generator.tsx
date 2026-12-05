import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { estimateEntropy, generatePassword, passwordStrength, type PasswordOptions } from '@core/generator';
import { IconCopy, IconRefresh } from '../../ui/icons';
import { LargeTitle, Card, Label, Muted, Pill, Screen, StrengthBar, ToggleRow } from '../../ui/kit';
import { useSession } from '../../lib/session';
import { useT } from '../../lib/i18n';
import { useTheme } from '../../lib/theme';
import { copySecret } from '../../lib/clipboard';

const LENGTHS = [8, 12, 16, 20, 24, 32, 48, 64];

export default function Generator() {
  const t = useT();
  const { c } = useTheme();
  const { settings, updateSettings } = useSession();
  const opts = settings.generator;
  const [pw, setPw] = useState('');

  const regen = useCallback(() => {
    try {
      setPw(generatePassword(opts));
    } catch {
      setPw('');
    }
  }, [opts]);
  useEffect(regen, [regen]);

  const set = (patch: Partial<PasswordOptions>) => updateSettings({ generator: { ...opts, ...patch } });
  const strength = passwordStrength(pw);

  return (
    <Screen edges={["top"]}>
      <LargeTitle title={t("generator")} />
      <Card>
        <Pressable onPress={() => copySecret(pw, settings.clipboardClearSeconds, t('copied'))}>
          <Text selectable style={{ color: c.fg, fontSize: 22, fontFamily: 'monospace', textAlign: 'center', paddingVertical: 12 }}>{pw || '—'}</Text>
        </Pressable>
        <StrengthBar score={strength.score} />
        <Muted style={{ textAlign: 'center' }}>{strength.label} · {t('entropy')} ≈ {Math.round(estimateEntropy(opts))} bit</Muted>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pill style={{ flex: 1 }} icon={(col) => <IconRefresh size={16} color={col} />} title={t('generate')} onPress={regen} />
          <Pill style={{ flex: 1 }} variant="primary" icon={(col) => <IconCopy size={16} color={col} />} title={t('copy')} onPress={() => copySecret(pw, settings.clipboardClearSeconds, t('copied'))} />
        </View>
      </Card>

      <Label>{t('length')}: {opts.length}</Label>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {LENGTHS.map((n) => (
            <Pill key={n} small variant={n === opts.length ? 'primary' : 'secondary'} title={String(n)} onPress={() => set({ length: n })} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pill small style={{ flex: 1 }} title="−" onPress={() => set({ length: Math.max(4, opts.length - 1) })} />
          <Pill small style={{ flex: 1 }} title="+" onPress={() => set({ length: Math.min(128, opts.length + 1) })} />
        </View>
      </Card>

      <Card>
        <ToggleRow label={t('lowercase')} value={opts.lowercase} onChange={(v) => set({ lowercase: v })} />
        <ToggleRow label={t('uppercase')} value={opts.uppercase} onChange={(v) => set({ uppercase: v })} />
        <ToggleRow label={t('digits')} value={opts.digits} onChange={(v) => set({ digits: v })} />
        <ToggleRow label={t('symbols')} value={opts.symbols} onChange={(v) => set({ symbols: v })} />
        <ToggleRow label={t('excludeAmbiguous')} value={opts.excludeAmbiguous} onChange={(v) => set({ excludeAmbiguous: v })} />
      </Card>
    </Screen>
  );
}
