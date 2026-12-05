import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, unlink, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export const digest = (text: string): string => createHash('sha256').update(text).digest('hex');
export async function readOptional(path: string): Promise<string | null> {
  try { return await readFile(path, 'utf8'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
}
export async function atomicPrivateWrite(path: string, text: string): Promise<void> {
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, text, { mode: 0o600, flag: 'wx' });
    await rename(temp, path);
  } finally { await unlink(temp).catch(() => {}); }
}
/** Exclusive per-file lock shared by the desktop, CLI and sync server. */
export async function withFileLock<T>(path: string, action: () => Promise<T>): Promise<T> {
  const { open } = await import('node:fs/promises');
  const lock = `${path}.lock`;
  let handle;
  try { handle = await open(lock, 'wx', 0o600); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(`Kasa meşgul. Tekrar deneyin. Kilit: ${lock}`);
    throw error;
  }
  try { return await action(); }
  finally { await handle.close(); await unlink(lock); }
}
export async function vaultDirectory(dataDir: string): Promise<string> {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const dir = join(dataDir, 'vault');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  return dir;
}
export { readdir };
