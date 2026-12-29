import React, { useEffect, useRef } from 'react';
import { AppState, Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Muted, Pill, Screen } from '../ui/kit';
import { emitScan } from '../lib/scanBus';
import { useT } from '../lib/i18n';

export default function Scan() {
  const t = useT();
  const [perm, request, refresh] = useCameraPermissions();
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  // kind=link: cihaz bağlama kodu; yoksa 2FA (otpauth://)
  const accept = (d: string) => (kind === 'link' ? d.startsWith('opw-link:') : d.startsWith('otpauth://'));
  const done = useRef(false);
  const canAsk = perm?.canAskAgain ?? false;
  const needed = perm?.granted === false;
  // Ask right away; when the system no longer asks, only its settings can turn the camera on
  useEffect(() => {
    if (needed && canAsk) void request();
  }, [needed, canAsk, request]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);
  if (!perm) return <Screen>{null}</Screen>;
  if (!perm.granted) {
    return (
      <Screen>
        <Muted>{t('cameraNeeded')}</Muted>
        <Pill variant="primary" title={canAsk ? t('continue') : t('openSettings')} onPress={() => void (canAsk ? request() : Linking.openSettings())} />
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
