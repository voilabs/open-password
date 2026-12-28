// Yalnızca geliştirme: popup için sahte chrome API'si ve çoklu kasa verisi.
(function () {
  const q = new URLSearchParams(location.search);
  const theme = q.get('theme') || 'dark';
  const x = new XMLHttpRequest();
  const lang = q.get('lang') || 'tr';
  const T = (trText, enText) => (lang === 'tr' ? trText : enText);
  x.open('GET', '/public/_locales/' + lang + '/messages.json', false);
  x.send();
  const tr = JSON.parse(x.responseText);
  const now = new Date().toISOString();
  const mk = (id, title, username, url, extra = {}) => ({
    id, title, username, password: 'k7#Vq9!mZ2rL$wP4', urls: [url], notes: '', tags: [], favorite: false, createdAt: now, updatedAt: now, ...extra,
  });
  const entries = [
    mk('e1', 'Google', 'ada.lovelace@gmail.com', 'https://accounts.google.com', { totp: { secret: 'JBSWY3DPEHPK3PXP', algorithm: 'SHA1', digits: 6, period: 30 } }),
    mk('e2', 'Google', 'ada@lovelace.dev', 'https://accounts.google.com'),
    mk('e3', 'Figma', 'design@team.co', 'https://figma.com'),
    mk('e4', 'AWS', 'ops@team.co', 'https://aws.amazon.com'),
    mk('e5', 'GitHub', 'ada', 'https://github.com', { favorite: true }),
    mk('e6', 'Vercel', 'team', 'https://vercel.com'),
  ];
  const entryVault = { e1: 'default', e2: 'a1', e3: 'a1', e4: 'a1', e5: 'default', e6: 'a1' };
  const state = {
    status: q.get('status') || 'unlocked', repo: 'ada/vault', lastSync: now, autoLockMinutes: 5, clipboardClearSeconds: 30, autoSubmit: false,
    storageKind: 'github', desktopOnline: null, theme, neverSaveHosts: [],
    prefs: { loginAutofill: true, otpAutofill: true, autoCopyTotp: true, promptAutoSave: true, suggestPasswords: true, copyGeneratedPassword: true, savePasskeys: true, authPasskeys: true, showFavicons: true, keepVaultsUnlocked: true },
    vaults: [
      { id: 'default', name: T('Kişisel', 'Personal'), label: 'ada/vault', initialized: true, open: true, count: 2 },
      { id: 'a1', name: T('Ekip', 'Team'), label: 'acme/team-vault', initialized: true, open: true, count: 4 },
      { id: 'b2', name: T('Müşteri', 'Client'), label: 'dav.client.com', initialized: true, open: false, count: null },
    ],
    activeVault: 'default',
  };
  const data = {
    bootstrap: { resume: null, state, entries, trash: [], suggested: ['e1', 'e2'], tab: { id: 1, url: 'https://accounts.google.com/signin' }, entryVault },
    getState: state,
  };
  window.chrome = {
    runtime: { id: 'dev', getURL: (p) => p, sendMessage: async (m) => ({ ok: true, data: data[m.type] ?? state }), onMessage: { addListener() {} }, openOptionsPage() {} },
    storage: { local: { get: async () => ({ 'cfg:theme': theme }), set: async () => {} }, onChanged: { addListener() {} }, session: { get: async () => ({}) }, onChanged: { addListener() {} } },
    tabs: { create() {} },
    commands: { getAll: async () => [] },
    i18n: {
      getMessage: (k, subs) => (tr[k]?.message ?? '').replace(/\$(\d)/g, (_, i) => [].concat(subs ?? [])[i - 1] ?? ''),
      getUILanguage: () => lang,
    },
  };
})();
