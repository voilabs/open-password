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
        // ?acc=1: the site already has accounts ("choose an account" step)
        const accounts = q.get('acc') === '1';
        const googleCandidates = accounts && !locked
          ? [
              { id: 'g1', title: 'Google', username: '', email: 'ada@proton.me', vaultId: 'default', host: 'accounts.google.com', passkeys: 0 },
              { id: 'g2', title: 'Google · iş', username: 'ada.work', email: '', vaultId: 'a1', host: 'mail.google.com', passkeys: 1 },
            ]
          : [];
        const githubCandidates = accounts && !locked
          ? [
              { id: 'h1', title: 'GitHub', username: 'ada', email: 'ada@lovelace.dev', vaultId: 'default', host: 'github.com', passkeys: 0 },
              { id: 'h2', title: 'GitHub · iş', username: 'ada-work', email: '', vaultId: 'a1', host: 'github.com', passkeys: 1 },
            ]
          : [];
        const data = {
          // ?submit=1: "sign in after filling" is on, ?like=1: look-alike warning
          'inline:state': { status, host: 'accounts.google.com', submits: q.get('submit') === '1', ...(q.get('like') === '1' ? { lookalike: 'google.com' } : {}), items: locked || q.get('like') === '1' ? [] : q.get('n') === '1'
            ? [{ id: '1', title: 'Google', username: 'ada.lovelace@gmail.com', hasTotp: true }]
            : [
                { id: '1', title: 'Google', username: 'ada.lovelace@gmail.com', hasTotp: true, vault: { id: 'default', name: T('Kişisel', 'Personal'), index: 0 } },
                { id: '2', title: 'Google', username: 'ada@lovelace.dev', hasTotp: false, vault: { id: 'a1', name: T('Ekip', 'Team'), index: 1 } },
              ] },
          'inline:pending': { status, host: 'accounts.google.com', url: 'https://accounts.google.com/signin', username: 'ada@proton.me', update: q.get('u') === '1', vaults: [{ id: 'default', name: T('Kişisel', 'Personal') }, { id: 'a1', name: T('Ekip', 'Team') }], vaultId: 'default', candidates: googleCandidates, suggestedEntryId: googleCandidates[0]?.id ?? null },
          'inline:otp-state': { status, host: 'accounts.google.com', items: locked ? [] : [
            { id: '1', title: 'Google', username: 'ada.lovelace@gmail.com', totp: { secret: 'JBSWY3DPEHPK3PXP', digits: 6, period: 30, algorithm: 'SHA1' } },
          ] },
          'inline:passkey-state': {
            kind: q.get('pk') === 'create' ? 'create' : 'get', status, rpId: 'github.com', rpName: 'GitHub', origin: 'https://github.com',
            userName: 'ada', vaults: [{ id: 'default', name: T('Kişisel', 'Personal') }, { id: 'a1', name: T('Ekip', 'Team') }], vaultId: 'default', accounts: locked ? [] : [{ credentialId: 'a', userName: 'ada', title: 'GitHub' }, ...(q.get('pa') === '2' ? [{ credentialId: 'b', userName: 'ada-work', title: 'GitHub · iş' }] : [])],
            candidates: githubCandidates, suggestedEntryId: githubCandidates[0]?.id ?? null,
          },
        };
        const respond = (msg) => {
          if (msg.type in data) return { ok: true, data: data[msg.type] };
          if (msg.type === 'inline:create') return { ok: true, data: { filled: true } };
          if (msg.type === 'inline:generate-fill') return { ok: true, data: { filled: true } };
          // Onay animasyonlarını stüdyoda görebilmek için işlemler başarılı döner
          if (msg.type === 'inline:fill') return { ok: true, data: { filled: true, totp: q.get('totp') === '1' ? '123456' : null } };
          if (msg.type === 'inline:save') return { ok: true, data: { saved: msg.payload?.action === 'save' } };
          if (msg.type === 'inline:otp-fill') return { ok: true, data: { filled: true } };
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
        // ?click=<css seçici>: kart çizilince o öğeye tıklar (onay animasyonlarını tek tuşla tetiklemek için)
        const clickSel = q.get('click');
        if (clickSel) {
          const t0 = Date.now();
          const tryClick = () => {
            const el = document.querySelector(clickSel);
            if (el) setTimeout(() => el.click(), Number(q.get('delay')) || 500);
            else if (Date.now() - t0 < 5000) setTimeout(tryClick, 50);
          };
          window.addEventListener('DOMContentLoaded', tryClick);
        }
        // Yükseklik bildirimini galeriye ilet
        window.addEventListener('message', () => {});
      })();
