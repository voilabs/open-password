// YALNIZCA GELİŞTİRME: QR çözme testi — tam sayfa, çok küçük QR ve seçilen alan (crop).
import QRCode from 'qrcode';
import { bitmapFromDataUrl, decodeQr } from '../src/shared/qr';

const uri = 'otpauth://totp/GitHub:ali%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub';

async function page(qrSize: number, w: number, h: number, at: [number, number]): Promise<ImageBitmap> {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f3f4f6';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#111';
  ctx.font = '28px sans-serif';
  for (let i = 0; i < 12; i++) ctx.fillText('İki adımlı doğrulama kurulumu — Lorem ipsum dolor sit amet', 40, 60 + i * 60);
  const img = new Image();
  img.src = await QRCode.toDataURL(uri, { width: qrSize, margin: 1 });
  await img.decode();
  ctx.drawImage(img, at[0], at[1]);
  return bitmapFromDataUrl(c.toDataURL('image/png'));
}

async function run(): Promise<void> {
  const res: Record<string, unknown> = {};
  let t = performance.now();
  const big = await page(180, 1600, 900, [710, 300]);
  res.fullPage = decodeQr(big) === uri;
  res.fullMs = Math.round(performance.now() - t);

  // 2.5x DPR ekran, küçük QR (ör. 120 CSS px → 300 px) — kullanıcı seçimiyle crop
  t = performance.now();
  const hidpi = await page(300, 4000, 2250, [3000, 1500]);
  res.crop = decodeQr(hidpi, { x: 2980, y: 1480, w: 340, h: 340 }) === uri;
  res.cropMs = Math.round(performance.now() - t);

  res.wrongCrop = decodeQr(hidpi, { x: 0, y: 0, w: 400, h: 400 });
  document.getElementById('out')!.textContent = JSON.stringify(res);
}
void run();
