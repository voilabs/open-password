import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import QRCode from 'qrcode';
import { decodeTotpPixels } from '../../apps/desktop/src/qr';
import { parseTotpInput, toOtpauthUri } from '../../src/core/totp';

const { PNG } = createRequire(import.meta.url)('pngjs') as { PNG: { sync: { read: (buffer: Buffer) => { data: Buffer; width: number; height: number } } } };
describe('Screen 2FA QR decoding', () => {
  it('decodes the actual QR pixels and preserves non-default TOTP parameters', async () => {
    const config = parseTotpInput('otpauth://totp/Example:alice?secret=JBSWY3DPEHPK3PXP&issuer=Example&algorithm=SHA512&digits=8&period=45');
    const png = PNG.sync.read(await QRCode.toBuffer(toOtpauthUri(config), { width: 360, margin: 4 }));
    const uri = decodeTotpPixels(new Uint8ClampedArray(png.data), png.width, png.height);
    expect(parseTotpInput(uri)).toEqual(config);
  });
  it('rejects a normal URL QR instead of following it', async () => {
    const png = PNG.sync.read(await QRCode.toBuffer('https://example.com', { width: 240 }));
    expect(() => decodeTotpPixels(new Uint8ClampedArray(png.data), png.width, png.height)).toThrow();
  });
  it('reports a selection with no QR', () => {
    expect(() => decodeTotpPixels(new Uint8ClampedArray(100 * 100 * 4).fill(255), 100, 100)).toThrow('No QR');
  });
});
