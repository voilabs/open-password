import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { AppSwitch } from './AppSwitch';
import { showActionSheet } from './ActionSheet';
import { IconChevronDown } from './icons';
import { tap } from './kit';
import { useTheme } from '../lib/theme';

type IconC = (p: { size?: number; color?: string; strokeWidth?: number }) => React.ReactElement;

/** iPhone Ayarlar tarzı renkli ikon karesi. */
export function Tile({ Icon, bg }: { Icon: IconC; bg: string }) {
  return (
    <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={17} color="#fff" strokeWidth={2.1} />
    </View>
  );
}

interface Base {
  Icon: IconC;
  tint: string;
  label: string;
  hint?: string;
}

function Shell({ Icon, tint, label, hint, right, tone, onPress }: Base & { right?: React.ReactNode; tone?: 'danger'; onPress?: () => void }) {
  const { c } = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingVertical: 6 }}>
      <Tile Icon={Icon} bg={tint} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: tone === 'danger' ? c.danger : c.fg, fontSize: 16 }}>{label}</Text>
        {hint ? <Text style={{ color: c.muted, fontSize: 12.5, lineHeight: 17, marginTop: 1 }}>{hint}</Text> : null}
      </View>
      {right}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ opacity: pressed ? 0.55 : 1 })}>
      {body}
    </Pressable>
  );
}

const Chevron = () => {
  const { c } = useTheme();
  return <View style={{ transform: [{ rotate: '-90deg' }] }}><IconChevronDown size={15} color={c.muted} strokeWidth={2.4} /></View>;
};

/** Gezinme satırı: sağda gri değer + chevron. */
export function NavItem({ value, onPress, tone, chevron = true, ...b }: Base & { value?: string; onPress: () => void; tone?: 'danger'; chevron?: boolean }) {
  const { c } = useTheme();
  return (
    <Shell
      {...b}
      tone={tone}
      onPress={onPress}
      right={
        <>
          {value ? <Text numberOfLines={1} style={{ color: c.muted, fontSize: 16, maxWidth: 150 }}>{value}</Text> : null}
          {chevron ? <Chevron /> : null}
        </>
      }
    />
  );
}

export function SwitchItem({ value, onChange, ...b }: Base & { value: boolean; onChange: (v: boolean) => void }) {
  const { c } = useTheme();
  return (
    <Shell
      {...b}
      right={<AppSwitch value={value} onValueChange={(v) => { tap(); onChange(v); }} />}
    />
  );
}

/** Seçenek satırı: dokununca sistem seçim menüsü (iOS action sheet, Android uyarı listesi). */
export function PickItem<T extends string | number>({
  value, options, onChange, cancel, ...b
}: Base & { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; cancel: string }) {
  const current = options.find((o) => o.value === value)?.label;
  const open = () => {
    void showActionSheet({ title: b.label, options: options.map((o) => ({ label: o.label, selected: o.value === value })), cancel }).then((i) => {
      if (i != null) onChange(options[i]!.value);
    });
  };
  return <NavItem {...b} value={current} onPress={open} />;
}
