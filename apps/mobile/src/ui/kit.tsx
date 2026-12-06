/**
 * Apple (iOS HIG) tasarım dili: inset-grouped kartlar, sistem dolguları (kenarlık/gölge yok),
 * kapsül düğmeler, 17pt gövde metni, 44pt dokunma hedefi, hafif haptik geri bildirim.
 * Marka moru yalnızca birincil eylem ve seçim rengi.
 */
import React, { useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, StyleSheet, Platform, Pressable, ScrollView, Text, TextInput, View,
  type TextInputProps, type ViewStyle, type StyleProp, type TextStyle,
} from 'react-native';
import { AppSwitch } from './AppSwitch';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../lib/theme';
import * as Haptics from 'expo-haptics';
import { IconEye, IconEyeOff } from './icons';
import Svg, { Path } from 'react-native-svg';
import { brandIcon, inkOn, isEntryIcon } from '@core/site-icon';

export const tap = () => { if (Platform.OS === 'ios') Haptics.selectionAsync().catch(() => {}); };

export const RADIUS = { control: 999, panel: 26 } as const;
const softShadow: ViewStyle = {};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const logo = require('../../assets/logo.png');
export function Logo({ size = 32 }: { size?: number }) {
  return <Image source={logo} style={{ width: size, height: size, borderRadius: size * 0.22 }} contentFit="contain" />;
}

export function Screen({ children, scroll = true, edges }: { children: React.ReactNode; scroll?: boolean; edges?: ('top' | 'bottom')[] }) {
  const { c } = useTheme();
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 120 }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets // iOS: klavye açılınca içerik kayar, odaktaki alan görünür kalır
    >
      {children}
    </ScrollView>
  ) : (
    <View style={{ flex: 1, padding: 16, gap: 12 }}>{children}</View>
  );
  return (
    <SafeAreaView edges={edges ?? ['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'android' ? 'height' : undefined}>
        {body}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function H({ children, size = 20 }: { children: React.ReactNode; size?: number }) {
  const { c } = useTheme();
  return <Text style={{ color: c.fg, fontSize: size, fontWeight: '700', letterSpacing: -0.4 }}>{children}</Text>;
}

export function Muted({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const { c } = useTheme();
  return <Text style={[{ color: c.muted, fontSize: 13, lineHeight: 18 }, style]}>{children}</Text>;
}

/** Bölüm başlığı (panel üstü). */
export function Label({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return <Text style={{ color: c.muted, fontSize: 13, marginLeft: 18, marginBottom: -8, marginTop: 6 }}>{children}</Text>;
}

/** .panel */
export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View style={[{ backgroundColor: c.elevated, borderRadius: RADIUS.panel, padding: 16, gap: 14 }, softShadow, style]}>
      {children}
    </View>
  );
}

/** .metal yüzeyi (ikincil düğme, çip, avatar). */
export function Metal({ children, style, radius = RADIUS.control }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; radius?: number }) {
  const { c } = useTheme();
  return (
    <View style={[{ borderRadius: radius, backgroundColor: c.fieldBg, overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

/** ui.tsx Button: primary (mor degrade) · secondary (metal) · ghost · danger. */
export function Button({
  title, onPress, variant = 'primary', disabled, loading, small, icon, style,
}: {
  title?: string; onPress?: () => void; variant?: Variant; disabled?: boolean; loading?: boolean; small?: boolean;
  icon?: (color: string) => React.ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  const fg = { primary: '#fff', secondary: c.accent, ghost: c.accent, danger: c.danger }[variant];
  const h = small ? 34 : 50;
  const content = (
    <View style={{ minHeight: h, paddingHorizontal: title ? (small ? 14 : 20) : 0, width: title ? undefined : h, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      {loading ? <ActivityIndicator size="small" color={fg} /> : icon?.(fg)}
      {title ? <Text style={{ color: fg, fontSize: small ? 15 : 17, fontWeight: '600' }}>{title}</Text> : null}
    </View>
  );
  return (
    <Pressable
      onPress={() => { tap(); onPress?.(); }}
      disabled={disabled || loading}
      style={({ pressed }) => [{ opacity: disabled ? 0.4 : pressed ? 0.75 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }, style]}
    >
      {variant === 'primary' ? (
        <View style={{ borderRadius: RADIUS.control, backgroundColor: c.accent, overflow: 'hidden' }}>
          {content}
        </View>
      ) : variant === 'secondary' ? (
        <Metal>{content}</Metal>
      ) : (
        <View style={{ borderRadius: RADIUS.control, backgroundColor: variant === 'danger' ? c.dangerSoft : 'transparent' }}>{content}</View>
      )}
    </Pressable>
  );
}

/** Varsayılanı ikincil (metal) olan Button — mor yalnızca açıkça variant="primary" ile. */
export function Pill(props: React.ComponentProps<typeof Button>) {
  return <Button variant="secondary" {...props} />;
}

/** ui.tsx IconButton: 36px, ghost. */
export function IconButton({ onPress, children, label, active }: { onPress?: () => void; children: React.ReactNode; label: string; active?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed || active ? c.fieldBg : 'transparent', transform: [{ scale: pressed ? 0.9 : 1 }] })}
    >
      {children}
    </Pressable>
  );
}

/** ui.tsx Input / PasswordInput: 12px köşe, hairline, odakta mor kenar. */
export function Field({ secure, right, multiline, style, label, mono, ...rest }: TextInputProps & { secure?: boolean; right?: React.ReactNode; label?: string; mono?: boolean }) {
  const { c } = useTheme();
  const [shown, setShown] = useState(false);
  const [focus, setFocus] = useState(false);
  const box = (
    <View
      style={[{
        flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center',
        backgroundColor: c.fieldBg, borderRadius: multiline ? 18 : RADIUS.control, borderWidth: 1.5,
        borderColor: focus ? c.accentRing : 'transparent', paddingLeft: 16, paddingRight: secure || right ? 6 : 16, minHeight: 46,
      }, style as StyleProp<ViewStyle>]}
    >
      <TextInput
        placeholderTextColor={c.muted}
        selectionColor={c.accent}
        secureTextEntry={secure && !shown}
        autoCapitalize="none"
        autoCorrect={false}
        multiline={multiline}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={{
          flex: 1, color: c.fg, fontSize: 17, paddingVertical: 11, minHeight: multiline ? 96 : undefined,
          textAlignVertical: multiline ? 'top' : 'center', fontFamily: secure || mono ? (Platform.OS === 'ios' ? 'Menlo' : 'monospace') : undefined, letterSpacing: secure ? 0.6 : 0,
        }}
        {...rest}
      />
      {right}
      {secure ? (
        <IconButton label="show" onPress={() => setShown((s) => !s)}>
          {shown ? <IconEyeOff size={17} color={c.muted} /> : <IconEye size={17} color={c.muted} />}
        </IconButton>
      ) : null}
    </View>
  );
  if (!label) return box;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: c.muted, fontSize: 13, marginLeft: 4 }}>{label}</Text>
      {box}
    </View>
  );
}

/** ui.tsx ErrorText */
export function ErrorText({ children }: { children?: React.ReactNode }) {
  const { c } = useTheme();
  if (!children) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8, borderRadius: 18, borderWidth: 1, borderColor: c.dangerSoft, backgroundColor: c.dangerSoft, paddingHorizontal: 12, paddingVertical: 9 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.danger, marginTop: 6 }} />
      <Text style={{ color: c.danger, fontSize: 12.5, flex: 1, lineHeight: 18 }}>{children}</Text>
    </View>
  );
}

/** Segment seçici: panel-muted yuvası içinde metal seçili hücre. */
export function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const { c, dark } = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.fieldBg, borderRadius: 999, padding: 2, gap: 2 }}>
      {options.map((o) => {
        const active = o.value === value;
        const inner = <Text numberOfLines={1} style={{ color: active ? c.fg : c.muted, fontWeight: active ? '600' : '500', fontSize: 14, textAlign: 'center', paddingVertical: 7 }}>{o.label}</Text>;
        return (
          <Pressable key={String(o.value)} onPress={() => { tap(); onChange(o.value); }} style={{ flex: 1 }}>
            {active ? <View style={{ borderRadius: 999, backgroundColor: dark ? '#636366' : '#fff', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } }}>{inner}</View> : inner}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Filtre çipleri (eklentideki sekme hapları gibi). */
export function Chips<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => { tap(); onChange(o.value); }} style={{ borderRadius: 999, backgroundColor: active ? c.accent : c.fieldBg }}>
            <Text style={{ color: active ? '#fff' : c.fg, fontWeight: '600', fontSize: 14, paddingHorizontal: 14, paddingVertical: 7 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function ToggleRow({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.fg, fontSize: 17 }}>{label}</Text>
        {hint ? <Muted>{hint}</Muted> : null}
      </View>
      <AppSwitch value={value} onValueChange={onChange} />
    </View>
  );
}

/** brand.tsx Avatar: metal daire + baş harf. */
/** The icon the browser extension saved, else a bundled brand logo, else the first letter.
    Nothing is fetched from the site. */
export function Avatar({ title, url, icon, size = 40 }: { title: string; url?: string | undefined; icon?: string | undefined; size?: number }) {
  const { c } = useTheme();
  const [broken, setBroken] = useState(false);
  const radius = size * 0.28;
  if (icon && !broken && isEntryIcon(icon)) {
    return (
      <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }}>
        <Image source={{ uri: icon }} style={{ width: size * 0.58, height: size * 0.58 }} contentFit="contain" onError={() => setBroken(true)} />
      </View>
    );
  }
  const brand = brandIcon(url);
  if (brand) {
    return (
      <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: brand.color, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24"><Path d={brand.path} fill={inkOn(brand.color)} /></Svg>
      </View>
    );
  }
  const label = title.trim().replace(/^www\./, '');
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: c.accent, fontWeight: '600', fontSize: size * 0.42 }}>{(label[0] ?? '?').toUpperCase()}</Text>
    </View>
  );
}

export function StrengthBar({ score }: { score: 0 | 1 | 2 | 3 | 4 }) {
  const { c } = useTheme();
  const col = [c.danger, c.danger, c.warn, c.ok, c.ok][score];
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ flex: 1, height: 4, borderRadius: 999, backgroundColor: i < Math.max(1, score) ? col : c.fieldBg }} />
      ))}
    </View>
  );
}

/** Liste satırı: ikon + başlık + değer + sağ ok. */
export function Row({ icon, label, value, onPress, right }: { icon?: React.ReactNode; label: string; value?: string; onPress?: () => void; right?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, opacity: pressed ? 0.5 : 1 })}>
      {icon}
      <Text style={{ color: c.fg, fontSize: 17, flex: 1 }}>{label}</Text>
      {value ? <Text style={{ color: c.muted, fontSize: 17 }}>{value}</Text> : null}
      {right}
    </Pressable>
  );
}

/** iOS büyük başlık (34pt, sıkı harf aralığı) + sağda isteğe bağlı eylem. */
export function LargeTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, paddingBottom: 2, paddingHorizontal: 4 }}>
      <Text style={{ color: c.fg, fontSize: 34, fontWeight: '700', letterSpacing: 0.37 }}>{title}</Text>
      {right}
    </View>
  );
}

/** Kasa renk noktası (eklentideki vaultDot ile aynı sıra: mor, gök, zümrüt, kehribar, gül, deniz). */
const VAULT_DOTS = ['', '#38BDF8', '#34D399', '#FBBF24', '#FB7185', '#5EEAD4'];
export function vaultColor(accent: string, index: number): string {
  return VAULT_DOTS[Math.max(0, index) % VAULT_DOTS.length] || accent;
}
export function VaultDot({ index, size = 8 }: { index: number; size?: number }) {
  const { c } = useTheme();
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: vaultColor(c.accent, index) }} />;
}

const OUTER = 26;
const INNER = 6;

/**
 * Birleşik hap grubu (eklentideki inline kartlar gibi): her satır kendi dolgusunda,
 * aralarında 2px boşluk; grubun dış köşeleri ~26, iç köşeleri 6.
 */
export function Group({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[{ gap: 2 }, style]}>
      {items.map((ch, i) => {
        const first = i === 0, last = i === items.length - 1;
        return (
          <View
            key={i}
            style={{
              backgroundColor: c.elevated, paddingHorizontal: 18, paddingVertical: 4, minHeight: 50, justifyContent: 'center',
              borderTopLeftRadius: first ? OUTER : INNER, borderTopRightRadius: first ? OUTER : INNER,
              borderBottomLeftRadius: last ? OUTER : INNER, borderBottomRightRadius: last ? OUTER : INNER,
            }}
          >
            {ch}
          </View>
        );
      })}
    </View>
  );
}

/** Form satırı: solda ~76px sabit etiket sütunu, yanında değer. Group içinde kullanılır. */
export const LABEL_COL = 76;
export function FormRow({ label, children, right, onPress }: { label: string; children: React.ReactNode; right?: React.ReactNode; onPress?: () => void }) {
  const { c } = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46 }}>
      <Text numberOfLines={1} style={{ width: LABEL_COL, color: c.muted, fontSize: 13 }}>{label}</Text>
      <View style={{ flex: 1 }}>{children}</View>
      {right}
    </View>
  );
  return onPress ? <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>{body}</Pressable> : body;
}

/** FormRow + kenarlıksız giriş. */
export function FormInput({ label, secure, right, mono, ...rest }: TextInputProps & { label: string; secure?: boolean; right?: React.ReactNode; mono?: boolean }) {
  const { c } = useTheme();
  const [shown, setShown] = useState(false);
  return (
    <FormRow
      label={label}
      right={
        <>
          {right}
          {secure ? (
            <IconButton label="show" onPress={() => setShown((s) => !s)}>
              {shown ? <IconEyeOff size={17} color={c.muted} /> : <IconEye size={17} color={c.muted} />}
            </IconButton>
          ) : null}
        </>
      }
    >
      <TextInput
        placeholderTextColor={c.muted}
        selectionColor={c.accent}
        secureTextEntry={secure && !shown}
        autoCapitalize="none"
        autoCorrect={false}
        style={{
          color: c.fg, fontSize: 16, paddingVertical: 10, minHeight: rest.multiline ? 88 : undefined,
          textAlignVertical: rest.multiline ? 'top' : 'center',
          fontFamily: secure || mono ? (Platform.OS === 'ios' ? 'Menlo' : 'monospace') : undefined,
        }}
        {...rest}
      />
    </FormRow>
  );
}
