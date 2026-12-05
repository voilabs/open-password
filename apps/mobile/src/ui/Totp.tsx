import React, { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { TotpConfig } from '@core/types';
import { subscribeTotp, type TotpCode } from '@core/totp';
import { useTheme } from '../lib/theme';
import { useT } from '../lib/i18n';
import { Button, Group } from './kit';
import { IconCopy } from './icons';

/** Kalan süre halkası. */
function Ring({ progress, remaining, low }: { progress: number; remaining: number; low: boolean }) {
  const { c } = useTheme();
  const size = 40, sw = 3.5, r = (size - sw) / 2, len = 2 * Math.PI * r;
  const col = low ? c.danger : c.accent;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.fieldBg} strokeWidth={sw} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth={sw} fill="none" strokeLinecap="round"
          strokeDasharray={`${len} ${len}`} strokeDashoffset={len * progress} />
      </Svg>
      <Text style={{ color: low ? c.danger : c.fg, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{remaining}</Text>
    </View>
  );
}

/**
 * 2FA görünümü (eklentideki OtpCard): hesap satırı → büyük monospace kod + geri sayım halkası
 * → tam genişlikte birincil "Kopyala" düğmesi.
 */
export function TotpView({ cfg, account, onCopy }: { cfg: TotpConfig; account?: string; onCopy: (code: string) => void }) {
  const { c } = useTheme();
  const t = useT();
  const [code, setCode] = useState<TotpCode | null>(null);
  useEffect(() => subscribeTotp(cfg, setCode), [cfg]);
  if (!code) return null;
  const pretty = code.code.length === 6 ? `${code.code.slice(0, 3)} ${code.code.slice(3)}` : code.code;
  const low = code.remaining <= 5;
  const who = account || '';
  return (
    <View style={{ gap: 10 }}>
      <Group>
        {cfg.issuer || who ? (
          <View style={{ paddingVertical: 8 }}>
            <Text numberOfLines={1} style={{ color: c.fg, fontSize: 15, fontWeight: '600' }}>{cfg.issuer || who}</Text>
            {cfg.issuer && who ? <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13 }}>{who}</Text> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10 }}>
          <Text
            selectable
            style={{
              flex: 1, color: c.fg, fontSize: 34, fontWeight: '600', letterSpacing: 3, fontVariant: ['tabular-nums'],
              fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
            }}
          >
            {pretty}
          </Text>
          <Ring progress={code.progress} remaining={code.remaining} low={low} />
        </View>
      </Group>
      <Button variant="primary" icon={(col) => <IconCopy size={17} color={col} />} title={t('copy')} onPress={() => onCopy(code.code)} />
    </View>
  );
}
