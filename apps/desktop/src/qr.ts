import jsQR from 'jsqr';
import { parseTotpInput, toOtpauthUri } from '../../../src/core/totp';

export function decodeTotpPixels(data: Uint8ClampedArray, width: number, height: number): string {
  const result = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
  if (!result) throw new Error('No QR found in this area. Select the complete QR including its white border.');
  return toOtpauthUri(parseTotpInput(result.data));
}
