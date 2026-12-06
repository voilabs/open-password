import React, { useRef } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Muted, Pill, Screen } from '../ui/kit';
import { emitScan } from '../lib/scanBus';
import { useT } from '../lib/i18n';

export default function Scan() {
  const t = useT();
  const [perm, request] = useCameraPermissions();
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  // kind=link: cihaz bağlama kodu; yoksa 2FA (otpauth://)
  const accept = (d: string) => (kind === 'link' ? d.startsWith('opw-link:') : d.startsWith('otpauth://'));
  const done = useRef(false);
  if (!perm?.granted) {
    return (
      <Screen>
        <Muted>{t('scanQr')}</Muted>
        <Pill variant="primary" title={t('ok')} onPress={request} />
      </Screen>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <CameraView
        style={{ flex: 1 }}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (done.current || !accept(data)) return;
          done.current = true;
          emitScan(data);
          router.back();
        }}
      />
    </View>
  );
}
