import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { IconArrowLeft, IconX } from './icons';
import { tap } from './kit';
import { useTheme } from '../lib/theme';

const GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable();

/**
 * Başlık düğmesi: iOS 26'da gerçek Liquid Glass (GlassView), renk şeması uygulama temasından;
 * eski iOS / Android'de temaya bağlı yuvarlak düğme.
 */
export function HeaderButton({ onPress, children, label }: { onPress: () => void; children: React.ReactNode; label: string }) {
  const { c, dark } = useTheme();
  const inner = typeof children === 'string' ? <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>{children}</Text> : children;
  const box = { minWidth: 44, height: 44, borderRadius: 22, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.94 : 1 }] })}
    >
      {GLASS ? (
        <GlassView isInteractive glassEffectStyle="regular" colorScheme={dark ? 'dark' : 'light'} style={box}>{inner}</GlassView>
      ) : (
        <View style={[box, { backgroundColor: c.elevated, borderWidth: 1, borderColor: c.line }]}>{inner}</View>
      )}
    </Pressable>
  );
}

/**
 * Tüm yığın ekranları için başlık: yerel başlık sistem temasını izlediğinden
 * (cam düğmeler, yazı renkleri) uygulama temasıyla uyuşmuyordu; bu tamamen temaya bağlı.
 */
/** native-stack `header` prop'unun kullandığımız kısmı. */
interface HeaderProps {
  navigation: { goBack(): void };
  route: { name: string };
  back?: unknown;
  options: {
    title?: unknown;
    presentation?: string;
    headerRight?: (p: { tintColor?: string; canGoBack: boolean }) => React.ReactNode;
  };
}

export function AppHeader({ navigation, options, back, route }: HeaderProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const modal = options.presentation === 'modal' || options.presentation === 'formSheet';
  const title = typeof options.title === 'string' ? options.title : route.name;
  const right = options.headerRight?.({ tintColor: c.accent, canGoBack: !!back });
  return (
    <View style={{ backgroundColor: c.bg, paddingTop: modal && Platform.OS === 'ios' ? 10 : insets.top + 4, paddingBottom: 8, paddingHorizontal: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 }}>
        <View style={{ minWidth: 40, alignItems: 'flex-start' }}>
          {back || modal ? (
            <HeaderButton label="back" onPress={() => navigation.goBack()}>
              {modal ? <IconX size={18} color={c.fg} strokeWidth={2.2} /> : <IconArrowLeft size={19} color={c.fg} strokeWidth={2.2} />}
            </HeaderButton>
          ) : null}
        </View>
        <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: c.fg, fontSize: 17, fontWeight: '600' }}>{title}</Text>
        <View style={{ minWidth: 40, alignItems: 'flex-end' }}>{right}</View>
      </View>
    </View>
  );
}
