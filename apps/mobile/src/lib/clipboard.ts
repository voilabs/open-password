import * as Clipboard from 'expo-clipboard';
import { ToastAndroid, Platform } from 'react-native';

let timer: ReturnType<typeof setTimeout> | null = null;

/** Kopyalar ve belirtilen süre sonra panoyu (hâlâ aynı değerse) temizler. */
export async function copySecret(value: string, clearAfterSec: number, toast?: string): Promise<void> {
  await Clipboard.setStringAsync(value);
  if (toast && Platform.OS === 'android') ToastAndroid.show(toast, ToastAndroid.SHORT);
  if (timer) clearTimeout(timer);
  if (clearAfterSec > 0) {
    timer = setTimeout(async () => {
      if ((await Clipboard.getStringAsync()) === value) await Clipboard.setStringAsync('');
    }, clearAfterSec * 1000);
  }
}
