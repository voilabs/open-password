/**
 * Kasa güvenlik denetimi: zayıf şifreler, tekrar kullanılan şifreler ve 2FA eksikliği.
 * Platformdan bağımsızdır, tamamen istemcide çalışır.
 */

import { passwordStrength } from './generator';
import type { VaultEntry } from './types';

export interface ReusedGroup {
  /** Aynı şifreyi paylaşan kayıtlar. */
  readonly entries: readonly VaultEntry[];
}

export interface WeakEntry {
  readonly entry: VaultEntry;
  readonly score: 0 | 1 | 2 | 3 | 4;
  readonly label: string;
}

export interface VaultHealthReport {
  readonly totalWithPassword: number;
  readonly score: number; // 0-100
  readonly weak: readonly WeakEntry[];
  readonly reused: readonly ReusedGroup[];
  readonly missingTotp: readonly VaultEntry[];
}

export function analyzeVaultHealth(entries: readonly VaultEntry[]): VaultHealthReport {
  const withPassword = entries.filter((e) => e.password.length > 0);
  const weak: WeakEntry[] = [];
  const byPassword = new Map<string, VaultEntry[]>();
  const missingTotp: VaultEntry[] = [];

  for (const entry of withPassword) {
    const st = passwordStrength(entry.password);
    if (st.score <= 1) {
      weak.push({ entry, score: st.score, label: st.label });
    }
    const list = byPassword.get(entry.password);
    if (list) list.push(entry);
    else byPassword.set(entry.password, [entry]);

    if (!entry.totp && (!entry.passkeys || entry.passkeys.length === 0)) {
      missingTotp.push(entry);
    }
  }

  const reused: ReusedGroup[] = [];
  let reusedCount = 0;
  for (const group of byPassword.values()) {
    if (group.length > 1) {
      reused.push({ entries: group });
      reusedCount += group.length;
    }
  }

  let score = 100;
  if (withPassword.length > 0) {
    const weakPenalty = (weak.length / withPassword.length) * 45;
    const reusedPenalty = (reusedCount / withPassword.length) * 40;
    const totpPenalty = (missingTotp.length / withPassword.length) * 15;
    score = Math.max(0, Math.round(100 - weakPenalty - reusedPenalty - totpPenalty));
  }

  return {
    totalWithPassword: withPassword.length,
    score,
    weak,
    reused,
    missingTotp,
  };
}
