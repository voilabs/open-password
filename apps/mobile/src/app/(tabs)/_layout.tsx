import React, { useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import PagerView from 'react-native-pager-view';
import { NativeTabs } from 'expo-router/native-tabs';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../lib/theme';
import { useT } from '../../lib/i18n';
import VaultList from './index';
import Generator from './generator';
import Health from './health';
import Settings from './settings';

type IconName = React.ComponentProps<typeof MaterialIcons>['name'];
const PAD = 6;

const AnimatedPager = Animated.createAnimatedComponent(PagerView);

/**
 * Basınca hafifçe büzülen sekme. Rengi sayfa kaymasına bağlı: mor katmanın saydamlığı,
 * göstergenin bu sekmeye uzaklığıyla değişir; kaydırma bitmeden renk geçer.
 */
function TabItem({ i, progress, label, icon, muted, accent, onPress }: {
  i: number; progress: Animated.AnimatedAddition;
  label: string; icon: IconName; muted: string; accent: string; onPress: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, damping: 12, stiffness: 320 }).start();
  const on = progress.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [0, 1, 0], extrapolate: 'clamp' });
  const off = on.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const layer = (color: string, weight: '500' | '600') => (
    <>
      <MaterialIcons name={icon} size={22} color={color} />
      <Text numberOfLines={1} style={[styles.label, { color, fontWeight: weight }]}>
        {label}
      </Text>
    </>
  );
  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={label} onPressIn={() => to(0.86)} onPressOut={() => to(1)} onPress={onPress} style={styles.item}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Animated.View style={{ alignItems: 'center', gap: 2, opacity: off }}>{layer(muted, '500')}</Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', gap: 2, opacity: on }]}>{layer(accent, '600')}</Animated.View>
      </Animated.View>
    </Pressable>
  );
}

/**
 * Android: sayfalar yerel bir sayfa çeviricide (ViewPager2) durur; parmakla sürüklenir,
 * yandaki sayfa sürüklerken görünür. Cam çubuktaki gösterge sayfa kaymasına doğrudan bağlıdır
 * (yerel sürücüde, 60/120 fps), kayarken damla gibi uzar.
 */
function AndroidTabs() {
  const { c, dark } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const pager = useRef<PagerView>(null);
  const [index, setIndex] = useState(0);
  const [w, setW] = useState(0);
  const position = useRef(new Animated.Value(0)).current;
  const offset = useRef(new Animated.Value(0)).current;

  const tabs: { key: string; label: string; icon: IconName; Page: React.ComponentType }[] = [
    { key: 'index', label: t('vault'), icon: 'vpn-key', Page: VaultList },
    { key: 'generator', label: t('generator'), icon: 'auto-awesome', Page: Generator },
    { key: 'health', label: t('security'), icon: 'shield', Page: Health },
    { key: 'settings', label: t('settings'), icon: 'settings', Page: Settings },
  ];
  const n = tabs.length;
  const slot = w > 0 ? (w - PAD * 2) / n : 0;
  const progress = useRef(Animated.add(position, offset)).current;

  const glass = dark ? 'rgba(38,38,42,0.80)' : 'rgba(255,255,255,0.82)';
  const rim = dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.95)';
  const sheen = dark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.55)';

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <AnimatedPager
        ref={pager}
        style={{ flex: 1 }}
        initialPage={0}
        overdrag
        offscreenPageLimit={1}
        onPageScroll={Animated.event([{ nativeEvent: { position, offset } }], { useNativeDriver: true })}
        onPageSelected={(e) => {
          const i = e.nativeEvent.position;
          if (i !== index) void Haptics.selectionAsync();
          setIndex(i);
        }}
      >
        {tabs.map(({ key, Page }) => (
          <View key={key} style={{ flex: 1 }} collapsable={false}>
            <Page />
          </View>
        ))}
      </AnimatedPager>

      <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 10) + 4 }]}>
        <View
          onLayout={(e) => setW(e.nativeEvent.layout.width)}
          style={[styles.bar, { backgroundColor: glass, borderColor: rim, shadowColor: dark ? '#000' : '#3c3c43' }]}
        >
          <View pointerEvents="none" style={[styles.sheen, { backgroundColor: sheen }]} />
          {slot > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.indicator,
                {
                  width: slot,
                  backgroundColor: c.accentSoft,
                  borderColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.7)',
                  transform: [
                    { translateX: progress.interpolate({ inputRange: [0, n - 1], outputRange: [0, slot * (n - 1)], extrapolate: 'clamp' }) },
                    { scaleX: offset.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.22, 1], extrapolate: 'clamp' }) },
                  ],
                },
              ]}
            />
          )}
          {tabs.map((tab, i) => (
            <TabItem
              key={tab.key}
              i={i}
              progress={progress}
              label={tab.label}
              icon={tab.icon}
              muted={c.muted}
              accent={c.accent}
              onPress={() => pager.current?.setPage(i)}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

/**
 * iOS: yerel sekme çubuğu (iOS 26'da Liquid Glass, kaydırınca küçülür).
 * Android: AndroidTabs (yerel sayfa çevirici + cam çubuk).
 * Not: Icon/Label, Trigger'ın DOĞRUDAN çocuğu olmalı; sarmalayıcı bileşen tanınmaz.
 */
export default function TabsLayout() {
  const { c } = useTheme();
  const t = useT();
  if (Platform.OS === 'android') return <AndroidTabs />;
  return (
    <NativeTabs tintColor={c.accent} minimizeBehavior="onScrollDown" iconColor={{ default: c.muted, selected: c.accent }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t('vault')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'key', selected: 'key.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="generator">
        <NativeTabs.Trigger.Label>{t('generator')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="wand.and.stars" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="health">
        <NativeTabs.Trigger.Label>{t('security')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'shield', selected: 'shield.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>{t('settings')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 20, right: 20 },
  bar: {
    flexDirection: 'row',
    padding: PAD,
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
    elevation: 12,
    shadowOpacity: 0.22,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
  },
  sheen: { position: 'absolute', left: 0, right: 0, top: 0, height: '50%' },
  indicator: { position: 'absolute', top: PAD, bottom: PAD, left: PAD, borderRadius: 999, borderWidth: 1 },
  item: { flex: 1, height: 54, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11 },
});
