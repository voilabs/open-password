/* Shrinks a downloaded site icon (PNG, ICO, JPEG, WebP…) to a 48 px PNG so it fits in the vault.
   SVG is left out: the system image decoders cannot read it, and the next candidate is tried. */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { bytesToBase64 } from '@core/crypto';
import { isEntryIcon } from '@core/site-icon';

export async function shrinkSiteIcon(bytes: Uint8Array, type: string): Promise<string | null> {
  if (type.includes('svg')) return null;
  const source = `data:${type};base64,${bytesToBase64(bytes as Uint8Array<ArrayBuffer>)}`;
  for (const size of [48, 32]) {
    const ref = await ImageManipulator.manipulate(source).resize({ width: size, height: size }).renderAsync();
    const out = await ref.saveAsync({ format: SaveFormat.PNG, base64: true });
    const url = out.base64 ? `data:image/png;base64,${out.base64}` : null;
    if (url && isEntryIcon(url)) return url;
  }
  return null;
}
