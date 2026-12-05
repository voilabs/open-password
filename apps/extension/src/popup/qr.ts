/**
 * Popup tarafı QR okuma: önce görünen sekmenin tamamında hızlıca dener.
 * Bulamazsa çağıran taraf sayfada seçim moduna geçer (bkz. content/qr-picker.ts).
 */

import { t } from '../shared/i18n';
import { bitmapFromDataUrl, decodeQr } from '../shared/qr';

/** Etkin sekmede görünen QR kodu okur; bulunamazsa null. */
export async function scanVisibleTab(): Promise<string | null> {
  let dataUrl: string;
  try {
    dataUrl = await chrome.tabs.captureVisibleTab({ format: 'png' });
  } catch {
    throw new Error(t('errQrVisibleCaptureFailed'));
  }
  const bmp = await bitmapFromDataUrl(dataUrl);
  try {
    return decodeQr(bmp);
  } finally {
    bmp.close();
  }
}
