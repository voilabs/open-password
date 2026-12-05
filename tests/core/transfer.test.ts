import { describe, expect, it } from 'vitest';
import { exportVaultCsv, exportVaultJson, parseImportText } from '../../src/core/transfer';
import type { UUID, VaultEntry } from '../../src/core/types';

const sample: VaultEntry = {
  id: '11111111-1111-4111-8111-111111111111' as UUID,
  title: 'GitHub, Inc.',
  username: 'ali',
  password: 'p"w,123',
  urls: ['https://github.com/login'],
  notes: 'satir 1\nsatir 2',
  tags: ['dev'],
  customFields: [],
  favorite: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('transfer (CSV / JSON import & export)', () => {
  it('CSV dışa aktarıp tekrar içe aktarır', () => {
    const csv = exportVaultCsv([sample]);
    const imported = parseImportText(csv);
    expect(imported).toHaveLength(1);
    expect(imported[0]).toMatchObject({
      title: 'GitHub, Inc.',
      username: 'ali',
      password: 'p"w,123',
      urls: ['https://github.com/login'],
      notes: 'satir 1\nsatir 2',
    });
  });

  it('JSON dışa aktarıp tekrar içe aktarır ve Bitwarden JSON biçimini okur', () => {
    const json = exportVaultJson([sample]);
    const imported = parseImportText(json);
    expect(imported).toHaveLength(1);
    expect(imported[0]?.favorite).toBe(true);

    const bw = JSON.stringify({
      items: [
        {
          name: 'GitLab',
          notes: 'not',
          login: { username: 'veli', password: 'secret', uris: [{ uri: 'https://gitlab.com' }] },
        },
      ],
    });
    expect(parseImportText(bw)[0]).toMatchObject({
      title: 'GitLab',
      username: 'veli',
      password: 'secret',
      urls: ['https://gitlab.com'],
      notes: 'not',
    });
  });

  it('Proton Pass CSV ve JSON biçimlerini TOTP ve kasa etiketiyle içe aktarır', () => {
    const protonCsv = [
      'name,url,email,username,password,note,totp,vault',
      'ProtonMail,https://mail.proton.me,ali@proton.me,,sifre123,notum,JBSWY3DPEHPK3PXP,Kişisel',
    ].join('\n');
    const fromCsv = parseImportText(protonCsv);
    expect(fromCsv).toHaveLength(1);
    expect(fromCsv[0]).toMatchObject({
      title: 'ProtonMail',
      username: 'ali@proton.me',
      password: 'sifre123',
      urls: ['https://mail.proton.me'],
      tags: ['Kişisel'],
    });
    expect(fromCsv[0]?.totp?.secret).toBe('JBSWY3DPEHPK3PXP');

    const protonJson = JSON.stringify({
      encrypted: false,
      vaults: {
        v1: {
          name: 'İş',
          items: [
            {
              state: 1,
              pinned: true,
              data: {
                type: 'login',
                metadata: { name: 'Linear', note: 'ekip' },
                content: {
                  itemEmail: 'ali@work.com',
                  itemUsername: 'aliw',
                  password: 'pw',
                  urls: ['https://linear.app'],
                  totpUri: 'otpauth://totp/Linear:aliw?secret=JBSWY3DPEHPK3PXP',
                },
              },
            },
            { state: 2, data: { type: 'login', metadata: { name: 'Silinmiş' }, content: { password: 'x' } } },
          ],
        },
      },
    });
    const fromJson = parseImportText(protonJson);
    expect(fromJson).toHaveLength(1);
    expect(fromJson[0]).toMatchObject({
      title: 'Linear',
      username: 'aliw',
      password: 'pw',
      urls: ['https://linear.app'],
      tags: ['İş'],
      favorite: true,
    });
    expect(fromJson[0]?.totp?.secret).toBe('JBSWY3DPEHPK3PXP');
  });
});
