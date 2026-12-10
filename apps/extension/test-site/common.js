// Ortak: üst menü + kayıt paneli
const PAGES = [
  ['index.html', 'Başlangıç'],
  ['login.html', 'Klasik giriş'],
  ['multistep.html', 'Çok adımlı giriş'],
  ['signup.html', 'Kayıt ol'],
  ['totp.html', '2FA (TOTP)'],
  ['otp.html', '2FA giriş adımı'],
  ['passkey.html', 'Passkey'],
  ['demo.html', 'Kart demosu'],
];

document.addEventListener('DOMContentLoaded', () => {
  const here = location.pathname.split('/').pop() || 'index.html';
  const header = document.createElement('header');
  header.innerHTML =
    '<span class="brand">🔐 OP Test Sitesi</span><nav>' +
    PAGES.map(([href, t]) => `<a href="${href}" class="${href === here ? 'active' : ''}">${t}</a>`).join('') +
    '</nav>';
  document.body.prepend(header);
});

export function log(msg, ok) {
  const el = document.getElementById('log');
  if (!el) return;
  const d = document.createElement('div');
  d.textContent = `${new Date().toLocaleTimeString('tr')}  ${ok === true ? '✅' : ok === false ? '❌' : '•'} ${msg}`;
  el.prepend(d);
}

/** Giriş sonrası "hoş geldin" sayfasına git (gerçek sayfa geçişi: "kaydedilsin mi?" kartı yeni sayfada çıkar). */
export function signedIn(kind, user, extra = '') {
  sessionStorage.setItem('op-test-welcome', JSON.stringify({ kind, user, extra, at: Date.now() }));
  location.href = 'welcome.html';
}

export const b64url = {
  enc(buf) {
    const u8 = buf instanceof ArrayBuffer ? new Uint8Array(buf) : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    let s = '';
    for (const b of u8) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  dec(str) {
    const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  },
};
