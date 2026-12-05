/**
 * iOS görünümlü seçim sayfası. iOS'ta sistemin ActionSheetIOS'u açılır; Android'de aynı düzende
 * (başlık + seçenek grubu, ayrı bir İptal kartı) alttan yayla kayan özel bir sayfa çizilir.
 *
 * Kullanım: kökte bir kez <ActionSheetHost /> koy, sonra showActionSheet({...}) çağır.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, Animated, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../lib/theme';
import { IconCheck } from './icons';

export type SheetOption = { label: string; destructive?: boolean; selected?: boolean };
export type SheetRequest = { title?: string; message?: string; options: SheetOption[]; cancel: string };

type Pending = SheetRequest & { resolve: (i: number | null) => void };
let present: ((p: Pending) => void) | null = null;

/** Seçilen seçeneğin sırasını döndürür; iptalde null. */
export function showActionSheet(req: SheetRequest): Promise<number | null> {
  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      const destructive = req.options.findIndex((o) => o.destructive);
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: req.title,
          message: req.message,
          options: [...req.options.map((o) => (o.selected ? `✓ ${o.label}` : o.label)), req.cancel],
          cancelButtonIndex: req.options.length,
          destructiveButtonIndex: destructive >= 0 ? destructive : undefined,
        },
        (i) => resolve(i < req.options.length ? i : null),
      );
      return;
    }
    if (!present) return resolve(null);
    present({ ...req, resolve });
  });
}

export function ActionSheetHost() {
  const { c, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const [req, setReq] = useState<Pending | null>(null);
  const [visible, setVisible] = useState(false);
  const y = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (Platform.OS === 'ios') return;
    present = (p) => {
      setReq(p);
      setVisible(true);
      y.setValue(1);
      Animated.spring(y, { toValue: 0, useNativeDriver: true, damping: 20, stiffness: 220, mass: 0.9 }).start();
    };
    return () => {
      present = null;
    };
  }, [y]);

  if (Platform.OS === 'ios' || !req) return null;

  const close = (i: number | null) => {
    Animated.timing(y, { toValue: 1, duration: 180, useNativeDriver: true }).start(() => {
      setVisible(false);
      setReq(null);
      req.resolve(i);
    });
  };

  const card = dark ? 'rgba(44,44,46,0.98)' : 'rgba(255,255,255,0.98)';
  const sep = dark ? 'rgba(255,255,255,0.10)' : 'rgba(60,60,67,0.18)';
  const blue = c.accent;

  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={() => close(null)}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)', opacity: y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(null)} />
      </Animated.View>
      <Animated.View
        style={{
          position: 'absolute',
          left: 8,
          right: 8,
          bottom: Math.max(insets.bottom, 8) + 4,
          gap: 8,
          transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, 600] }) }],
        }}
      >
        <View style={{ backgroundColor: card, borderRadius: 14, overflow: 'hidden' }}>
          {req.title || req.message ? (
            <View style={{ paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center', gap: 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: sep }}>
              {req.title ? <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600', textAlign: 'center' }}>{req.title}</Text> : null}
              {req.message ? <Text style={{ color: c.muted, fontSize: 13, textAlign: 'center' }}>{req.message}</Text> : null}
            </View>
          ) : null}
          {req.options.map((o, i) => (
            <Pressable
              key={i}
              onPress={() => {
                void Haptics.selectionAsync();
                close(i);
              }}
              style={({ pressed }) => ({
                minHeight: 57,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 16,
                backgroundColor: pressed ? (dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)') : 'transparent',
                borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: sep,
              })}
            >
              <Text numberOfLines={1} style={{ color: o.destructive ? c.danger : blue, fontSize: 20, fontWeight: o.selected ? '600' : '400' }}>
                {o.label}
              </Text>
              {o.selected ? (
                <View style={{ position: 'absolute', right: 18 }}>
                  <IconCheck size={18} color={blue} strokeWidth={2.6} />
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={() => close(null)}
          style={({ pressed }) => ({ minHeight: 57, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? (dark ? '#3a3a3c' : '#ececec') : card })}
        >
          <Text style={{ color: blue, fontSize: 20, fontWeight: '600' }}>{req.cancel}</Text>
        </Pressable>
      </Animated.View>
    </Modal>
  );
}
