import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type CliTheme = 'violet' | 'rose' | 'cyan' | 'emerald';

export interface CliSettings {
  port: number;
  token: string;
  theme: CliTheme;
}

const DEFAULTS: CliSettings = { port: 43110, token: '', theme: 'violet' };

export function generatePairingKey(): string {
  return randomBytes(24).toString('base64url');
}

export async function loadCliSettings(dataDir: string): Promise<CliSettings> {
  try {
    const raw = await readFile(join(dataDir, 'cli-settings.json'), 'utf8');
    const parsed = JSON.parse(raw) as Partial<CliSettings>;
    const theme = parsed.theme === 'rose' || parsed.theme === 'cyan' || parsed.theme === 'emerald' ? parsed.theme : 'violet';
    return {
      port: typeof parsed.port === 'number' && Number.isInteger(parsed.port) && parsed.port > 0 && parsed.port <= 65535 ? parsed.port : DEFAULTS.port,
      token: typeof parsed.token === 'string' ? parsed.token : '',
      theme,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export async function saveCliSettings(dataDir: string, settings: CliSettings): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  await writeFile(join(dataDir, 'cli-settings.json'), JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
}
