import { describe, expect, it } from 'vitest';
import { analyzeVaultHealth } from '../../src/core/health';
import type { UUID, VaultEntry } from '../../src/core/types';

function makeEntry(id: string, overrides: Partial<VaultEntry>): VaultEntry {
  return {
    id: id as UUID,
    title: 'Test',
    username: 'ali',
    password: 'Strong!Password#2026$XyZ',
    urls: [],
    notes: '',
    tags: [],
    customFields: [],
    favorite: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('analyzeVaultHealth', () => {
  it('zayıf, tekrar kullanılan ve TOTP eksik kayıtları tespit eder', () => {
    const entries: VaultEntry[] = [
      makeEntry('1', { title: 'Zayıf', password: '123' }),
      makeEntry('2', { title: 'Tekrar A', password: 'AyniGucluSifre!987654' }),
      makeEntry('3', { title: 'Tekrar B', password: 'AyniGucluSifre!987654' }),
      makeEntry('4', {
        title: 'Güvenli',
        password: 'CokGuclu!Benzersiz#Sifre2026',
        totp: { secret: 'JBSWY3DPEHPK3PXP', algorithm: 'SHA1', digits: 6, period: 30 },
      }),
    ];

    const report = analyzeVaultHealth(entries);
    expect(report.totalWithPassword).toBe(4);
    expect(report.weak.map((w) => w.entry.title)).toEqual(['Zayıf']);
    expect(report.reused).toHaveLength(1);
    expect(report.reused[0]?.entries.map((e) => e.title)).toEqual(['Tekrar A', 'Tekrar B']);
    expect(report.missingTotp.map((e) => e.title)).toEqual(['Zayıf', 'Tekrar A', 'Tekrar B']);
    expect(report.score).toBeLessThan(100);
    expect(report.score).toBeGreaterThanOrEqual(0);
  });

  it('boş kasada 100 puan döner', () => {
    expect(analyzeVaultHealth([]).score).toBe(100);
  });
});
