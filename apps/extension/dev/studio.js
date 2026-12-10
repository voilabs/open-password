// Yalnızca geliştirme: tasarım stüdyosu. Her ekranı/kartı aynı kökenli bir iframe'de açar;
// böylece içindeki CSS animasyonlarına (document.getAnimations) doğrudan erişip hızlarını,
// duraklatmayı ve zamanını buradan yönetebiliriz.

// Kartlar sayfada çıktıkları genişlikte gösterilir (content.ts PLACEMENT ile aynı)
const cardWidth = (mode) => (/mode=save|mode=generate/.test(mode) ? 392 : /mode=otp/.test(mode) ? 360 : /pk=create/.test(mode) ? 392 : 460);
const card = (mode) => ({ kind: 'card', width: cardWidth(mode), url: (o) => `/dev/card.html?${mode}&cs=light&theme=${o.theme}&lang=${o.lang}` });
const options = (qs = '') => ({ kind: 'page', url: (o) => `/dev/options.html?theme=${o.theme}&lang=${o.lang}${qs}` });
const popup = (qs = '') => ({ kind: 'popup', url: (o) => `/dev/popup.html?theme=${o.theme}&lang=${o.lang}${qs}` });

const GROUPS = [
  ['Sayfa içi kartlar', [
    ['Doldur · 1 hesap', card('mode=fill&n=1')],
    ['Doldur · 2 hesap', card('mode=fill')],
    ['Doldur · kilitli', card('mode=fill&v=locked')],
    ['Kaydet', card('mode=save')],
    ['Kaydet · güncelle', card('mode=save&u=1')],
    ['Kaydet · kilitli', card('mode=save&v=locked')],
    ['Tek kullanımlık kod', card('mode=otp')],
    ['Kod · kilitli', card('mode=otp&v=locked')],
    ['Passkey · giriş', card('mode=passkey')],
    ['Passkey · giriş · 2 hesap', card('mode=passkey&pa=2')],
    ['Passkey · kaydet', card('mode=passkey&pk=create')],
    ['Passkey · kilitli', card('mode=passkey&v=locked')],
    ['Doldur · onay ✦', card(`mode=fill&n=1&click=${encodeURIComponent('button.btn-primary')}`)],
    ['Doldur · onay + 2FA kodu ✦', card(`mode=fill&n=1&totp=1&click=${encodeURIComponent('button.btn-primary')}`)],
    ['Kaydet · onay ✦', card(`mode=save&click=${encodeURIComponent('button.flex-1')}`)],
    ['Kod · onay ✦', card(`mode=otp&click=${encodeURIComponent('button.btn-primary.w-full')}`)],
    ['Passkey · giriş onayı ✦', card(`mode=passkey&click=${encodeURIComponent('button.btn-primary')}`)],
    ['Passkey · kayıt onayı ✦', card(`mode=passkey&pk=create&click=${encodeURIComponent('button.flex-1')}`)],
    ['Şifre öner', card('mode=generate')],
  ]],
  ['Popup', [
    ['Kasa', popup()],
    ['Kilitli', popup('&status=locked')],
  ]],
  ['Kurulum', [
    ['1 · Depolama', popup('&status=uninitialized&step=0')],
    ['2 · Bağlantı', popup('&status=uninitialized&step=1')],
    ['3 · Master password', popup('&status=uninitialized&step=2')],
    ['Bağlantı kodu', popup('&status=uninitialized&step=1&link=1')],
  ]],
  ['Ayarlar', [
    ['Genel', options('&tab=general')],
    ['Güvenlik', options('&tab=security')],
    ['İçe aktar', options('&tab=import')],
    ['Dışa aktar', options('&tab=export')],
    ['Kasalar', options('&tab=storage')],
    ['Cihaz', options('&tab=device')],
  ]],
];

const ITEMS = GROUPS.flatMap(([group, items]) => items.map(([name, spec]) => ({ group, name, ...spec })));
const SPEEDS = [0.1, 0.25, 0.5, 1, 2];
const BGS = { light: 'Açık', dark: 'Koyu', brand: 'Renkli', busy: 'Karışık' };

// Durum adres çubuğunda (#) saklanır: sayfa yenilense de aynı ekrana dönülür.
const saved = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
const S = {
  i: Math.min(ITEMS.length - 1, Number(saved.i) || 0),
  theme: saved.theme === 'dark' ? 'dark' : 'light',
  lang: saved.lang === 'en' ? 'en' : 'tr',
  speed: SPEEDS.includes(Number(saved.speed)) ? Number(saved.speed) : 1,
  bg: saved.bg in BGS ? saved.bg : 'light',
  paused: false,
};

const $ = (id) => document.getElementById(id);
const frame = $('frame');
const stage = $('stage');
let anims = new Set();
let filter = '';

function persist() {
  location.replace(`#${new URLSearchParams({ i: S.i, theme: S.theme, lang: S.lang, speed: S.speed, bg: S.bg })}`);
}

function seg(id, options, current, onPick) {
  const el = $(id);
  el.replaceChildren(
    ...options.map(([value, label]) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.className = value === current ? 'on' : '';
      b.onclick = () => onPick(value);
      return b;
    }),
  );
}

function renderTools() {
  seg('speed', SPEEDS.map((s) => [s, `${s}×`]), S.speed, (v) => setSpeed(v));
  seg('theme', [['light', 'Açık'], ['dark', 'Koyu']], S.theme, (v) => { S.theme = v; load(); });
  seg('lang', [['tr', 'TR'], ['en', 'EN']], S.lang, (v) => { S.lang = v; load(); });
  seg('bg', Object.entries(BGS), S.bg, (v) => { S.bg = v; stage.dataset.bg = v; renderTools(); persist(); });
  $('pause').classList.toggle('on', S.paused);
  $('pause').textContent = S.paused ? '▶' : '❚❚';
}

function renderList() {
  const list = $('list');
  list.replaceChildren();
  let lastGroup = '';
  ITEMS.forEach((it, idx) => {
    if (filter && !`${it.group} ${it.name}`.toLocaleLowerCase('tr').includes(filter)) return;
    if (it.group !== lastGroup) {
      const h = document.createElement('h4');
      h.textContent = (lastGroup = it.group);
      list.append(h);
    }
    const b = document.createElement('button');
    b.className = idx === S.i ? 'on' : '';
    b.innerHTML = `<span class="n">${idx + 1}</span><span></span>`;
    b.lastChild.textContent = it.name;
    b.onclick = () => select(idx);
    list.append(b);
  });
  list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}

function select(idx) {
  S.i = (idx + ITEMS.length) % ITEMS.length;
  load();
}

function load() {
  const it = ITEMS[S.i];
  anims = new Set();
  S.paused = false;
  stage.dataset.kind = it.kind;
  stage.dataset.bg = S.bg;
  frame.style.height = '';
  frame.style.width = it.width ? `${it.width}px` : '';
  $('group').textContent = it.group;
  $('name').textContent = it.name;
  frame.src = it.url(S);
  persist();
  renderList();
  renderTools();
}

function replay() {
  anims = new Set();
  S.paused = false;
  renderTools();
  frame.contentWindow?.location.reload();
}

function setSpeed(v) {
  S.speed = v;
  renderTools();
  persist();
}

function togglePause() {
  S.paused = !S.paused;
  if (!S.paused) for (const a of anims) if (a.playState === 'paused') a.play();
  renderTools();
}

// Kartlar yüksekliklerini postMessage ile bildirir
window.addEventListener('message', (e) => {
  if (e.data?.op === 'op:resize' && e.source === frame.contentWindow) frame.style.height = `${e.data.height}px`;
});

// Her karede iframe'deki animasyonları topla; hızı ve duraklatmayı uygula.
function tick() {
  let doc = null;
  try { doc = frame.contentDocument; } catch { /* farklı köken: yok say */ }
  // Kart yüksekliğini doğrudan ölç (postMessage gecikse bile sahne doğru boyda kalır)
  if (ITEMS[S.i].kind === 'card') {
    const h = Math.ceil(doc?.getElementById('root')?.getBoundingClientRect().height ?? 0);
    if (h && frame.style.height !== `${h}px`) frame.style.height = `${h}px`;
  }
  if (doc?.getAnimations) {
    for (const a of doc.getAnimations()) {
      if (!anims.has(a)) anims.add(a);
      if (a.playbackRate !== S.speed) a.playbackRate = S.speed;
      if (S.paused && a.playState === 'running') a.pause();
    }
  }
  requestAnimationFrame(tick);
}

$('replay').onclick = replay;
$('pause').onclick = togglePause;
$('open').onclick = () => window.open(ITEMS[S.i].url(S), '_blank');
$('filter').addEventListener('input', (e) => {
  filter = e.target.value.trim().toLocaleLowerCase('tr');
  renderList();
});

window.addEventListener('keydown', (e) => {
  if (e.target === $('filter')) {
    if (e.key === 'Escape' || e.key === 'Enter') e.target.blur();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'arrowdown' || k === 'j') select(S.i + 1);
  else if (k === 'arrowup' || k === 'k') select(S.i - 1);
  else if (k === 'r') replay();
  else if (k === ' ') togglePause();
  else if (k === 't') { S.theme = S.theme === 'light' ? 'dark' : 'light'; load(); }
  else if (k === 'l') { S.lang = S.lang === 'tr' ? 'en' : 'tr'; load(); }
  else if (k === 'b') { const keys = Object.keys(BGS); S.bg = keys[(keys.indexOf(S.bg) + 1) % keys.length]; stage.dataset.bg = S.bg; renderTools(); persist(); }
  else if (k === '/') $('filter').focus();
  else if (/^[1-5]$/.test(k)) setSpeed(SPEEDS[Number(k) - 1]);
  else return;
  e.preventDefault();
});

// İframe içindeyken de kısayollar çalışsın: odak oradayken tuşları buraya aktar
frame.addEventListener('load', () => {
  try {
    frame.contentWindow.addEventListener('keydown', (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
      if (/^(r|t|l|b|j|k|[1-5])$/i.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key }));
        e.preventDefault();
      }
    });
  } catch { /* yok say */ }
});

load();
requestAnimationFrame(tick);
