/**
 * RFC 6238 TOTP — `otpauth` kütüphanesi üzerine ince, tip güvenli katman.
 * Platformdan bağımsızdır.
 */

import { Secret, TOTP, URI } from 'otpauth';
import type { TotpAlgorithm, TotpConfig } from './types';

export class TotpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TotpError';
  }
}

export interface TotpCode {
  /** Örn. "123456" */
  readonly code: string;
  /** Bu kodun geçerliliğinin bitmesine kalan saniye (1..period). */
  readonly remaining: number;
  readonly period: number;
  /** 0..1 arası ilerleme (UI halka/çubuk için). */
  readonly progress: number;
}

const ALGORITHMS: readonly TotpAlgorithm[] = ['SHA1', 'SHA256', 'SHA512'];
const BASE32_RE = /^[A-Z2-7]+=*$/;

/** Boşluk/tire temizler, büyük harfe çevirir ve Base32 doğrular. */
export function normalizeBase32(secret: string): string {
  const s = secret.replace(/[\s-]+/g, '').toUpperCase();
  if (s.length < 16 || !BASE32_RE.test(s)) {
    throw new TotpError('Geçersiz Base32 secret (en az 16 karakter, A-Z ve 2-7).');
  }
  return s.replace(/=+$/, '');
}

function toAlgorithm(a: string): TotpAlgorithm {
  const up = a.toUpperCase().replace('-', '') as TotpAlgorithm;
  if (!ALGORITHMS.includes(up)) throw new TotpError(`Desteklenmeyen algoritma: ${a}`);
  return up;
}

function toDigits(d: number): TotpConfig['digits'] {
  if (d === 6 || d === 7 || d === 8) return d;
  throw new TotpError(`Desteklenmeyen hane sayısı: ${d}`);
}

/**
 * Kullanıcı girdisini (otpauth://totp/... URI'si veya çıplak Base32 secret)
 * TotpConfig'e çevirir.
 */
export function parseTotpInput(input: string): TotpConfig {
  const raw = input.trim();
  if (raw.toLowerCase().startsWith('otpauth://')) {
    let otp: ReturnType<typeof URI.parse>;
    try {
      otp = URI.parse(raw);
    } catch (e) {
      throw new TotpError(`otpauth URI okunamadı: ${(e as Error).message}`);
    }
    if (!(otp instanceof TOTP)) throw new TotpError('Yalnızca TOTP desteklenir (HOTP değil).');
    if (otp.period <= 0 || otp.period > 300) throw new TotpError('Geçersiz periyot.');
    const cfg: TotpConfig = {
      secret: normalizeBase32(otp.secret.base32),
      algorithm: toAlgorithm(otp.algorithm),
      digits: toDigits(otp.digits),
      period: otp.period,
      ...(otp.issuer ? { issuer: otp.issuer } : {}),
      ...(otp.label ? { label: otp.label } : {}),
    };
    return cfg;
  }
  return { secret: normalizeBase32(raw), algorithm: 'SHA1', digits: 6, period: 30 };
}

function toTotp(cfg: TotpConfig): TOTP {
  return new TOTP({
    secret: Secret.fromBase32(cfg.secret),
    algorithm: cfg.algorithm,
    digits: cfg.digits,
    period: cfg.period,
    ...(cfg.issuer ? { issuer: cfg.issuer } : {}),
    ...(cfg.label ? { label: cfg.label } : {}),
  });
}

/** Belirtilen zamandaki (varsayılan: şimdi) kodu ve kalan süreyi hesaplar. */
export function generateTotp(cfg: TotpConfig, nowMs: number = Date.now()): TotpCode {
  const code = toTotp(cfg).generate({ timestamp: nowMs });
  const periodMs = cfg.period * 1000;
  const elapsed = nowMs % periodMs;
  const remaining = Math.ceil((periodMs - elapsed) / 1000);
  return { code, remaining, period: cfg.period, progress: elapsed / periodMs };
}

/** ±window adım toleransla kodu doğrular (test/kurulum doğrulaması için). */
export function verifyTotp(cfg: TotpConfig, token: string, window = 1, nowMs: number = Date.now()): boolean {
  return toTotp(cfg).validate({ token, timestamp: nowMs, window }) !== null;
}

/** Yapılandırmayı tekrar otpauth:// URI'sine çevirir (dışa aktarma / QR için). */
export function toOtpauthUri(cfg: TotpConfig): string {
  return toTotp(cfg).toString();
}

/**
 * Her saniye tetiklenen abonelik. Platformdan bağımsız: zamanlayıcı enjekte
 * edilebilir; varsayılan olarak globalThis.setInterval kullanılır.
 * Dönen fonksiyon aboneliği iptal eder.
 */
export function subscribeTotp(
  cfg: TotpConfig,
  onTick: (c: TotpCode) => void,
  timers: {
    setInterval: (fn: () => void, ms: number) => unknown;
    clearInterval: (h: unknown) => void;
  } = {
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: (h) => globalThis.clearInterval(h as number),
  },
): () => void {
  onTick(generateTotp(cfg));
  const h = timers.setInterval(() => onTick(generateTotp(cfg)), 1000);
  return () => timers.clearInterval(h);
}
