/**
 * iOS görünümlü anahtar. iOS'ta sistemin kendi Switch'i kullanılır; Android'de Material anahtarı
 * yerine aynı ölçülerde (51×31) yaylı, gölgeli başparmaklı özel bir anahtar çizilir.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, Switch } from 'react-native';
import { useTheme } from '../lib/theme';

const W = 51;
const H = 31;
const THUMB = 27;
const GAP = 2;

export function AppSwitch({ value, onValueChange, disabled }: { value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean }) {
  const { c } = useTheme();
  if (Platform.OS === 'ios') {
    return <Switch value={value} onValueChange={onValueChange} disabled={disabled} trackColor={{ true: c.ok, false: c.fieldBg }} thumbColor="#fff" ios_backgroundColor={c.fieldBg} />;
  }
  return <AndroidSwitch value={value} onValueChange={onValueChange} disabled={disabled} on={c.ok} off={c.fieldBg} />;
}

function AndroidSwitch({ value, onValueChange, disabled, on, off }: { value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; on: string; off: string }) {
  const t = useRef(new Animated.Value(value ? 1 : 0)).current; // konum (yerel sürücü)
  const fill = useRef(new Animated.Value(value ? 1 : 0)).current; // renk (JS sürücü)
  const press = useRef(new Animated.Value(0)).current; // basılıyken başparmak uzar

  useEffect(() => {
    Animated.spring(t, { toValue: value ? 1 : 0, useNativeDriver: true, damping: 15, stiffness: 260, mass: 0.7 }).start();
    Animated.timing(fill, { toValue: value ? 1 : 0, duration: 180, useNativeDriver: false }).start();
  }, [value, t, fill]);

  const stretch = (v: number) => Animated.spring(press, { toValue: v, useNativeDriver: true, damping: 14, stiffness: 300 }).start();
  const travel = W - THUMB - GAP * 2;

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      hitSlop={8}
      onPressIn={() => stretch(1)}
      onPressOut={() => stretch(0)}
      onPress={() => onValueChange(!value)}
      style={{ opacity: disabled ? 0.45 : 1 }}
    >
      <Animated.View
        style={{
          width: W,
          height: H,
          borderRadius: H / 2,
          justifyContent: 'center',
          backgroundColor: fill.interpolate({ inputRange: [0, 1], outputRange: [off, on] }),
        }}
      >
        <Animated.View
          style={{
            position: 'absolute',
            left: GAP,
            width: THUMB,
            height: THUMB,
            borderRadius: THUMB / 2,
            backgroundColor: '#fff',
            elevation: 3,
            shadowColor: '#000',
            shadowOpacity: 0.2,
            shadowRadius: 3,
            shadowOffset: { width: 0, height: 2 },
            transform: [
              { translateX: Animated.add(t.interpolate({ inputRange: [0, 1], outputRange: [0, travel] }), Animated.multiply(press, t.interpolate({ inputRange: [0, 1], outputRange: [3, -3] }))) },
              { scaleX: press.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] }) },
            ],
          }}
        />
      </Animated.View>
    </Pressable>
  );
}
