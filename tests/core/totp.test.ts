import { describe, expect, it } from 'vitest';
import { generateTotp, parseTotpInput, verifyTotp } from '../../src/core/totp';

const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"

describe('totp', () => {
  it('RFC 6238 test vector (SHA1, 8 hane, T=59)', () => {
    const cfg = { secret: RFC_SECRET, algorithm: 'SHA1', digits: 8, period: 30 } as const;
    expect(generateTotp(cfg, 59_000).code).toBe('94287082');
    expect(generateTotp(cfg, 1_111_111_109_000).code).toBe('07081804');
  });

  it('URI ve çıplak secret ayrıştırma + kalan süre', () => {
    const c = parseTotpInput('otpauth://totp/ACME:ali?secret=JBSWY3DPEHPK3PXPJBSWY3DP&issuer=ACME&digits=6&period=30');
    expect(c).toMatchObject({ algorithm: 'SHA1', digits: 6, period: 30, issuer: 'ACME' });
    const bare = parseTotpInput('jbsw y3dp ehpk 3pxp');
    expect(bare.secret).toBe('JBSWY3DPEHPK3PXP');
    const t = generateTotp(bare, 1_000_010_000);
    expect(t.code).toMatch(/^\d{6}$/);
    expect(t.remaining).toBe(10); // 1_000_010_000 % 30_000 = 20_000 ms geçti
    expect(verifyTotp(bare, t.code, 1, 1_000_010_000)).toBe(true);
    expect(() => parseTotpInput('not-base32!')).toThrow();
  });
});
