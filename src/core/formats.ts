/**
 * İçe aktarma için küçük, bağımlılıksız okuyucular: base64, PKCS#8 (P-256),
 * XML, MessagePack ve ZIP. Hepsi platformdan bağımsızdır (DOM yok).
 */

export type Bytes = Uint8Array<ArrayBuffer>;

// ---------------------------------------------------------------------------
// base64 / base64url
// ---------------------------------------------------------------------------

/** Standart ya da URL alfabeli, dolgulu ya da dolgusuz base64'ü çözer; geçersizse undefined. */
export function decodeB64(s: string): Bytes | undefined {
  const clean = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(clean) || clean.length % 4 === 1) return undefined;
  try {
    const bin = atob(clean + '==='.slice((clean.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return undefined;
  }
}

export function toB64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function toB64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

// ---------------------------------------------------------------------------
// PKCS#8 (yalnızca ECDSA P-256; Open Password'ün imzalayabildiği tek tür)
// ---------------------------------------------------------------------------

const OID_EC = [0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01];
const OID_P256 = [0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07];

function has(hay: Uint8Array, needle: readonly number[], from = 0, to = hay.length): boolean {
  outer: for (let i = from; i + needle.length <= to; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/** Bayt dizisi bir P-256 PKCS#8 anahtarı mı (SEQUENCE + ecPublicKey + prime256v1 OID'leri)? */
export function isP256Pkcs8(der: Uint8Array): boolean {
  return der.length > 40 && der[0] === 0x30 && has(der, OID_EC, 0, 40) && has(der, OID_P256, 0, 40);
}

/** Ham P-256 gizli sayısından (d) PKCS#8 DER kurar; x ve y verilirse ortak anahtar da eklenir. */
export function p256Pkcs8(d: Uint8Array, x?: Uint8Array, y?: Uint8Array): Bytes {
  const algo = [0x30, 0x13, ...OID_EC, ...OID_P256];
  const pub = x?.length === 32 && y?.length === 32 ? [0xa1, 0x44, 0x03, 0x42, 0x00, 0x04, ...x, ...y] : [];
  const ecPriv = [0x02, 0x01, 0x01, 0x04, 0x20, ...d, ...pub];
  const ecSeq = [0x30, ecPriv.length, ...ecPriv];
  const body = [0x02, 0x01, 0x00, ...algo, 0x04, ecSeq.length, ...ecSeq];
  return new Uint8Array(body.length < 0x80 ? [0x30, body.length, ...body] : [0x30, 0x81, body.length, ...body]);
}

/** "-----BEGIN PRIVATE KEY-----" PEM'i DER'e çevirir. */
export function pemToDer(pem: string): Bytes | undefined {
  const m = /-----BEGIN PRIVATE KEY-----([\s\S]*?)-----END PRIVATE KEY-----/.exec(pem);
  return m ? decodeB64(m[1]!) : undefined;
}

/** PKCS#8 DER → PEM (SSH anahtarlarını okunur metin olarak saklamak için). */
export function derToPem(der: Uint8Array): string {
  const lines = toB64(der).match(/.{1,64}/g) ?? [];
  return ['-----BEGIN PRIVATE KEY-----', ...lines, '-----END PRIVATE KEY-----'].join('\n');
}

// ---------------------------------------------------------------------------
// XML (KeePass dışa aktarımı için yeterli: öğe, nitelik, metin, CDATA)
// ---------------------------------------------------------------------------

export interface XmlNode {
  readonly name: string;
  readonly attrs: Record<string, string>;
  readonly children: XmlNode[];
  text: string;
}

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, e: string) => {
    if (e === 'lt') return '<';
    if (e === 'gt') return '>';
    if (e === 'amp') return '&';
    if (e === 'quot') return '"';
    if (e === 'apos') return "'";
    const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : '';
  });
}

export function parseXml(text: string): XmlNode {
  const root: XmlNode = { name: '#root', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) top.text += m[1];
    else if (m[6] !== undefined) top.text += decodeEntities(m[6]);
    else if (m[3]) {
      if (m[2] === '/') {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const attrs: Record<string, string> = {};
      const ar = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let a: RegExpExecArray | null;
      while ((a = ar.exec(m[4] ?? ''))) attrs[a[1]!] = decodeEntities(a[2] ?? a[3] ?? '');
      const node: XmlNode = { name: m[3], attrs, children: [], text: '' };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    }
  }
  return root;
}

export const child = (n: XmlNode | undefined, name: string): XmlNode | undefined => n?.children.find((c) => c.name === name);
export const childrenNamed = (n: XmlNode | undefined, name: string): XmlNode[] => n?.children.filter((c) => c.name === name) ?? [];

// ---------------------------------------------------------------------------
// MessagePack çözücü (Proton Pass passkey içeriği için)
// ---------------------------------------------------------------------------

export type MsgValue = null | boolean | number | string | Bytes | MsgValue[] | { [k: string]: MsgValue };

export function decodeMsgpack(buf: Uint8Array): MsgValue {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const dec = new TextDecoder();
  let p = 0;
  const need = (n: number) => {
    if (p + n > buf.length) throw new RangeError('MessagePack: veri eksik.');
  };
  const bytes = (n: number): Bytes => {
    need(n);
    const out = buf.slice(p, p + n) as Bytes;
    p += n;
    return out;
  };
  const u8 = () => (need(1), view.getUint8(p++));
  const u16 = () => (need(2), (p += 2), view.getUint16(p - 2));
  const u32 = () => (need(4), (p += 4), view.getUint32(p - 4));
  const u64 = () => (need(8), (p += 8), Number(view.getBigUint64(p - 8)));
  const i64 = () => (need(8), (p += 8), Number(view.getBigInt64(p - 8)));
  const arr = (n: number): MsgValue[] => Array.from({ length: n }, () => read());
  const map = (n: number) => {
    const o: { [k: string]: MsgValue } = {};
    for (let i = 0; i < n; i++) {
      const k = read();
      o[typeof k === 'string' ? k : String(k)] = read();
    }
    return o;
  };
  const read = (): MsgValue => {
    const t = u8();
    if (t <= 0x7f) return t;
    if (t >= 0xe0) return t - 0x100;
    if ((t & 0xf0) === 0x80) return map(t & 0x0f);
    if ((t & 0xf0) === 0x90) return arr(t & 0x0f);
    if ((t & 0xe0) === 0xa0) return dec.decode(bytes(t & 0x1f));
    switch (t) {
      case 0xc0: return null;
      case 0xc2: return false;
      case 0xc3: return true;
      case 0xc4: return bytes(u8());
      case 0xc5: return bytes(u16());
      case 0xc6: return bytes(u32());
      case 0xc7: { const n = u8(); p += 1; return bytes(n); }
      case 0xc8: { const n = u16(); p += 1; return bytes(n); }
      case 0xc9: { const n = u32(); p += 1; return bytes(n); }
      case 0xca: need(4); p += 4; return view.getFloat32(p - 4);
      case 0xcb: need(8); p += 8; return view.getFloat64(p - 8);
      case 0xcc: return u8();
      case 0xcd: return u16();
      case 0xce: return u32();
      case 0xcf: return u64();
      case 0xd0: need(1); return view.getInt8(p++);
      case 0xd1: need(2); p += 2; return view.getInt16(p - 2);
      case 0xd2: need(4); p += 4; return view.getInt32(p - 4);
      case 0xd3: return i64();
      case 0xd4: p += 2; return null;
      case 0xd5: p += 3; return null;
      case 0xd6: p += 5; return null;
      case 0xd7: p += 9; return null;
      case 0xd8: p += 17; return null;
      case 0xd9: return dec.decode(bytes(u8()));
      case 0xda: return dec.decode(bytes(u16()));
      case 0xdb: return dec.decode(bytes(u32()));
      case 0xdc: return arr(u16());
      case 0xdd: return arr(u32());
      case 0xde: return map(u16());
      case 0xdf: return map(u32());
      default: throw new TypeError(`MessagePack: bilinmeyen tür 0x${t.toString(16)}.`);
    }
  };
  return read();
}

/** MessagePack'te bayt dizisi "bin" ya da 0–255 sayı dizisi olarak gelebilir. */
export function asBytes(v: MsgValue | undefined): Bytes | undefined {
  if (v instanceof Uint8Array) return v;
  if (Array.isArray(v) && v.every((x) => typeof x === 'number' && x >= 0 && x <= 255 && Number.isInteger(x))) {
    return new Uint8Array(v as number[]);
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// ZIP okuyucu (saklanmış ve DEFLATE; şifreli ve ZIP64 desteklenmez)
// ---------------------------------------------------------------------------

export function isZip(data: Uint8Array): boolean {
  return data.length > 4 && data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04;
}

export interface ZipEntry {
  readonly name: string;
  read(): Promise<Bytes>;
}

// Saf JS DEFLATE çözücü (RFC 1951). Hermes gibi DecompressionStream'i olmayan ortamlar için.
const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CLORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

interface Huff { counts: Uint16Array; symbols: Uint16Array }
function huff(lengths: ArrayLike<number>): Huff {
  const counts = new Uint16Array(16);
  for (let i = 0; i < lengths.length; i++) counts[lengths[i]!]!++;
  counts[0] = 0;
  const offs = new Uint16Array(16);
  for (let l = 1; l < 15; l++) offs[l + 1] = offs[l]! + counts[l]!;
  const symbols = new Uint16Array(lengths.length);
  for (let i = 0; i < lengths.length; i++) if (lengths[i]) symbols[offs[lengths[i]!]!++] = i;
  return { counts, symbols };
}

export function inflateRawJs(src: Uint8Array): Bytes {
  let pos = 0;
  let bitBuf = 0;
  let bitCnt = 0;
  let out = new Uint8Array(Math.max(1024, src.length * 4));
  let n = 0;
  const put = (b: number) => {
    if (n === out.length) {
      const next = new Uint8Array(out.length * 2);
      next.set(out);
      out = next;
    }
    out[n++] = b;
  };
  const bit = () => {
    if (!bitCnt) {
      if (pos >= src.length) throw new Error('DEFLATE: veri eksik.');
      bitBuf = src[pos++]!;
      bitCnt = 8;
    }
    const b = bitBuf & 1;
    bitBuf >>= 1;
    bitCnt--;
    return b;
  };
  const bits = (k: number) => {
    let v = 0;
    for (let i = 0; i < k; i++) v |= bit() << i;
    return v;
  };
  const sym = (h: Huff) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bit();
      const count = h.counts[len]!;
      if (code - first < count) return h.symbols[index + code - first]!;
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new Error('DEFLATE: geçersiz kod.');
  };
  const fixedLit = huff(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
  const fixedDist = huff(new Array(30).fill(5));
  let last = 0;
  while (!last) {
    last = bit();
    const type = bits(2);
    if (type === 0) {
      bitCnt = 0;
      const len = src[pos]! | (src[pos + 1]! << 8);
      pos += 4;
      for (let i = 0; i < len; i++) put(src[pos++]!);
      continue;
    }
    let lit = fixedLit;
    let dist = fixedDist;
    if (type === 2) {
      const hlit = bits(5) + 257;
      const hdist = bits(5) + 1;
      const hclen = bits(4) + 4;
      const cl = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) cl[CLORDER[i]!] = bits(3);
      const clh = huff(cl);
      const lens = new Uint8Array(hlit + hdist);
      for (let i = 0; i < hlit + hdist; ) {
        const s = sym(clh);
        if (s < 16) lens[i++] = s;
        else {
          const [val, rep] = s === 16 ? [lens[i - 1] ?? 0, 3 + bits(2)] : s === 17 ? [0, 3 + bits(3)] : [0, 11 + bits(7)];
          for (let r = 0; r < rep; r++) lens[i++] = val;
        }
      }
      lit = huff(lens.subarray(0, hlit));
      dist = huff(lens.subarray(hlit));
    } else if (type !== 1) throw new Error('DEFLATE: geçersiz blok.');
    for (;;) {
      const s = sym(lit);
      if (s < 256) put(s);
      else if (s === 256) break;
      else {
        const li = s - 257;
        const len = LBASE[li]! + bits(LEXT[li]!);
        const di = sym(dist);
        const d = DBASE[di]! + bits(DEXT[di]!);
        if (d > n) throw new Error('DEFLATE: geçersiz uzaklık.');
        for (let i = 0; i < len; i++) put(out[n - d]!);
      }
    }
  }
  return out.slice(0, n) as Bytes;
}

async function inflateRaw(data: Uint8Array): Promise<Bytes> {
  const DS = (globalThis as { DecompressionStream?: new (f: string) => TransformStream<Uint8Array, Uint8Array> }).DecompressionStream;
  if (!DS) return inflateRawJs(data);
  const stream = new Blob([data as Bytes]).stream().pipeThrough(new DS('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function readZip(data: Uint8Array): ZipEntry[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP dosyası okunamadı.');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP dizini bozuk.');
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = dec.decode(data.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    out.push({
      name,
      read: async () => {
        if (flags & 1) throw new Error('Şifreli ZIP okunamaz; şifresiz dışa aktarın.');
        if (view.getUint32(local, true) !== 0x04034b50) throw new Error('ZIP kaydı bozuk.');
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        const raw = data.slice(start, start + size) as Bytes;
        if (method === 0) return raw;
        if (method === 8) return inflateRaw(raw);
        throw new Error(`ZIP sıkıştırma yöntemi desteklenmiyor (${method}).`);
      },
    });
  }
  return out;
}
