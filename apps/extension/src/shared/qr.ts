/**
 * QR çözme (popup ve background service worker'da çalışır — DOM gerektirmez,
 * yalnızca createImageBitmap + OffscreenCanvas). Tamamen yerel; görüntü hiçbir yere gitmez.
 */

import jsQR from 'jsqr';
import { t } from './i18n';

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * data: URL → ImageBitmap. `fetch(dataUrl)` KULLANILMAZ: eklentinin CSP'si
 * (connect-src yalnızca api.github.com) data: adreslerini de engeller.
 */
export async function bitmapFromDataUrl(dataUrl: string): Promise<ImageBitmap> {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!m) throw new Error(t('errQrInvalidImageData'));
  const raw = m[2] ? atob(m[3]!) : decodeURIComponent(m[3]!);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return createImageBitmap(new Blob([bytes], { type: m[1] ?? 'image/png' }));
}

function tryDecode(src: ImageBitmap, crop: Rect, scale: number): string | null {
  const w = Math.max(1, Math.round(crop.w * scale));
  const h = Math.max(1, Math.round(crop.h * scale));
  if (w * h > 16_000_000) return null; // aşırı büyük
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  // Kenara beyaz boşluk (quiet zone) eklemek için önce beyazla doldur
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = scale < 1;
  ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const r = jsQR(data.data, w, h, { inversionAttempts: 'attemptBoth' });
  return r?.data ?? null;
}

/**
 * Görüntüdeki QR kodu bulur. `crop` verilirse yalnızca o bölgeye bakar (kullanıcı seçimi).
 * Verilmezse tüm görüntü + örtüşen parçalar denenir (küçük QR'lar tam ekranda kaybolabildiği için).
 */
export function decodeQr(src: ImageBitmap, crop?: Rect): string | null {
  const full: Rect = { x: 0, y: 0, w: src.width, h: src.height };
  const area = crop ? clamp(crop, full) : full;
  if (area.w < 8 || area.h < 8) return null;

  // Seçilen bölge küçükse büyüterek, büyükse küçülterek dene
  const longest = Math.max(area.w, area.h);
  const scales = longest < 400 ? [2, 1, 3] : longest > 1800 ? [0.5, 1] : [1, 0.75, 1.5];
  for (const s of scales) {
    const r = tryDecode(src, area, s);
    if (r) return r;
  }
  if (crop) return null;

  // Tam ekran: 3x3 örtüşen parçalar (her biri alanın ~%50'si)
  const tw = area.w / 2;
  const th = area.h / 2;
  for (let iy = 0; iy < 3; iy++) {
    for (let ix = 0; ix < 3; ix++) {
      const tile: Rect = { x: (ix * tw) / 2, y: (iy * th) / 2, w: tw, h: th };
      const r = tryDecode(src, tile, tw < 600 ? 1.5 : 1);
      if (r) return r;
    }
  }
  return null;
}

function clamp(r: Rect, b: Rect): Rect {
  const x = Math.max(b.x, Math.round(r.x));
  const y = Math.max(b.y, Math.round(r.y));
  const w = Math.min(b.x + b.w, Math.round(r.x + r.w)) - x;
  const h = Math.min(b.y + b.h, Math.round(r.y + r.h)) - y;
  return { x, y, w: Math.max(0, w), h: Math.max(0, h) };
}
