/**
 * iOS görünümlü uyarı penceresi. iOS'ta sistemin Alert'i açılır; Android'de Material diyaloğu yerine
 * ortada, yayla büyüyerek açılan, düğmeleri ince çizgilerle ayrılmış özel bir pencere çizilir.
 *
 * Kullanım Alert.alert ile aynı: appAlert(title, message, buttons). Kökte <AlertHost /> olmalı.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Modal, Platform, Pressable, StyleSheet, Text, View, type AlertButton } from 'react-native';
import { useTheme } from '../lib/theme';

type Pending = { title: string; message?: string; buttons: AlertButton[] };
let present: ((p: Pending) => void) | null = null;

export function appAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  const list = buttons?.length ? buttons : [{ text: 'OK' }];
  if (Platform.OS === 'ios' || !present) {
    Alert.alert(title, message, list);
    return;
  }
  present({ title, message, buttons: list });
}

export function AlertHost() {
  const { c, dark } = useTheme();
  const [req, setReq] = useState<Pending | null>(null);
  const a = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (Platform.OS === 'ios') return;
    present = (p) => {
      setReq(p);
      a.setValue(0);
      Animated.spring(a, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 260, mass: 0.7 }).start();
    };
    return () => {
      present = null;
    };
  }, [a]);

  if (Platform.OS === 'ios' || !req) return null;

  // İptal en sona değil, iOS'taki gibi: iki düğmede solda; üç ve fazlasında alt alta, en altta.
  const cancel = req.buttons.find((b) => b.style === 'cancel');
  const rest = req.buttons.filter((b) => b !== cancel);
  const row = req.buttons.length === 2;
  const ordered = row ? (cancel ? [cancel, ...rest] : rest) : cancel ? [...rest, cancel] : rest;

  const close = (b?: AlertButton) => {
    Animated.timing(a, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => {
      setReq(null);
      b?.onPress?.();
    });
  };

  const card = dark ? 'rgba(44,44,46,0.98)' : 'rgba(250,250,252,0.98)';
  const sep = dark ? 'rgba(255,255,255,0.12)' : 'rgba(60,60,67,0.22)';
  const pressedBg = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)';

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={() => close(cancel)}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: 'rgba(0,0,0,0.4)', opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
        <Animated.View
          style={{
            width: 280,
            borderRadius: 16,
            overflow: 'hidden',
            backgroundColor: card,
            transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }) }],
          }}
        >
          <View style={{ paddingTop: 20, paddingBottom: 18, paddingHorizontal: 18, gap: 4, alignItems: 'center' }}>
            <Text style={{ color: c.fg, fontSize: 17, fontWeight: '600', textAlign: 'center' }}>{req.title}</Text>
            {req.message ? <Text style={{ color: c.fg, fontSize: 13, lineHeight: 18, textAlign: 'center' }}>{req.message}</Text> : null}
          </View>
          <View style={{ flexDirection: row ? 'row' : 'column', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sep }}>
            {ordered.map((b, i) => (
              <Pressable
                key={i}
                onPress={() => close(b)}
                style={({ pressed }) => ({
                  flex: row ? 1 : undefined,
                  height: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: pressed ? pressedBg : 'transparent',
                  borderLeftWidth: row && i > 0 ? StyleSheet.hairlineWidth : 0,
                  borderTopWidth: !row && i > 0 ? StyleSheet.hairlineWidth : 0,
                  borderColor: sep,
                })}
              >
                <Text style={{ fontSize: 17, color: b.style === 'destructive' ? c.danger : c.accent, fontWeight: b.style === 'cancel' ? '600' : '400' }}>
                  {b.text ?? 'OK'}
                </Text>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });
