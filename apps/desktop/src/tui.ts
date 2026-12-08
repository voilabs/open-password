import type { Server } from 'node:http';
import { createInterface } from 'node:readline/promises';
import { generatePassword, DEFAULT_PASSWORD_OPTIONS } from '../../../src/core/generator';
import { generateTotp, parseTotpInput } from '../../../src/core/totp';
import { analyzeVaultHealth } from '../../../src/core/health';
import { emptyEntryInput } from '../../../src/core/vault';
import type { StorageConfig, VaultEntry, VaultEntryInput } from '../../../src/core/types';
import type { Engine, OpenVault } from './engine';
import { startDesktopServer } from './server';
import { generatePairingKey, loadCliSettings, saveCliSettings, type CliSettings, type CliTheme } from './cli-settings';

interface Palette {
  accent: string;
  soft: string;
  muted: string;
  dim: string;
  ink: string;
  boxBg: string;
  selBg: string;
  green: string;
  red: string;
  warn: string;
}

const THEMES: Record<CliTheme, Palette> = {
  violet: {
    accent: '\x1b[38;2;167;139;250m',
    soft: '\x1b[38;2;196;181;253m',
    muted: '\x1b[38;2;148;138;178m',
    dim: '\x1b[38;2;96;88;124m',
    ink: '\x1b[38;2;244;241;255m',
    boxBg: '\x1b[48;2;26;22;38m',
    selBg: '\x1b[48;2;44;35;70m',
    green: '\x1b[38;2;74;222;128m',
    red: '\x1b[38;2;248;113;113m',
    warn: '\x1b[38;2;251;191;36m',
  },
  rose: {
    accent: '\x1b[38;2;251;113;133m',
    soft: '\x1b[38;2;253;164;175m',
    muted: '\x1b[38;2;168;136;148m',
    dim: '\x1b[38;2;110;84;94m',
    ink: '\x1b[38;2;255;241;244m',
    boxBg: '\x1b[48;2;34;22;28m',
    selBg: '\x1b[48;2;64;34;48m',
    green: '\x1b[38;2;74;222;128m',
    red: '\x1b[38;2;248;113;113m',
    warn: '\x1b[38;2;251;191;36m',
  },
  cyan: {
    accent: '\x1b[38;2;56;189;248m',
    soft: '\x1b[38;2;125;211;252m',
    muted: '\x1b[38;2;134;158;178m',
    dim: '\x1b[38;2;82;104;124m',
    ink: '\x1b[38;2;240;249;255m',
    boxBg: '\x1b[48;2;20;28;38m',
    selBg: '\x1b[48;2;30;50;70m',
    green: '\x1b[38;2;74;222;128m',
    red: '\x1b[38;2;248;113;113m',
    warn: '\x1b[38;2;251;191;36m',
  },
  emerald: {
    accent: '\x1b[38;2;52;211;153m',
    soft: '\x1b[38;2;110;231;183m',
    muted: '\x1b[38;2;134;172;156m',
    dim: '\x1b[38;2;82;116;102m',
    ink: '\x1b[38;2;236;253;245m',
    boxBg: '\x1b[48;2;20;34;28m',
    selBg: '\x1b[48;2;28;58;46m',
    green: '\x1b[38;2;74;222;128m',
    red: '\x1b[38;2;248;113;113m',
    warn: '\x1b[38;2;251;191;36m',
  },
};

const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';
const CLEAR = '\x1b[2J\x1b[H';
const HIDE_CURSOR = '\x1b[?25l';
const SHOW_CURSOR = '\x1b[?25h';
const ALT_ON = '\x1b[?1049h\x1b[?7l';
const ALT_OFF = '\x1b[?7h\x1b[?1049l';
const NOTICE_MS = 3500;

/** Cuts a line to `width` visible columns, keeping colour codes, so nothing wraps and shifts the frame. */
function clampAnsi(line: string, width: number): string {
  let out = '';
  let seen = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\x1b') {
      const m = /^\x1b\[[0-9;?]*[A-Za-z]/.exec(line.slice(i));
      if (m) { out += m[0]; i += m[0].length - 1; continue; }
    }
    if (seen >= width) break;
    out += line[i];
    seen++;
  }
  return out + RESET;
}

/** Paints a whole frame in one write: home, each line cleared to its end, then the rest of the screen. */
function paint(lines: string[]): void {
  const { cols, rows } = termSize();
  const frame = lines.slice(0, rows).map((l) => clampAnsi(l, cols - 1) + '\x1b[K');
  process.stdout.write(HIDE_CURSOR + '\x1b[H' + frame.join('\r\n') + '\x1b[J');
}

function rawOn(): void {
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.resume();
}
function rawOff(): void {
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
}

/** Next key, or '' when `timeoutMs` passes or the terminal is resized (so the caller repaints). */
function readKey(timeoutMs?: number): Promise<string> {
  rawOn();
  return new Promise((resolve) => {
    let timer: NodeJS.Timeout | undefined;
    const done = (k: string) => {
      process.stdin.off('data', onData);
      process.stdout.off('resize', onResize);
      if (timer) clearTimeout(timer);
      resolve(k);
    };
    const onData = (b: Buffer) => done(b.toString('utf8'));
    const onResize = () => done('');
    process.stdin.on('data', onData);
    process.stdout.on('resize', onResize);
    if (timeoutMs !== undefined) timer = setTimeout(() => done(''), Math.max(50, timeoutMs));
  });
}

/** Runs something that reads lines itself (prompts) in normal cooked mode, then goes back to raw keys. */
async function cooked<T>(fn: () => Promise<T>): Promise<T> {
  rawOff();
  try { return await fn(); } finally { rawOn(); }
}

const LOGO_LEFT = [
  '▄▀▀▄ █▀▀▄ █▀▀█ █▀▀▄',
  '█  █ █  █ █▀▀▀ █  █',
  ' ▀▀  █▀▀  ▀▀▀▀ ▀  ▀',
];
const LOGO_RIGHT = [
  ' █▀▀▄ █▀▀█ █▀▀ █▀▀ █   █ ▄▀▀▄ █▀▀▄ █▀▀▄',
  ' █  █ █▀▀█ ▀▀█ ▀▀█ █ █ █ █  █ █▀▀▄ █  █',
  ' █▀▀  ▀  ▀ ▀▀▀ ▀▀▀  ▀ ▀   ▀▀  ▀  ▀ ▀▀▀ ',
];

export interface TuiDeps {
  readonly dataDir: string;
  readonly version: string;
  readonly engine: Engine;
  readonly secret: (label: string) => Promise<string>;
  readonly copyToClipboard: (text: string) => Promise<void>;
}

type TabId = 'vault' | 'passwords' | 'serve' | 'settings';
const TABS: readonly { id: TabId; num: string; label: string }[] = [
  { id: 'vault', num: '1', label: 'Vault' },
  { id: 'passwords', num: '2', label: 'Passwords' },
  { id: 'serve', num: '3', label: 'Serve' },
  { id: 'settings', num: '4', label: 'Settings' },
];

interface TuiState {
  tab: TabId;
  query: string;
  selected: number;
  session: OpenVault | null;
  server: Server | null;
  serverUrl: string | null;
  settings: CliSettings;
  notice: { text: string; tone: 'ok' | 'err' | 'info'; at?: number } | null;
  palette: boolean;
  paletteQuery: string;
  paletteIndex: number;
}

interface ActionRow {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly run: () => Promise<'exit' | 'continue'>;
}

const stripAnsi = (s: string): string => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
const padRight = (s: string, width: number): string => {
  const len = stripAnsi(s).length;
  return len >= width ? s : s + ' '.repeat(width - len);
};
const truncate = (s: string, max: number): string => (s.length <= max ? s : max <= 1 ? s.slice(0, max) : s.slice(0, max - 1) + '…');
const termSize = () => ({ cols: Math.max(60, process.stdout.columns || 96), rows: Math.max(20, process.stdout.rows || 28) });
const pal = (state: TuiState): Palette => THEMES[state.settings.theme];

function renderBoxLine(content: string, boxWidth: number, p: Palette, bg = p.boxBg): string {
  const inner = boxWidth - 3;
  const visibleLen = stripAnsi(content).length;
  const body = visibleLen > inner ? truncate(stripAnsi(content), inner) : content;
  const preserved = body.replaceAll(RESET, `${RESET}${bg}`);
  const pad = ' '.repeat(Math.max(0, inner - stripAnsi(preserved).length));
  return `${bg}${p.accent}▎${RESET}${bg} ${preserved}${pad} ${RESET}`;
}

function renderLogo(cols: number, p: Palette): string[] {
  const fullWidth = LOGO_LEFT[0]!.length + 1 + LOGO_RIGHT[0]!.length;
  if (cols >= fullWidth + 4) {
    const pad = ' '.repeat(Math.floor((cols - fullWidth) / 2));
    return LOGO_LEFT.map((l, i) => `${pad}${p.soft}${l} ${p.ink}${BOLD}${LOGO_RIGHT[i]}${RESET}`);
  }
  const title = 'OPEN PASSWORD';
  const pad = ' '.repeat(Math.max(0, Math.floor((cols - title.length) / 2)));
  return [`${pad}${p.accent}${BOLD}${title}${RESET}`];
}

async function promptLine(state: TuiState, heading: string, label: string, fallback = ''): Promise<string> {
  const p = pal(state);
  process.stdout.write(SHOW_CURSOR + CLEAR);
  const { cols } = termSize();
  const boxW = Math.min(72, cols - 4);
  const margin = ' '.repeat(Math.max(0, Math.floor((cols - boxW) / 2)));
  process.stdout.write(`\n${margin}${p.accent}${BOLD}◆ Open Password${RESET} ${p.muted}· ${heading}${RESET}\n`);
  process.stdout.write(`${margin}${p.dim}${'─'.repeat(boxW)}${RESET}\n\n`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const suffix = fallback ? ` ${p.dim}[${fallback}]${RESET}` : '';
    const ans = (await rl.question(`${margin}${p.ink}${label}${suffix}:${RESET} `)).trim();
    return ans || fallback;
  } finally {
    rl.close();
  }
}

async function editEntryInteractive(deps: TuiDeps, state: TuiState, base: VaultEntryInput, existing?: VaultEntry): Promise<VaultEntryInput> {
  const heading = existing ? `Edit: ${existing.title}` : 'Add Entry';
  const title = await promptLine(state, heading, 'Title', base.title);
  const username = await promptLine(state, heading, 'Username', base.username);
  const email = await promptLine(state, heading, 'Email', base.email ?? '');
  const url = await promptLine(state, heading, 'URL', base.urls[0] ?? '');
  const pw = await deps.secret(existing ? '  New password (empty = keep): ' : '  Password (empty = generate): ');
  const totpRaw = await promptLine(state, heading, '2FA secret or otpauth URI', base.totp?.secret ?? '');
  const notes = await promptLine(state, heading, 'Notes', base.notes);
  const totp = totpRaw ? parseTotpInput(totpRaw) : base.totp;
  return {
    ...base,
    title,
    username,
    email,
    urls: url ? [url] : [],
    password: pw || (existing ? base.password : generatePassword(DEFAULT_PASSWORD_OPTIONS)),
    notes,
    ...(totp ? { totp } : {}),
  };
}

async function unlockVault(deps: TuiDeps, state: TuiState, vaultId?: string): Promise<OpenVault | null> {
  const p = pal(state);
  const vaults = await deps.engine.list();
  if (!vaults.length) {
    state.notice = { text: 'No vault yet. Create one first.', tone: 'err' };
    return null;
  }
  const rec = vaultId ? vaults.find((v) => v.id === vaultId) ?? vaults[0]! : vaults[0]!;
  process.stdout.write(SHOW_CURSOR + CLEAR + `\n  ${p.accent}${BOLD}◆ Unlock ${rec.name}${RESET} ${p.muted}(${rec.label})${RESET}\n\n`);
  const pw = await deps.secret(`  Master password for ${rec.name}: `);
  const opened = await deps.engine.open(rec, pw);
  state.notice = { text: `Unlocked "${rec.name}".`, tone: 'ok' };
  return opened;
}

async function setupVaultWizard(deps: TuiDeps, state: TuiState): Promise<OpenVault | null> {
  const p = pal(state);
  const modeAns = await promptLine(state, 'Vault Setup', 'Mode (create / connect)', 'create');
  const mode = modeAns.toLowerCase().startsWith('conn') ? 'connect' : 'create';
  const kindAns = await promptLine(state, `Vault Setup (${mode})`, 'Storage (local / desktop / github / gitlab / webdav)', 'local');
  const kind = (['local', 'desktop', 'github', 'gitlab', 'webdav'].includes(kindAns) ? kindAns : 'local') as StorageConfig['kind'];
  const name = await promptLine(state, `Vault Setup (${kind})`, 'Vault name', 'Personal');

  let cfg: StorageConfig;
  if (kind === 'local') cfg = { kind: 'local' };
  else if (kind === 'desktop') cfg = { kind: 'desktop', url: await promptLine(state, 'Desktop Server', 'Server URL', `http://127.0.0.1:${state.settings.port}`), token: await promptLine(state, 'Desktop Server', 'Pairing key', state.settings.token) };
  else if (kind === 'github') cfg = { kind: 'github', repo: await promptLine(state, 'GitHub', 'Repository (user/repo)'), token: await deps.secret('  Access token: '), branch: await promptLine(state, 'GitHub', 'Branch', 'main') };
  else if (kind === 'gitlab') cfg = { kind: 'gitlab', baseUrl: await promptLine(state, 'GitLab', 'Server URL', 'https://gitlab.com'), project: await promptLine(state, 'GitLab', 'Project (group/repo)'), token: await deps.secret('  Access token: '), branch: await promptLine(state, 'GitLab', 'Branch', 'main') };
  else cfg = { kind: 'webdav', url: await promptLine(state, 'WebDAV', 'Folder URL'), username: await promptLine(state, 'WebDAV', 'Username'), password: await deps.secret('  Password: ') };

  process.stdout.write(`\n  ${p.accent}Master password${RESET}\n`);
  const pw = await deps.secret('  Master password: ');
  if (mode === 'create' && pw !== (await deps.secret('  Repeat master password: '))) {
    state.notice = { text: 'Passwords do not match.', tone: 'err' };
    return null;
  }
  const opened = await deps.engine.add(name, pw, cfg, mode);
  state.notice = { text: `Vault "${opened.record.name}" ready.`, tone: 'ok' };
  return opened;
}

async function viewEntryModal(deps: TuiDeps, state: TuiState, id: string): Promise<void> {
  const p = pal(state);
  let reveal = false;
  let idx = 0;
  for (;;) {
    const entry = state.session?.vault.get(id as never);
    if (!entry) return;
    const totp = entry.totp ? generateTotp(entry.totp) : null;
    const ops: { label: string; hint?: string; key: string }[] = [
      { label: 'Copy password', hint: entry.password ? '' : 'none', key: 'pw' },
      { label: 'Copy username', hint: entry.username || entry.email || 'none', key: 'user' },
      ...(totp ? [{ label: 'Copy 2FA code', hint: `${totp.code} (${totp.remaining}s)`, key: 'totp' }] : []),
      { label: reveal ? 'Hide secrets' : 'Reveal secrets', key: 'reveal' },
      { label: 'Edit entry', key: 'edit' },
      { label: 'Move to trash', key: 'trash' },
      { label: 'Back', key: 'back' },
    ];
    if (idx >= ops.length) idx = ops.length - 1;

    const { cols } = termSize();
    const boxW = Math.min(76, cols - 4);
    const margin = ' '.repeat(Math.max(0, Math.floor((cols - boxW) / 2)));
    const lines = [
      '',
      `${margin}${p.accent}${BOLD}◆ ${entry.title}${RESET}`,
      `${margin}${p.dim}${'─'.repeat(boxW)}${RESET}`,
      `${margin}${renderBoxLine(`${p.soft}Username${RESET}  ${p.ink}${entry.username || entry.email || '—'}`, boxW, p)}`,
      `${margin}${renderBoxLine(`${p.soft}Password${RESET}  ${p.ink}${entry.password ? (reveal ? entry.password : '••••••••••••') : '—'}`, boxW, p)}`,
      ...(entry.urls.length ? [`${margin}${renderBoxLine(`${p.soft}URL${RESET}       ${p.ink}${entry.urls.join(', ')}`, boxW, p)}`] : []),
      ...(totp ? [`${margin}${renderBoxLine(`${p.soft}2FA${RESET}       ${p.accent}${BOLD}${totp.code}${RESET} ${p.muted}(${totp.remaining}s)${RESET}`, boxW, p)}`] : []),
      ...(entry.notes ? [`${margin}${renderBoxLine(`${p.soft}Notes${RESET}     ${p.ink}${reveal ? entry.notes : '(hidden)'}`, boxW, p)}`] : []),
      '',
    ];
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i]!;
      const active = i === idx;
      const hint = o.hint ? `  ${p.muted}${o.hint}${RESET}` : '';
      lines.push(`${margin}${active ? `${p.selBg}${p.accent}▎${RESET}${p.selBg} ${p.ink}${BOLD}${padRight(o.label + (o.hint ? `  ${o.hint}` : ''), boxW - 3)}${RESET}` : `  ${p.ink}${o.label}${RESET}${hint}`}`);
    }
    lines.push('', `${margin}${p.soft}↑↓${p.muted} move   ${p.soft}enter${p.muted} run   ${p.soft}r${p.muted} reveal   ${p.soft}esc${p.muted} back${RESET}`);
    paint(lines);

    const key = await readKey(totp ? 1000 : undefined);
    if (key === '') continue;
    if (key === 'r') { reveal = !reveal; continue; }

    if (key === '\u0003') throw new Error('__EXIT__');
    if (key === '\x1b' || key === 'q') return;
    if (key === '\x1b[A' || key === 'k') { idx = (idx - 1 + ops.length) % ops.length; continue; }
    if (key === '\x1b[B' || key === 'j') { idx = (idx + 1) % ops.length; continue; }
    if (key === '\r' || key === '\n') {
      const chosen = ops[idx]!.key;
      if (chosen === 'back') return;
      if (chosen === 'reveal') { reveal = !reveal; continue; }
      if (chosen === 'pw' && entry.password) {
        await deps.copyToClipboard(entry.password);
        state.notice = { text: `Copied password for "${entry.title}".`, tone: 'ok' };
        return;
      }
      if (chosen === 'user' && (entry.username || entry.email)) {
        await deps.copyToClipboard(entry.username || entry.email || '');
        state.notice = { text: `Copied username for "${entry.title}".`, tone: 'ok' };
        return;
      }
      if (chosen === 'totp' && totp) {
        await deps.copyToClipboard(totp.code);
        state.notice = { text: `Copied 2FA code (${totp.code}).`, tone: 'ok' };
        return;
      }
      if (chosen === 'edit') {
        const next = await editEntryInteractive(deps, state, entry, entry);
        await state.session!.vault.update(entry.id, next);
        await state.session!.vault.sync().catch(() => undefined);
        state.notice = { text: `Updated "${next.title}".`, tone: 'ok' };
      }
      if (chosen === 'trash') {
        await state.session!.vault.trash(entry.id);
        await state.session!.vault.sync().catch(() => undefined);
        state.notice = { text: `Moved "${entry.title}" to trash.`, tone: 'info' };
        return;
      }
    }
  }
}

async function toggleServer(deps: TuiDeps, state: TuiState): Promise<void> {
  if (state.server) {
    await new Promise<void>((resolve) => state.server!.close(() => resolve()));
    state.server = null;
    state.serverUrl = null;
    state.notice = { text: 'Sync server stopped.', tone: 'info' };
    return;
  }
  if (!state.settings.token) {
    // the server never runs without a pairing key; make one the first time
    state.settings = { ...state.settings, token: generatePairingKey() };
    await saveCliSettings(deps.dataDir, state.settings);
  }
  const started = await startDesktopServer({ dataDir: deps.dataDir, port: state.settings.port, token: state.settings.token });
  state.server = started.server;
  state.serverUrl = started.url;
  state.notice = { text: `Serving at ${started.url} — switch tabs freely.`, tone: 'ok' };
}

async function buildRows(deps: TuiDeps, state: TuiState): Promise<ActionRow[]> {
  const vaults = await deps.engine.list();
  if (state.tab === 'vault') {
    const rows: ActionRow[] = [];
    if (state.session) {
      rows.push({
        id: 'lock',
        label: 'Lock vault',
        hint: state.session.record.name,
        run: async () => { state.session?.vault.lock(); state.session = null; state.notice = { text: 'Vault locked.', tone: 'info' }; return 'continue'; },
      });
      if (state.session.config.kind !== 'local') {
        rows.push({
          id: 'sync',
          label: 'Sync now',
          hint: state.session.record.label,
          run: async () => {
            const r = await state.session!.vault.sync();
            state.notice = { text: `Synced: ↓${r.pulled.length} ↑${r.pushed.length} conflicts:${r.conflicts.length}`, tone: 'ok' };
            return 'continue';
          },
        });
      } else {
        rows.push({
          id: 'share',
          label: 'Share to sync server',
          hint: state.serverUrl ?? `127.0.0.1:${state.settings.port}`,
          run: async () => {
            const url = state.serverUrl ?? `http://127.0.0.1:${state.settings.port}`;
            const next = await deps.engine.shareLocal(state.session!, { kind: 'desktop', url, token: state.settings.token });
            state.session!.vault.lock();
            state.session = next;
            state.notice = { text: `Shared "${next.record.name}" to ${url}.`, tone: 'ok' };
            return 'continue';
          },
        });
      }
    }
    for (const v of vaults) {
      if (state.session?.record.id === v.id) continue;
      rows.push({
        id: `unlock:${v.id}`,
        label: `Unlock ${v.name}`,
        hint: v.label,
        run: async () => {
          const opened = await unlockVault(deps, state, v.id);
          if (opened) { state.session?.vault.lock(); state.session = opened; state.tab = 'passwords'; state.selected = 0; }
          return 'continue';
        },
      });
    }
    rows.push({
      id: 'setup',
      label: '+ Create or connect vault',
      hint: 'local / server / github / gitlab / webdav',
      run: async () => {
        const o = await setupVaultWizard(deps, state);
        if (o) { state.session?.vault.lock(); state.session = o; state.tab = 'passwords'; state.selected = 0; }
        return 'continue';
      },
    });
    if (vaults.length) {
      rows.push({
        id: 'remove',
        label: 'Remove vault from device',
        hint: vaults[0]!.name,
        run: async () => {
          const target = vaults[0]!;
          if (state.session?.record.id === target.id) { state.session.vault.lock(); state.session = null; }
          await deps.engine.remove(target.id);
          state.notice = { text: `Removed "${target.name}" from device.`, tone: 'info' };
          return 'continue';
        },
      });
    }
    return rows;
  }

  if (state.tab === 'passwords') {
    if (!state.session) {
      return [
        ...(vaults.length ? [{
          id: 'unlock',
          label: `Unlock ${vaults[0]!.name}`,
          hint: 'press Enter',
          run: async () => { const o = await unlockVault(deps, state, vaults[0]!.id); if (o) state.session = o; return 'continue' as const; },
        }] : []),
        {
          id: 'gen',
          label: 'Generate strong password',
          hint: '20 chars · copy',
          run: async () => {
            const pw = generatePassword(DEFAULT_PASSWORD_OPTIONS);
            await deps.copyToClipboard(pw).catch(() => {});
            state.notice = { text: `Generated & copied: ${pw}`, tone: 'ok' };
            return 'continue';
          },
        },
      ];
    }
    const v = state.session.vault;
    const q = state.query.startsWith('/') ? '' : state.query.trim();
    const list = (q ? v.search(q) : v.list()).slice().sort((a, b) => a.title.localeCompare(b.title));
    const rows: ActionRow[] = list.map((e) => ({
      id: `entry:${e.id}`,
      label: e.title,
      hint: e.username || e.email || e.urls[0] || (e.totp ? '2FA' : 'login'),
      run: async () => { await viewEntryModal(deps, state, e.id); return 'continue'; },
    }));
    rows.push(
      {
        id: 'add',
        label: '+ Add login',
        hint: 'new entry',
        run: async () => {
          const input = await editEntryInteractive(deps, state, emptyEntryInput());
          if (input.title) {
            await v.add(input);
            await v.sync().catch(() => undefined);
            state.notice = { text: `Added "${input.title}".`, tone: 'ok' };
          }
          return 'continue';
        },
      },
      {
        id: 'health',
        label: 'Security health',
        hint: `${v.list().length} entries`,
        run: async () => {
          const h = analyzeVaultHealth(v.list());
          state.notice = { text: `Health: ${h.weak.length} weak · ${h.reused.length} reused · ${h.missingTotp?.length ?? 0} no 2FA`, tone: h.weak.length ? 'err' : 'ok' };
          return 'continue';
        },
      },
      {
        id: 'gen',
        label: 'Generate password',
        hint: '20 chars · copy',
        run: async () => {
          const pw = generatePassword(DEFAULT_PASSWORD_OPTIONS);
          await deps.copyToClipboard(pw).catch(() => {});
          state.notice = { text: `Generated & copied: ${pw}`, tone: 'ok' };
          return 'continue';
        },
      },
    );
    return rows;
  }

  if (state.tab === 'serve') {
    return [
      {
        id: 'toggle-serve',
        label: state.server ? 'Stop sync server' : 'Start sync server',
        hint: state.serverUrl ?? `http://127.0.0.1:${state.settings.port}`,
        run: async () => { await toggleServer(deps, state); return 'continue'; },
      },
      {
        id: 'port',
        label: 'Change port',
        hint: String(state.settings.port),
        run: async () => {
          const next = Number(await promptLine(state, 'Server Port', 'Port', String(state.settings.port)));
          if (Number.isInteger(next) && next > 0 && next <= 65535) {
            state.settings = { ...state.settings, port: next };
            await saveCliSettings(deps.dataDir, state.settings);
            state.notice = { text: `Port saved (${next}).${state.server ? ' Restart Serve to apply.' : ''}`, tone: 'ok' };
          } else {
            state.notice = { text: 'Invalid port.', tone: 'err' };
          }
          return 'continue';
        },
      },
      ...(state.serverUrl ? [{
        id: 'copy-url',
        label: 'Copy server URL',
        hint: state.serverUrl,
        run: async () => { await deps.copyToClipboard(state.serverUrl!).catch(() => {}); state.notice = { text: `Copied ${state.serverUrl}`, tone: 'ok' }; return 'continue' as const; },
      }] : []),
    ];
  }

  // settings tab
  const hasKey = !!state.settings.token;
  const order: CliTheme[] = ['violet', 'rose', 'cyan', 'emerald'];
  return [
    {
      id: 'gen-key',
      label: hasKey ? 'Regenerate pairing key' : 'Generate pairing key',
      hint: hasKey ? `${state.settings.token.slice(0, 8)}…` : '32-char token',
      run: async () => {
        const token = generatePairingKey();
        state.settings = { ...state.settings, token };
        await saveCliSettings(deps.dataDir, state.settings);
        await deps.copyToClipboard(token).catch(() => {});
        state.notice = { text: `Key generated & copied: ${token}`, tone: 'ok' };
        return 'continue';
      },
    },
    ...(hasKey ? [
      {
        id: 'copy-key',
        label: 'Copy pairing key',
        hint: `${state.settings.token.slice(0, 12)}…`,
        run: async () => {
          await deps.copyToClipboard(state.settings.token).catch(() => {});
          state.notice = { text: `Key: ${state.settings.token}`, tone: 'ok' };
          return 'continue' as const;
        },
      },
      {
        id: 'del-key',
        label: 'Delete pairing key',
        hint: 'turn off token auth',
        run: async () => {
          state.settings = { ...state.settings, token: '' };
          await saveCliSettings(deps.dataDir, state.settings);
          state.notice = { text: 'Pairing key deleted.', tone: 'info' };
          return 'continue' as const;
        },
      },
    ] : []),
    {
      id: 'theme',
      label: 'Accent theme',
      hint: state.settings.theme,
      run: async () => {
        const next = order[(order.indexOf(state.settings.theme) + 1) % order.length]!;
        state.settings = { ...state.settings, theme: next };
        await saveCliSettings(deps.dataDir, state.settings);
        state.notice = { text: `Theme set to ${next}.`, tone: 'ok' };
        return 'continue';
      },
    },
    {
      id: 'port',
      label: 'Default server port',
      hint: String(state.settings.port),
      run: async () => {
        const next = Number(await promptLine(state, 'Settings', 'Default port', String(state.settings.port)));
        if (Number.isInteger(next) && next > 0 && next <= 65535) {
          state.settings = { ...state.settings, port: next };
          await saveCliSettings(deps.dataDir, state.settings);
          state.notice = { text: `Default port set to ${next}.`, tone: 'ok' };
        }
        return 'continue';
      },
    },
  ];
}

function buildPaletteCommands(deps: TuiDeps, state: TuiState): ActionRow[] {
  return [
    { id: 'p:serve', label: state.server ? 'Stop sync server' : 'Start sync server', hint: state.serverUrl ?? `:${state.settings.port}`, run: async () => { await toggleServer(deps, state); state.tab = 'serve'; return 'continue'; } },
    { id: 'p:genkey', label: 'Generate pairing key', hint: 'Settings', run: async () => { const token = generatePairingKey(); state.settings = { ...state.settings, token }; await saveCliSettings(deps.dataDir, state.settings); await deps.copyToClipboard(token).catch(() => {}); state.notice = { text: `Key generated & copied: ${token}`, tone: 'ok' }; state.tab = 'settings'; return 'continue'; } },
    { id: 'p:delkey', label: 'Delete pairing key', hint: 'Settings', run: async () => { state.settings = { ...state.settings, token: '' }; await saveCliSettings(deps.dataDir, state.settings); state.notice = { text: 'Pairing key deleted.', tone: 'info' }; state.tab = 'settings'; return 'continue'; } },
    { id: 'p:genpw', label: 'Generate strong password', hint: '20 chars', run: async () => { const pw = generatePassword(DEFAULT_PASSWORD_OPTIONS); await deps.copyToClipboard(pw).catch(() => {}); state.notice = { text: `Generated & copied: ${pw}`, tone: 'ok' }; return 'continue'; } },
    { id: 'p:exit', label: 'Exit', run: async () => 'exit' },
  ];
}

function renderScreen(deps: TuiDeps, state: TuiState, rows: ActionRow[], paletteRows: ActionRow[]): void {
  const p = pal(state);
  const { cols, rows: termRows } = termSize();
  const boxW = Math.min(72, cols - 4);
  const margin = ' '.repeat(Math.max(0, Math.floor((cols - boxW) / 2)));

  const logoLines = renderLogo(cols, p);
  const tabStr = TABS.map((t) =>
    t.id === state.tab ? `${p.accent}${BOLD}[${t.num}] ${t.label}${RESET}` : `${p.muted}${t.num} ${t.label}${RESET}`,
  ).join('   ');
  const tabPad = ' '.repeat(Math.max(0, Math.floor((cols - stripAnsi(tabStr).length) / 2)));

  const vaultLabel = state.session ? `${p.soft}● ${state.session.record.name}${RESET}` : `${p.muted}○ Locked${RESET}`;
  const srvLabel = state.serverUrl ? `${p.green}● Serve ${state.serverUrl}${RESET}` : `${p.dim}○ Serve off${RESET}`;
  const keyLabel = state.settings.token ? `${p.soft}Key set${RESET}` : `${p.dim}No key${RESET}`;
  const statusStr = `${vaultLabel}  ${p.dim}·${RESET}  ${srvLabel}  ${p.dim}·${RESET}  ${keyLabel}`;
  const statusPad = ' '.repeat(Math.max(0, Math.floor((cols - stripAnsi(statusStr).length) / 2)));

  const showInputBox = state.palette || (state.tab === 'passwords' && !!state.session);
  const activeRows = state.palette ? paletteRows : rows;
  const activeIndex = Math.min(state.palette ? state.paletteIndex : state.selected, Math.max(0, activeRows.length - 1));

  // Estimate content height to vertically center cleanly with top breathing room
  const headerH = logoLines.length + 1 + 1 + 1 + 1 + (showInputBox ? 3 : 0) + 2; // logo + tabs + status + optional input + notice
  const desiredList = Math.min(activeRows.length + (state.palette ? 1 : 0), Math.max(4, termRows - headerH - 4));
  void desiredList;
  const topPad = termRows >= 30 ? 2 : 1;

  const out: string[] = [];
  for (let i = 0; i < topPad; i++) out.push('');
  out.push(...logoLines, '');
  out.push(`${tabPad}${tabStr}`);
  out.push(`${statusPad}${statusStr}`, '');

  if (showInputBox) {
    const inputText = state.palette ? state.paletteQuery : state.query;
    const placeholder = state.palette ? 'Filter commands…' : 'Type to search passwords…';
    const promptDisplay = inputText ? `${p.ink}${inputText}${p.accent}█${RESET}` : `${p.muted}${placeholder}${RESET}`;
    out.push(`${margin}${renderBoxLine(promptDisplay, boxW, p)}`, '');
  }

  // Fixed 2-line notice slot so rows below never jump up/down; a notice disappears after a few seconds
  if (state.notice && Date.now() - (state.notice.at ?? 0) > NOTICE_MS) state.notice = null;
  if (state.notice) {
    const color = state.notice.tone === 'ok' ? p.green : state.notice.tone === 'err' ? p.red : p.warn;
    out.push(`${margin}${color}● ${truncate(state.notice.text, boxW - 3)}${RESET}`, '');
  } else {
    out.push('', '');
  }

  const listAreaHeight = Math.max(3, termRows - out.length - 2);
  const titleLines = state.palette ? 1 : 0;
  const maxVisible = Math.max(1, listAreaHeight - titleLines);
  const start = Math.max(0, Math.min(activeIndex - Math.floor(maxVisible / 2), Math.max(0, activeRows.length - maxVisible)));
  const visible = activeRows.slice(start, start + maxVisible);

  if (state.palette) out.push(`${margin}${p.accent}${BOLD}Command Palette${RESET}`);
  for (let i = 0; i < maxVisible; i++) {
    const r = visible[i];
    if (!r) {
      out.push('');
      continue;
    }
    const realIdx = start + i;
    const isSel = realIdx === activeIndex;
    const hint = r.hint ? `  ${p.muted}${r.hint}${RESET}` : '';
    if (isSel) {
      out.push(`${margin}${p.selBg}${p.accent}▎${RESET}${p.selBg} ${p.ink}${BOLD}${padRight(truncate(r.label + (r.hint ? `  ${r.hint}` : ''), boxW - 3), boxW - 3)}${RESET}`);
    } else {
      out.push(`${margin}  ${p.ink}${truncate(r.label, boxW - 3)}${RESET}${hint}`);
    }
  }

  while (out.length < termRows - 1) out.push('');
  const leftFoot = `${p.dim}v${deps.version}${RESET}`;
  const keys: [string, string][] = state.palette
    ? [['type', 'filter'], ['↑↓', 'move'], ['enter', 'run'], ['esc', 'close']]
    : state.tab === 'passwords' && state.session
      ? [['type', 'search'], ['↑↓', 'move'], ['enter', 'open'], ['tab', 'next tab'], ['esc', state.query ? 'clear' : 'quit']]
      : [['↑↓', 'move'], ['enter', 'select'], ['1-4', 'tabs'], ['ctrl+p', 'commands'], ['q', 'quit']];
  const rightFoot = keys.map(([k, v]) => `${p.soft}${k}${p.muted} ${v}`).join('   ') + RESET;
  const footGap = Math.max(2, cols - stripAnsi(leftFoot).length - stripAnsi(rightFoot).length - 4);
  const frame = out.slice(0, termRows - 1);
  frame.push(`  ${leftFoot}${' '.repeat(footGap)}${rightFoot}`);

  paint(frame);
}

export async function runTui(deps: TuiDeps): Promise<void> {
  const settings = await loadCliSettings(deps.dataDir);
  const state: TuiState = {
    tab: 'vault',
    query: '',
    selected: 0,
    session: null,
    server: null,
    serverUrl: null,
    settings,
    notice: null,
    palette: false,
    paletteQuery: '',
    paletteIndex: 0,
  };

  process.stdout.write(ALT_ON + HIDE_CURSOR);
  rawOn();
  try {
    for (;;) {
      const rows = await buildRows(deps, state);
      const allPalette = buildPaletteCommands(deps, state);
      const pFilter = state.paletteQuery.trim().toLowerCase();
      const paletteRows = pFilter ? allPalette.filter((r) => r.label.toLowerCase().includes(pFilter)) : allPalette;

      if (state.selected >= rows.length) state.selected = Math.max(0, rows.length - 1);
      if (state.paletteIndex >= paletteRows.length) state.paletteIndex = Math.max(0, paletteRows.length - 1);

      if (state.notice && !state.notice.at) state.notice.at = Date.now();
      renderScreen(deps, state, rows, paletteRows);
      const left = state.notice ? NOTICE_MS - (Date.now() - (state.notice.at ?? Date.now())) + 30 : undefined;
      const key = await readKey(left);
      if (key === '') continue;
      if (key === 'q' && !state.palette && !(state.tab === 'passwords' && state.session)) break;

      if (key === '\u0003') break;
      if (key === '\u0010') { state.palette = !state.palette; state.paletteQuery = ''; state.paletteIndex = 0; continue; }
      if (key === '\x1b') {
        if (state.palette) { state.palette = false; continue; }
        if (state.query) { state.query = ''; state.selected = 0; continue; }
        break;
      }
      if (key === '\t' || key === '\x1b[Z') {
        if (state.palette) continue;
        const delta = key === '\x1b[Z' ? -1 : 1;
        const idx = (TABS.findIndex((t) => t.id === state.tab) + delta + TABS.length) % TABS.length;
        state.tab = TABS[idx]!.id; state.selected = 0; state.query = '';
        continue;
      }
      if ((key === '1' || key === '2' || key === '3' || key === '4') && !state.palette && !state.query) {
        state.tab = TABS[Number(key) - 1]!.id; state.selected = 0; continue;
      }
      if (key === '\x1b[C' && !state.query && !state.palette) {
        state.tab = TABS[(TABS.findIndex((t) => t.id === state.tab) + 1) % TABS.length]!.id; state.selected = 0; continue;
      }
      if (key === '\x1b[D' && !state.query && !state.palette) {
        state.tab = TABS[(TABS.findIndex((t) => t.id === state.tab) - 1 + TABS.length) % TABS.length]!.id; state.selected = 0; continue;
      }
      if (key === '\x1b[A') {
        if (state.palette && paletteRows.length) state.paletteIndex = (state.paletteIndex - 1 + paletteRows.length) % paletteRows.length;
        else if (rows.length) state.selected = (state.selected - 1 + rows.length) % rows.length;
        continue;
      }
      if (key === '\x1b[B') {
        if (state.palette && paletteRows.length) state.paletteIndex = (state.paletteIndex + 1) % paletteRows.length;
        else if (rows.length) state.selected = (state.selected + 1) % rows.length;
        continue;
      }
      if (key === '\u007f' || key === '\b') {
        if (state.palette) { state.paletteQuery = state.paletteQuery.slice(0, -1); state.paletteIndex = 0; }
        else if (state.query) { state.query = state.query.slice(0, -1); state.selected = 0; }
        continue;
      }
      if (key === '\r' || key === '\n') {
        try {
          if (state.palette) {
            const picked = paletteRows[state.paletteIndex];
            state.palette = false;
            if (picked && (await cooked(() => picked.run())) === 'exit') break;
            continue;
          }
          const picked = rows[state.selected];
          if (picked && (await cooked(() => picked.run())) === 'exit') break;
        } catch (e) {
          if ((e as Error).message === '__EXIT__') break;
          const msg = (e as Error).name === 'WrongPasswordError' ? 'Wrong master password.' : (e as Error).message;
          state.notice = { text: msg, tone: 'err' };
        }
        continue;
      }
      // Only accept typing in Command Palette or Passwords search (keeps 1-4 & navigation effortless everywhere else)
      if (key.length === 1 && key >= ' ') {
        if (state.palette) { state.paletteQuery += key; state.paletteIndex = 0; }
        else if (state.tab === 'passwords' && state.session) { state.query += key; state.selected = 0; }
      }
    }
  } finally {
    state.session?.vault.lock();
    if (state.server) {
      await new Promise<void>((resolve) => state.server!.close(() => resolve()));
    }
    rawOff();
    process.stdin.pause();
    process.stdout.write(SHOW_CURSOR + ALT_OFF);
  }
}
