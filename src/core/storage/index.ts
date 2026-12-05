/** Depolama yapılandırmasından uygun arka ucu oluşturur. `local` → null (yalnızca bu cihaz). */

import type { GitHubConfig, StorageConfig } from '../types';
import { StorageError, type FetchLike, type RemoteBackend } from './backend';
import { DesktopBackend } from './desktop';
import { GitHubClient } from './github';
import { GitLabBackend } from './gitlab';
import { WebDavBackend } from './webdav';

export function createBackend(cfg: StorageConfig, fetchImpl?: FetchLike): RemoteBackend | null {
  switch (cfg.kind) {
    case 'local':
      return null;
    case 'github':
      return new GitHubClient(cfg, fetchImpl);
    case 'gitlab':
      return new GitLabBackend(cfg, fetchImpl);
    case 'webdav':
      return new WebDavBackend(cfg, fetchImpl);
    case 'desktop':
      return new DesktopBackend(cfg, fetchImpl);
    default:
      throw new StorageError('Bilinmeyen depolama türü.', 'INVALID_CONFIG');
  }
}

/** Eski sürümlerde yalnızca GitHub vardı ve config'te `kind` alanı yoktu. */
export function normalizeStorageConfig(raw: StorageConfig | GitHubConfig): StorageConfig {
  return 'kind' in raw ? raw : { kind: 'github', ...raw };
}

export function storageLabel(cfg: StorageConfig): string {
  if (cfg.kind === 'local') return 'Yalnızca bu cihaz';
  return createBackend(cfg)?.label ?? cfg.kind;
}

/** Bu depolamanın erişmesi gereken origin (izin istemek için); yerel/GitHub için null. */
export function storageOrigin(cfg: StorageConfig): string | null {
  if (cfg.kind === 'gitlab') return new URL(cfg.baseUrl).origin;
  if (cfg.kind === 'webdav') return new URL(cfg.url).origin;
  if (cfg.kind === 'desktop') return new URL(cfg.url).origin;
  return null;
}

export { StorageError } from './backend';
export type { RemoteBackend } from './backend';
