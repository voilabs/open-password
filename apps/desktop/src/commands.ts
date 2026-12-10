import { parseArgs } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { generatePassword, DEFAULT_PASSWORD_OPTIONS } from '../../../src/core/generator';
import { generateTotp, parseTotpInput } from '../../../src/core/totp';
import { analyzeVaultHealth } from '../../../src/core/health';
import { exportVaultCsv, exportVaultJson, parseImportFile } from '../../../src/core/transfer';
import { emptyEntryInput, type Vault } from '../../../src/core/vault';
import type { StorageConfig, VaultEntry, VaultEntryInput } from '../../../src/core/types';
import { Engine, type OpenVault } from './engine';
import { JsonFileStore } from './file-store';
import { startDesktopServer } from './server';
import { generatePairingKey, loadCliSettings, saveCliSettings } from './cli-settings';
import { runTui } from './tui';

export const VERSION = '0.3.1';

export async function secret(label: string): Promise<string> {
  if (!process.stdin.isTTY) throw new Error('A terminal (or --password-file) is needed to read the master password.');
  process.stderr.write(label);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve, reject) => {
    let text = '';
    const cleanup = (): void => { process.stdin.off('data', onData); process.stdin.setRawMode(false); process.stdin.pause(); process.stderr.write('\n'); };
    const onData = (chunk: Buffer): void => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\u0003' || char === '\u0004') { cleanup(); reject(new Error('Cancelled.')); return; }
        if (char === '\r' || char === '\n') { cleanup(); resolve(text); return; }
        if (char === '\u007f' || char === '\b') text = text.slice(0, -1);
        else if (char >= ' ') text += char;
      }
    };
    process.stdin.on('data', onData);
  });
}

const HELP = `Open Password ${VERSION}, command line (Node.js 22+; Linux, macOS, Windows)

usage: opw <command> [options]
       open-password                   full-screen interface (the same vaults)

vaults
  vaults                          list vaults on this device
  vault add <name> --storage <kind> [--connect]
                                  create a vault, or --connect to one already in that storage
      kinds: local | github --repo user/repo --token T [--branch main]
             gitlab --project group/repo --token T [--url https://gitlab.com] [--branch main]
             webdav --url https://.../OpenPassword/ --user U --pass P
             desktop [--url http://127.0.0.1:43110] [--token T]
  vault rename <name> <new-name>
  vault remove <name>             forget a vault on this device (remote files stay)
  vault share <name> [--url U] [--token T]
                                  share a local vault to the desktop sync server
  sync                            sync the vault with its storage

entries (use --vault <name> to pick a vault; the first one is the default)
  list [search]                   entries, passwords hidden
  get <entry>                     one entry; --reveal shows secrets
  copy <entry> [--field password|username|email|totp]
                                  copy to the clipboard
  totp <entry>                    current 2FA code
  add                             add interactively, or --input entry.json ('-' for stdin)
  edit <entry> [--input entry.json]
                                  update fields interactively or from JSON
  rm <entry> | restore <entry>    move to trash / bring back
  purge <entry> | empty-trash     permanently delete from trash
  trash                           entries in the trash
  health                          weak, reused and 2FA-less passwords
  export --format csv|json [--out file]
  import <file>                   Bitwarden, 1Password, LastPass, Proton Pass or browser CSV/JSON

other
  generate [--length 20]          a strong password
  serve [--port 43110] [--token T]
                                  local sync server for the browser extension
  settings                        show CLI folder, default port and pairing key status
  key generate | show | delete    manage the pairing key for the sync server
  --dir <dir>                     data folder (OPEN_PW_DIR, default ~/.open-password)
  --password-file <path>          read the master password from the first line (automation)
  --json                          JSON output
  --help, --version

<entry> is an id, an exact title or a unique part of a title.
The master password is never accepted as an argument.`;

const OPTIONS = {
  dir: { type: 'string' }, 'password-file': { type: 'string' }, input: { type: 'string' },
  json: { type: 'boolean' }, reveal: { type: 'boolean' }, length: { type: 'string' }, port: { type: 'string' },
  vault: { type: 'string' }, storage: { type: 'string' }, connect: { type: 'boolean' },
  repo: { type: 'string' }, token: { type: 'string' }, branch: { type: 'string' }, project: { type: 'string' },
  url: { type: 'string' }, user: { type: 'string' }, pass: { type: 'string' },
  field: { type: 'string' }, format: { type: 'string' }, out: { type: 'string' },
  help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
} as const;

type Values = ReturnType<typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>>['values'];

function storageFrom(v: Values): StorageConfig {
  const kind = v.storage ?? 'local';
  const need = (x: string | undefined, flag: string): string => { if (!x) throw new Error(`--${flag} is required for ${kind}.`); return x; };
  switch (kind) {
    case 'local': return { kind: 'local' };
    case 'github': return { kind: 'github', repo: need(v.repo, 'repo'), token: need(v.token, 'token'), branch: v.branch ?? 'main' };
    case 'gitlab': return { kind: 'gitlab', baseUrl: v.url ?? 'https://gitlab.com', project: need(v.project, 'project'), token: need(v.token, 'token'), branch: v.branch ?? 'main' };
    case 'webdav': return { kind: 'webdav', url: need(v.url, 'url'), username: need(v.user, 'user'), password: need(v.pass, 'pass') };
    case 'desktop': return { kind: 'desktop', url: v.url ?? 'http://127.0.0.1:43110', token: v.token ?? '' };
    default: throw new Error(`Unknown storage: ${kind}`);
  }
}

function pick(vault: Vault, query: string | undefined, trash = false): VaultEntry {
  if (!query) throw new Error('Name an entry: an id or a title.');
  const pool = trash ? vault.listTrash() : vault.list();
  const byId = pool.find((e) => e.id === query);
  if (byId) return byId;
  const q = query.toLowerCase();
  const exact = pool.filter((e) => e.title.toLowerCase() === q);
  if (exact.length === 1) return exact[0]!;
  const part = pool.filter((e) => e.title.toLowerCase().includes(q));
  if (part.length === 1) return part[0]!;
  if (!part.length) throw new Error(`No entry matches "${query}".`);
  throw new Error(`"${query}" matches ${part.length} entries; use the id:\n${part.map((e) => `  ${e.id}  ${e.title}`).join('\n')}`);
}

function toInput(raw: unknown, base: VaultEntryInput = emptyEntryInput()): VaultEntryInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('The input must be a JSON object.');
  const r = raw as Record<string, unknown>;
  const str = (k: string, d: string): string => (typeof r[k] === 'string' ? (r[k] as string) : d);
  const list = (k: string, d: readonly string[]): string[] => (Array.isArray(r[k]) ? (r[k] as unknown[]).map(String) : typeof r[k] === 'string' ? [r[k] as string] : [...d]);
  const totp = typeof r.totp === 'string' && r.totp ? parseTotpInput(r.totp) : base.totp;
  return {
    ...base,
    title: str('title', base.title), username: str('username', base.username), email: str('email', base.email ?? ''),
    password: str('password', base.password), notes: str('notes', base.notes),
    urls: list('urls', base.urls), tags: list('tags', base.tags), favorite: typeof r.favorite === 'boolean' ? r.favorite : base.favorite,
    ...(totp ? { totp } : {}),
  };
}

const show = (e: VaultEntry, reveal: boolean): Record<string, unknown> => ({
  id: e.id, title: e.title, username: e.username, email: e.email ?? '', urls: e.urls, tags: e.tags,
  password: reveal ? e.password : e.password ? '••••••••' : '',
  totp: e.totp ? (reveal ? e.totp.secret : 'set') : '',
  passkeys: e.passkeys?.length ?? 0, notes: reveal ? e.notes : e.notes ? '(hidden)' : '', favorite: e.favorite, updatedAt: e.updatedAt,
});

/** Panoya kopyalar ve 30 saniye sonra temizleyen ayrı bir süreç başlatır. */
async function copyToClipboard(text: string): Promise<void> {
  const os = platform();
  const tool: [string, string[]][] = os === 'win32' ? [['clip', []]] : os === 'darwin' ? [['pbcopy', []]] : [['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]];
  for (const [cmd, args] of tool) {
    const ok = await new Promise<boolean>((resolve) => {
      const p = spawn(cmd, args, { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
      p.on('error', () => resolve(false));
      p.on('close', (code) => resolve(code === 0));
      p.stdin.end(text);
    });
    if (ok) {
      return;
    }
  }
  throw new Error(os === 'linux' ? 'No clipboard tool found. Install wl-clipboard or xclip.' : 'Could not reach the clipboard.');
}

async function ask(questions: [string, string][]): Promise<Record<string, string>> {
  if (!process.stdin.isTTY) throw new Error('Use --input in non-interactive mode.');
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const out: Record<string, string> = {};
  try { for (const [k, q] of questions) out[k] = (await rl.question(q)).trim(); } finally { rl.close(); }
  return out;
}

async function readInput(path: string): Promise<unknown> {
  let text = '';
  if (path === '-') { for await (const chunk of process.stdin) text += chunk.toString(); } else text = await readFile(path, 'utf8');
  return JSON.parse(text);
}

// ui: with no command, open the full-screen interface (open-password); opw prints help instead
export async function main(args = process.argv.slice(2), { ui = true }: { ui?: boolean } = {}): Promise<void> {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: OPTIONS });
  if (values.version) { console.log(VERSION); return; }
  const [command, ...rest] = positionals;
  if (values.help) { console.log(HELP); return; }
  const dataDir = values.dir ?? process.env.OPEN_PW_DIR ?? join(homedir(), '.open-password');
  const out = (data: unknown, text: () => string): void => console.log(values.json ? JSON.stringify(data, null, 2) : text());
  const engine = new Engine(new JsonFileStore(join(dataDir, 'vaults.json')));
  if (!command) {
    if (ui && process.stdin.isTTY && process.stdout.isTTY) {
      await runTui({ dataDir, version: VERSION, engine, secret, copyToClipboard });
      return;
    }
    console.log(HELP);
    return;
  }

  if (command === 'generate') { console.log(generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: Number(values.length ?? 20) })); return; }
  if (command === 'settings') {
    const s = await loadCliSettings(dataDir);
    out({ dataDir, port: s.port, hasKey: !!s.token }, () => `Folder: ${dataDir}\nPort:   ${s.port}\nKey:    ${s.token ? `${s.token.slice(0, 8)}… (set)` : 'none'}`);
    return;
  }
  if (command === 'key') {
    const [sub] = rest;
    const s = await loadCliSettings(dataDir);
    if (sub === 'generate') {
      const token = generatePairingKey();
      await saveCliSettings(dataDir, { ...s, token });
      out({ token }, () => token);
      return;
    }
    if (sub === 'show') {
      out({ token: s.token }, () => s.token || '(none)');
      return;
    }
    if (sub === 'delete') {
      await saveCliSettings(dataDir, { ...s, token: '' });
      console.log('Pairing key deleted.');
      return;
    }
    throw new Error('Use: key generate | key show | key delete');
  }
  if (command === 'serve') {
    const s = await loadCliSettings(dataDir);
    const port = Number(values.port ?? process.env.OPEN_PW_PORT ?? s.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port.');
    let token = values.token ?? process.env.OPEN_PW_TOKEN ?? s.token;
    if (!token) {
      // the server never runs without a pairing key; make one the first time
      token = generatePairingKey();
      await saveCliSettings(dataDir, { ...s, token });
      console.log(`Created a pairing key. Enter it in the extension's Desktop app storage:\n${token}`);
    }
    const { server, url } = await startDesktopServer({ dataDir, port, token });
    console.log(`Sync server: ${url}\nVault folder: ${dataDir}`);
    for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => server.close());
    return;
  }
  const password = async (label = 'Master password: '): Promise<string> =>
    values['password-file'] ? (await readFile(values['password-file'], 'utf8')).split(/\r?\n/)[0]! : secret(label);

  if (command === 'vaults') {
    const list = await engine.list();
    out(list, () => (list.length ? list.map((v, i) => `${i === 0 ? '*' : ' '} ${v.name}\t${v.label}`).join('\n') : 'No vaults. Create one: opw vault add <name> --storage local'));
    return;
  }
  if (command === 'vault') {
    const [sub, name, next] = rest;
    if (sub === 'add') {
      if (!name) throw new Error('Name the vault.');
      const cfg = storageFrom(values);
      const pw = await password();
      if (!values.connect && !values['password-file'] && pw !== (await secret('Repeat master password: '))) throw new Error('Passwords do not match.');
      const { record, vault } = await engine.add(name, pw, cfg, values.connect ? 'connect' : 'create');
      vault.lock();
      out(record, () => `${values.connect ? 'Connected to' : 'Created'} "${record.name}" (${record.label}).`);
      return;
    }
    if (sub === 'rename') { const r = await engine.find(name); await engine.rename(r.id, next ?? ''); console.log('Renamed.'); return; }
    if (sub === 'remove') { const r = await engine.find(name); await engine.remove(r.id); console.log(`Removed "${r.name}" from this device. Files in its storage were not touched.`); return; }
    if (sub === 'share') {
      const r = await engine.find(name);
      const s = await engine.open(r, await password(`Master password for ${r.name}: `));
      try {
        const url = values.url ?? 'http://127.0.0.1:43110';
        const shared = await engine.shareLocal(s, { kind: 'desktop', url, token: values.token ?? '' });
        shared.vault.lock();
        console.log(`Shared "${r.name}" to ${url}.`);
      } finally { s.vault.lock(); }
      return;
    }
    throw new Error('Use: vault add | vault rename | vault remove | vault share');
  }

  const known = ['list', 'get', 'copy', 'totp', 'add', 'edit', 'rm', 'restore', 'purge', 'empty-trash', 'trash', 'health', 'export', 'import', 'sync'];
  if (!known.includes(command)) throw new Error(`Unknown command "${command}". See --help.`);

  const record = await engine.find(values.vault);
  let session: OpenVault | null = null;
  try {
    session = await engine.open(record, await password(`Master password for ${record.name}: `));
    const v = session.vault;
    const q = rest.join(' ');
    switch (command) {
      case 'list': {
        const rows = (q ? v.search(q) : v.list()).map((e) => ({ id: e.id, title: e.title, username: e.username || e.email || '' }));
        out(rows, () => rows.map((r) => `${r.id}  ${r.title}${r.username ? `  (${r.username})` : ''}`).join('\n') || 'No entries.');
        break;
      }
      case 'trash': {
        const rows = v.listTrash().map((e) => ({ id: e.id, title: e.title }));
        out(rows, () => rows.map((r) => `${r.id}  ${r.title}`).join('\n') || 'The trash is empty.');
        break;
      }
      case 'get': { const e = show(pick(v, q), !!values.reveal); out(e, () => Object.entries(e).map(([k, x]) => `${k.padEnd(10)} ${Array.isArray(x) ? x.join(', ') : String(x)}`).join('\n')); break; }
      case 'totp': {
        const e = pick(v, q);
        if (!e.totp) throw new Error(`"${e.title}" has no 2FA secret.`);
        const c = generateTotp(e.totp);
        out(c, () => `${c.code}  (${c.remaining}s left)`);
        break;
      }
      case 'copy': {
        const e = pick(v, q);
        const field = values.field ?? 'password';
        const text = field === 'totp' ? (e.totp ? generateTotp(e.totp).code : '') : field === 'username' ? e.username : field === 'email' ? e.email ?? '' : e.password;
        if (!text) throw new Error(`"${e.title}" has no ${field}.`);
        await copyToClipboard(text);
        console.log(`Copied the ${field} of "${e.title}".`);
        break;
      }
      case 'add': {
        let input: VaultEntryInput;
        if (values.input) input = toInput(await readInput(values.input));
        else {
          const a = await ask([['title', 'Title: '], ['username', 'Username: '], ['email', 'Email: '], ['url', 'URL: ']]);
          const pw = await secret('Password (empty = generate): ');
          input = toInput({ ...a, urls: a.url ? [a.url] : [], password: pw || generatePassword(DEFAULT_PASSWORD_OPTIONS) });
        }
        const e = await v.add(input);
        await v.sync().catch(() => undefined);
        out({ id: e.id, title: e.title }, () => `Added "${e.title}" (${e.id}).`);
        break;
      }
      case 'edit': {
        const e = pick(v, q);
        let input: VaultEntryInput;
        if (values.input) input = toInput(await readInput(values.input), e);
        else {
          const a = await ask([
            ['title', `Title [${e.title}]: `],
            ['username', `Username [${e.username}]: `],
            ['email', `Email [${e.email ?? ''}]: `],
            ['url', `URL [${e.urls[0] ?? ''}]: `],
          ]);
          const pw = await secret('New password (empty = keep): ');
          input = toInput({
            title: a.title || e.title,
            username: a.username || e.username,
            email: a.email || (e.email ?? ''),
            urls: a.url ? [a.url] : [...e.urls],
            password: pw || e.password,
          }, e);
        }
        const next = await v.update(e.id, input);
        await v.sync().catch(() => undefined);
        out({ id: next.id, title: next.title }, () => `Updated "${next.title}".`);
        break;
      }
      case 'rm': { const e = pick(v, q); await v.trash(e.id); await v.sync().catch(() => undefined); console.log(`Moved "${e.title}" to the trash.`); break; }
      case 'restore': { const e = pick(v, q, true); await v.restore(e.id); await v.sync().catch(() => undefined); console.log(`Restored "${e.title}".`); break; }
      case 'purge': { const e = pick(v, q, true); await v.remove(e.id); await v.sync().catch(() => undefined); console.log(`Deleted "${e.title}" permanently.`); break; }
      case 'empty-trash': {
        const trashed = v.listTrash();
        for (const item of trashed) await v.remove(item.id);
        await v.sync().catch(() => undefined);
        console.log(`Deleted ${trashed.length} item(s) from the trash.`);
        break;
      }
      case 'health': {
        const h = analyzeVaultHealth(v.list());
        out(h, () => {
          const lines = [`Weak: ${h.weak.length}`, `Reused: ${h.reused.length} group(s)`, `Missing 2FA: ${h.missingTotp?.length ?? 0}`];
          for (const w of h.weak) lines.push(`  weak     ${w.entry.title}`);
          for (const g of h.reused) lines.push(`  reused   ${g.entries.map((x) => x.title).join(', ')}`);
          return lines.join('\n');
        });
        break;
      }
      case 'export': {
        const fmt = values.format ?? 'json';
        const text = fmt === 'csv' ? exportVaultCsv(v.list()) : exportVaultJson(v.list());
        if (values.out) { await writeFile(values.out, text, { mode: 0o600 }); console.error(`Exported ${v.list().length} entries to ${values.out}. This file is NOT encrypted; delete it when done.`); }
        else process.stdout.write(text);
        break;
      }
      case 'import': {
        if (!q) throw new Error('Name the file to import.');
        const items = await parseImportFile(new Uint8Array(await readFile(q)));
        for (const item of items) await v.add(item);
        await v.sync().catch(() => undefined);
        console.log(`Imported ${items.length} entries into "${record.name}".`);
        break;
      }
      case 'sync': {
        const r = await v.sync();
        out(r, () => `Pulled ${r.pulled.length}, pushed ${r.pushed.length}, conflicts ${r.conflicts.length}${r.errors.length ? `, errors ${r.errors.length}` : ''}.`);
        break;
      }
    }
  } finally {
    session?.vault.lock();
  }
}
