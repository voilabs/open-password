/**
 * Kriptografik olarak güvenli rastgele şifre üretici (modulo bias'sız).
 */

import { randomInt } from './crypto';

export interface PasswordOptions {
  readonly length: number;
  readonly lowercase: boolean;
  readonly uppercase: boolean;
  readonly digits: boolean;
  readonly symbols: boolean;
  /** 0/O, 1/l/I gibi karışabilen karakterleri çıkar. */
  readonly excludeAmbiguous: boolean;
}

export const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  length: 20,
  lowercase: true,
  uppercase: true,
  digits: true,
  symbols: true,
  excludeAmbiguous: true,
};

const SETS = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/~',
} as const;
const AMBIGUOUS = new Set('0O1lI|');

export function generatePassword(opts: PasswordOptions = DEFAULT_PASSWORD_OPTIONS): string {
  if (!Number.isInteger(opts.length) || opts.length < 8 || opts.length > 128) {
    throw new RangeError('Şifre uzunluğu 8-128 arasında olmalı.');
  }
  const groups = (Object.keys(SETS) as Array<keyof typeof SETS>)
    .filter((k) => opts[k])
    .map((k) => [...SETS[k]].filter((c) => !opts.excludeAmbiguous || !AMBIGUOUS.has(c)));
  if (groups.length === 0) throw new RangeError('En az bir karakter grubu seçilmeli.');

  const all = groups.flat();
  // Her seçili gruptan en az bir karakter garanti et
  const chars = groups.map((g) => g[randomInt(g.length)]!);
  while (chars.length < opts.length) chars.push(all[randomInt(all.length)]!);

  // Fisher–Yates karıştırma
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

export interface StrengthResult {
  /** 0 (çok zayıf) … 4 (çok güçlü) */
  readonly score: 0 | 1 | 2 | 3 | 4;
  readonly label: string;
  readonly bits: number;
}

const COMMON = new Set(['password', '123456', '12345678', 'qwerty', '111111', 'abc123', 'sifre', 'şifre', 'parola', 'admin', 'letmein', 'iloveyou']);
const LABELS = ['Çok zayıf', 'Zayıf', 'Orta', 'Güçlü', 'Çok güçlü'] as const;

/** Mevcut bir şifrenin yaklaşık gücü (karakter havuzu × uzunluk, basit cezalarla). */
export function passwordStrength(pw: string): StrengthResult {
  if (!pw) return { score: 0, label: LABELS[0], bits: 0 };
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/\d/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
  const unique = new Set(pw).size;
  let bits = pw.length * Math.log2(Math.max(pool, 2));
  if (unique / pw.length < 0.5) bits *= 0.6; // çok tekrar
  if (/(?:0123|1234|2345|3456|4567|5678|6789|abcd|qwer|asdf)/i.test(pw)) bits *= 0.75;
  if (COMMON.has(pw.toLowerCase().replace(/\d+$/, ''))) bits = Math.min(bits, 10);
  const b = Math.round(bits);
  const score = (b < 28 ? 0 : b < 36 ? 1 : b < 60 ? 2 : b < 80 ? 3 : 4) as StrengthResult['score'];
  return { score, label: LABELS[score], bits: b };
}

/** Yaklaşık entropi (bit) — UI güç göstergesi için. */
export function estimateEntropy(opts: PasswordOptions): number {
  let pool = 0;
  for (const k of Object.keys(SETS) as Array<keyof typeof SETS>) {
    if (opts[k]) pool += [...SETS[k]].filter((c) => !opts.excludeAmbiguous || !AMBIGUOUS.has(c)).length;
  }
  return pool === 0 ? 0 : Math.round(opts.length * Math.log2(pool));
}
