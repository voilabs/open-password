      (function () {
        const q = new URLSearchParams(location.search);
        const locked = q.get('v') === 'locked';
        const status = locked ? 'locked' : 'unlocked';
        const theme = q.get('theme') || 'dark';
        // Türkçe metinler (uzunluk/taşma kontrolü için)
        const x = new XMLHttpRequest();
        const lang = q.get('lang') || 'tr';
  const T = (trText, enText) => (lang === 'tr' ? trText : enText);
  x.open('GET', '/public/_locales/' + lang + '/messages.json', false);
        x.send();
        const tr = JSON.parse(x.responseText);
        const now = Math.floor(Date.now() / 1000);
        const data = {
          'inline:state': { status, host: 'accounts.google.com', items: q.get('n') === '1'
            ? [{ id: '1', title: 'Google', username: 'ada.lovelace@gmail.com', hasTotp: true }]
            : [
                { id: '1', title: 'Google', username: 'ada.lovelace@gmail.com', hasTotp: true, vault: { id: 'default', name: T('Kişisel', 'Personal'), index: 0 } },
                { id: '2', title: 'Google', username: 'ada@lovelace.dev', hasTotp: false, vault: { id: 'a1', name: T('Ekip', 'Team'), index: 1 } },
              ] },
          'inline:pending': { status, host: 'accounts.google.com', url: 'https://accounts.google.com/signin', username: 'ada@proton.me', update: q.get('u') === '1', vaults: [{ id: 'default', name: T('Kişisel', 'Personal') }, { id: 'a1', name: T('Ekip', 'Team') }], vaultId: 'default' },
          'inline:otp-state': { status, host: 'accounts.google.com', items: locked ? [] : [
            { id: '1', title: 'Google', username: 'ada.lovelace@gmail.com', totp: { secret: 'JBSWY3DPEHPK3PXP', digits: 6, period: 30, algorithm: 'SHA1' } },
          ] },
          'inline:passkey-state': {
            kind: q.get('pk') === 'create' ? 'create' : 'get', status, rpId: 'github.com', rpName: 'GitHub', origin: 'https://github.com',
            userName: 'ada', vaults: [{ id: 'default', name: T('Kişisel', 'Personal') }, { id: 'a1', name: T('Ekip', 'Team') }], vaultId: 'default', accounts: locked ? [] : [{ credentialId: 'a', userName: 'ada', title: 'GitHub' }],
          },
        };
        const respond = (msg) => {
          if (msg.type in data) return { ok: true, data: data[msg.type] };
          if (msg.type === 'inline:generate-fill') return { ok: true, data: { filled: true } };
          return { ok: true, data: null };
        };
        window.chrome = {
          runtime: { id: 'dev', getURL: (p) => p, sendMessage: async (msg) => respond(msg), onMessage: { addListener() {} } },
          storage: { local: { get: async () => ({ 'cfg:theme': theme }), set: async () => {} }, onChanged: { addListener() {} } },
          i18n: {
            getMessage: (k, subs) => (tr[k]?.message ?? '').replace(/\$(\d)/g, (_, i) => (subs || [])[i - 1] ?? ''),
            getUILanguage: () => lang,
          },
        };
        // Yükseklik bildirimini galeriye ilet
        window.addEventListener('message', () => {});
      })();
