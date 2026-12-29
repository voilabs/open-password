/**
 * YALNIZCA GELİŞTİRME: Tasarımı tarayıcıda (eklenti yüklemeden) önizlemek için
 * sahte bir `chrome` nesnesi. Build'e dahil edilmez.
 * Kullanım: npm run dev → http://localhost:5173/dev/popup.html?state=unlocked
 */

const params = new URLSearchParams(location.search);
let mockStatus = (params.get('state') ?? 'unlocked') as 'uninitialized' | 'locked' | 'unlocked';

const now = new Date().toISOString();
const entries = [
  { id: '1', title: 'GitHub', username: 'ali@example.com', password: 'Tr0ub4dor&3-xK9!', urls: ['https://github.com'], notes: '', tags: [], customFields: [], favorite: true, createdAt: now, updatedAt: now, totp: { secret: 'JBSWY3DPEHPK3PXP', algorithm: 'SHA1', digits: 6, period: 30 } },
  { id: '2', title: 'GitHub (iş)', username: 'ali.work', password: 'x', urls: ['https://github.com'], notes: '', tags: [], customFields: [], favorite: false, createdAt: now, updatedAt: now },
  { id: '3', title: 'Figma', username: 'ali@example.com', password: 'x', urls: ['https://figma.com'], notes: '', tags: [], customFields: [], favorite: false, createdAt: now, updatedAt: now },
  { id: '4', title: 'Notion', username: 'ali', password: 'x', urls: ['https://notion.so'], notes: '', tags: [], customFields: [], favorite: false, createdAt: now, updatedAt: now },
  { id: '5', title: 'Trendyol', username: '0532 000 00 00', password: 'x', urls: ['https://trendyol.com'], notes: '', tags: [], customFields: [], favorite: false, createdAt: now, updatedAt: now },
];

const st = () => ({
  status: mockStatus,
  repo: 'ali/kasa',
  lastSync: now,
  autoLockMinutes: 5,
  clipboardClearSeconds: 30,
  autoSubmit: false,
  storageKind: 'github',
  desktopOnline: null,
  theme: 'system',
  neverSaveHosts: [],
  prefs: {
    loginAutofill: true,
    otpAutofill: true,
    autoCopyTotp: true,
    promptAutoSave: true,
    suggestPasswords: true,
    copyGeneratedPassword: true,
    savePasskeys: true,
    authPasskeys: true,
    showFavicons: true,
  },
});
const inlineSt = () => ({
  status: mockStatus,
  host: 'github.com',
  submits: false,
  ...(params.has('lookalike') ? { lookalike: 'github.com' } : {}),
  items: entries.slice(0, params.get('one') ? 1 : 2).map((e) => ({ id: e.id, title: e.title, username: e.username, hasTotp: !!e.totp })),
});

const handlers: Record<string, (p: Record<string, unknown>) => unknown> = {
  getState: st,
  bootstrap: () => ({
    resume: null,
    state: st(),
    entries: mockStatus === 'unlocked' ? entries : [],
    trash: [],
    suggested: mockStatus === 'unlocked' ? ['1', '2'] : [],
    tab: { id: 1, url: 'https://github.com/login' },
    lastUsed: {},
  }),
  unlock: () => ((mockStatus = 'unlocked'), st()),
  lock: () => ((mockStatus = 'locked'), st()),
  activity: () => null,
  listEntries: (p) => entries.filter((e) => !p['query'] || e.title.toLowerCase().includes(String(p['query']).toLowerCase())),
  matchUrl: () => entries.slice(0, 2).map((entry) => ({ entry, quality: 'exact' })),
  sync: () => ({ pulled: [], pushed: [], deletedRemote: [], deletedLocal: [], conflicts: [], errors: [] }),
  'inline:state': inlineSt,
  'inline:unlock': () => ((mockStatus = 'unlocked'), inlineSt()),
  'inline:fill': () => ({ filled: true, totp: '123456' }),
  'inline:create': () => ({ filled: true }),
  'inline:generate-fill': () => ({ filled: true }),
  'inline:close': () => null,
  'inline:pending': () => ({ status: mockStatus, host: 'accounts.google.com', url: 'https://accounts.google.com', username: 'ali@gmail.com', update: params.has('update'), vaults: [{ id: 'default', name: 'Kişisel' }], vaultId: 'default', candidates: [], suggestedEntryId: null }),
  'inline:save': () => ({ saved: true }),
  'inline:otp-state': () => ({ status: mockStatus, host: 'github.com', items: entries.filter((e) => e.totp).map((e) => ({ id: e.id, title: e.title, username: e.username, totp: e.totp })) }),
  'inline:otp-fill': () => ({ filled: true }),
};

(globalThis as unknown as { chrome: unknown }).chrome = {
  runtime: {
    id: 'dev',
    getURL: (p: string) => `/${p}`,
    sendMessage: async (m: { type: string; payload: Record<string, unknown> }) => {
      await new Promise((r) => setTimeout(r, 120));
      const h = handlers[m.type];
      return h ? { ok: true, data: h(m.payload) } : { ok: false, error: `mock yok: ${m.type}` };
    },
  },
  tabs: { query: async () => [{ id: 1, url: 'https://github.com/login' }] },
};
export {};
