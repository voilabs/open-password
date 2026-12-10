/**
 * Content script: giriş formu algılama, sayfa içi autofill kartı ve doldurma.
 *
 * Güvenlik modeli:
 *  - Bu script web sayfasıyla aynı DOM'u paylaşır; bu yüzden KAYIT VERİSİ
 *    BURAYA HİÇ GELMEZ. Script yalnızca background'a "kart gösterilsin mi?"
 *    diye sorar (true/false).
 *  - Kart, eklentinin kendi sayfası olan izole bir iframe'dir
 *    (apps/extension/src/inline). Sayfa bu iframe'in içeriğini okuyamaz; başlıklar,
 *    kullanıcı adları ve master password girişi orada kalır.
 *  - Şifre yalnızca kullanıcı kartta "Giriş yap"a bastığında, background
 *    tarafından bu script'e gönderilir ve doğrudan alana yazılır.
 *  - Yalnızca görünür, etkin alanlar doldurulur (gizli alan tuzaklarına karşı).
 */

import type { CardMode, ContentCommand } from '../shared/messages';

declare global {
  interface Window {
    __openPasswordInjected?: boolean;
  }
}

// ---------------------------------------------------------------------------
// Alan algılama
// ---------------------------------------------------------------------------

const USERNAME_HINTS = /user|login|email|e-mail|mail|account|kullan|uid|ident|phone|tel/i;
const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'checkbox', 'radio', 'file', 'image', 'reset', 'range', 'color']);

function isUsable(el: HTMLInputElement): boolean {
  if (el.disabled || el.readOnly) return false;
  // Ekran okuyuculardan gizlenmiş tuzak/yer tutucu alanlar (ör. Google'ın e-posta adımındaki
  // name="hiddenPassword" alanı). Buraya yazılan şifre asıl şifre adımında kaybolur.
  if (el.closest('[aria-hidden="true"], [hidden], [inert]')) return false;
  if (/hidden/i.test(el.name) && el.type === 'password') return false;
  const style = getComputedStyle(el);
  const opacity = parseFloat(style.opacity);
  if (style.display === 'none' || style.visibility === 'hidden' || (!Number.isNaN(opacity) && opacity < 0.1)) return false;
  const r = el.getBoundingClientRect();
  if (r.right < 0 || r.bottom < 0) return false; // ekran dışına itilmiş
  return r.width > 4 && r.height > 4;
}

function textLikeInputs(root: ParentNode): HTMLInputElement[] {
  return [...root.querySelectorAll<HTMLInputElement>('input')].filter(
    (i) => !SKIP_TYPES.has(i.type) && i.type !== 'password' && isUsable(i),
  );
}

function scoreUsername(el: HTMLInputElement): number {
  let s = 0;
  if (el.type === 'email') s += 3;
  if (el.autocomplete === 'username' || el.autocomplete === 'email') s += 5;
  const hay = `${el.name} ${el.id} ${el.placeholder} ${el.getAttribute('aria-label') ?? ''}`.toLocaleLowerCase('tr');
  if (USERNAME_HINTS.test(hay)) s += 2;
  return s;
}

function findPasswordField(): HTMLInputElement | null {
  const fields = [...document.querySelectorAll<HTMLInputElement>('input[type="password"]')].filter(isUsable);
  return fields.find((f) => f.autocomplete === 'current-password') ?? fields[0] ?? null;
}

/** Şifre alanından önce gelen en olası kullanıcı adı alanı (şifre alanı yoksa: e-posta adımı). */
function findUsernameField(password: HTMLInputElement | null): HTMLInputElement | null {
  const scope: ParentNode = password?.form ?? document;
  const candidates = textLikeInputs(scope).filter(
    (i) => !password || i.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
  if (candidates.length === 0) return null;
  const best = candidates.reduce((b, c) => (scoreUsername(c) >= scoreUsername(b) ? c : b));
  // Şifre alanı yoksa (çok adımlı girişler), yalnızca açıkça kullanıcı adı olan alanı kabul et
  return password || scoreUsername(best) >= 2 ? best : null;
}

// ---------------------------------------------------------------------------
// "Bu gerçekten bir giriş formu mu?" — bülten, arama, iletişim, yorum, ödeme
// formlarında "Giriş yap" kartı ÇIKMAMALI.
// ---------------------------------------------------------------------------

const LOGIN_WORDS = /log ?in|sign ?in|giriş|oturum|next|continue|devam|ileri|sonraki|anmelden|connexion|iniciar/i;
// Profile / account settings forms also carry autocomplete="username" fields: "Save changes" is not a login.
const NOT_LOGIN_WORDS =
  /subscribe|newsletter|abone|bülten|search|ara(?:ma)?\b|contact|iletişim|comment|yorum|send|gönder|checkout|ödeme|coupon|kupon|sign ?up|register|kaydol|üye ol|create account|hesap oluştur|save|kaydet|update|güncelle|profile|profil|settings|ayarlar/i;

function textOf(el: Element): string {
  return `${el.textContent ?? ''} ${el.getAttribute('aria-label') ?? ''} ${(el as HTMLInputElement).value ?? ''}`
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('tr');
}

/** Alanın ait olduğu form veya en yakın anlamlı kapsayıcı. */
function scopeOf(el: HTMLElement): HTMLElement {
  return (el as HTMLInputElement).form ?? el.closest<HTMLElement>('form, [role="form"], [role="dialog"], main, section, article') ?? document.body;
}

/** Kapsamdaki görünür gönder/ileri düğmelerinin metinleri. */
function buttonTexts(scope: HTMLElement): string[] {
  return [...scope.querySelectorAll<HTMLElement>('button, input[type="submit"], [role="button"]')]
    .filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    })
    .map(textOf);
}

/** Şifre alanı içeren GİRİŞ formu (kayıt formlarındaki "yeni şifre" alanları sayılmaz). */
function loginPasswordField(): HTMLInputElement | null {
  const pws = [...document.querySelectorAll<HTMLInputElement>('input[type="password"]')].filter(isUsable);
  if (pws.length === 0) return null;
  // Tüm şifre alanları "new-password" ise (veya 2+ alan = şifre + tekrar) → kayıt/şifre değiştirme formu
  const current = pws.filter((p) => p.autocomplete !== 'new-password');
  if (current.length === 0) return null;
  const pw = current[0]!;
  const scope = scopeOf(pw);
  const sameScope = pws.filter((p) => scopeOf(p) === scope);
  if (sameScope.length >= 2 && !sameScope.some((p) => p.autocomplete === 'current-password')) return null;
  // Tek şifre alanlı kayıt formları (e-posta + şifre + "Kaydol")
  if (sameScope.length === 1 && pw.autocomplete !== 'current-password' && looksLikeSignup(pw)) return null;
  return pw;
}

const SIGNUP_WORDS =
  /sign ?up|register|registration|kaydol|kayıt ol|üye ol|create (?:an |your )?account|hesap oluştur|hesabı oluştur|join|get started|başla|yeni şifre|şifre belirle|şifre oluştur|set password|change password|şifreyi değiştir/i;
const SIGNUP_ATTR = /new|register|signup|sign_up|sign-up|create|confirm|repeat|yeni|tekrar|kayit|kayıt/i;

/** Tek şifre alanının kayıt / şifre belirleme formuna ait olup olmadığı. */
function looksLikeSignup(pw: HTMLInputElement): boolean {
  if (pw.autocomplete === 'new-password') return true;
  const attrs = `${pw.name} ${pw.id} ${pw.placeholder} ${pw.getAttribute('aria-label') ?? ''}`.toLocaleLowerCase('tr');
  if (SIGNUP_ATTR.test(attrs)) return true;
  const scope = scopeOf(pw);
  const meta = `${scope.getAttribute('action') ?? ''} ${scope.id} ${typeof scope.className === 'string' ? scope.className : ''}`.toLocaleLowerCase('tr');
  if (/register|signup|sign-up|sign_up|join|kayit/.test(meta)) return true;
  // Alandan sonra gelen ilk "gönder" düğmesinin metni
  const btn = [...scope.querySelectorAll<HTMLElement>('button, input[type="submit"]')].find(
    (b) => pw.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING && isVisibleButton(b),
  );
  return btn ? SIGNUP_WORDS.test(buttonText(btn)) : false;
}

/** Kayıt / şifre değiştirme formundaki yeni şifre alanları (şifre + tekrar). */
function findNewPasswordFields(): HTMLInputElement[] {
  if (loginPasswordField()) return [];
  const pws = [...document.querySelectorAll<HTMLInputElement>('input[type="password"]')].filter(isUsable);
  if (pws.length === 0) return [];
  const explicit = pws.filter((p) => p.autocomplete === 'new-password');
  if (explicit.length > 0) return explicit;
  if (pws.length >= 2) return pws.slice(0, 2);
  if (looksLikeSignup(pws[0]!)) return pws;
  return [];
}

/** Odaktaki yeni şifre alanı (öneri kartı yalnızca kullanıcı alana girince açılır). */
function focusedNewPasswordField(): HTMLInputElement | null {
  const a = document.activeElement;
  // Odak kartın içindeyse (kapalı shadow root → activeElement host olur) bağlı alanı koru
  if (host && a === host) return anchor && anchor.isConnected ? anchor : null;
  if (!(a instanceof HTMLInputElement)) return null;
  return findNewPasswordFields().includes(a) ? a : null;
}

/**
 * Şifresiz ilk adım (Google/Microsoft gibi): yalnızca e-posta/kullanıcı adı alanı.
 * Sıkı kurallar: alan açıkça kullanıcı adı olarak işaretlenmiş olmalı VE kapsamda
 * "İleri/Giriş" düğmesi olmalı; bülten/arama/iletişim formları elenir.
 */
function loginUsernameStep(): HTMLInputElement | null {
  const candidates = textLikeInputs(document).filter((i) => i.type !== 'search' && !i.closest('[role="search"]'));
  for (const el of candidates) {
    const ac = el.autocomplete.toLowerCase();
    const explicit = /\b(username|webauthn)\b/.test(ac);
    if (!explicit && scoreUsername(el) < 5) continue; // yalnızca type=email yetmez
    const scope = scopeOf(el);
    const inputs = textLikeInputs(scope);
    if (inputs.length > 3) continue; // çok alanlı form: iletişim/adres/ödeme
    const buttons = buttonTexts(scope);
    const scopeText = `${buttons.join(' ')} ${(scope.getAttribute('action') ?? '')} ${scope.id} ${scope.className}`.toLocaleLowerCase('tr');
    if (NOT_LOGIN_WORDS.test(scopeText) && !LOGIN_WORDS.test(buttons.join(' '))) continue;
    if (explicit || buttons.some((t) => LOGIN_WORDS.test(t))) return el;
  }
  return null;
}

function hasLoginForm(): boolean {
  return loginPasswordField() !== null || loginUsernameStep() !== null;
}

// ---------------------------------------------------------------------------
// Doldurma
// ---------------------------------------------------------------------------

/** React/Vue gibi framework'lerin değişikliği algılaması için native setter + olaylar. */
function setValue(el: HTMLInputElement, value: string): void {
  el.focus();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.blur();
}

/** @returns filled: bir şey dolduruldu mu; password: şifre alanı da dolduruldu mu */
/** Alan açıkça e-posta istiyor mu? (type=email, autocomplete=email veya ad/id'de "mail") */
function wantsEmail(el: HTMLInputElement): boolean {
  if (el.type === 'email' || /email/i.test(el.autocomplete)) return true;
  return /e-?mail|eposta|e-posta/i.test(`${el.name} ${el.id} ${el.placeholder}`);
}

function fill(username: string, password: string, submit = false, email = ''): { filled: boolean; password: boolean } {
  const pw = findPasswordField();
  const user = username || email ? findUsernameField(pw) : null;
  let filled = false;
  // E-posta isteyen alana kayıttaki e-posta; yoksa kullanıcı adı
  const login = user && email && wantsEmail(user) ? email : username || email;
  if (user && login) {
    setValue(user, login);
    filled = true;
  }
  if (pw && password) {
    setValue(pw, password);
    if (submit) submitAfterFill(pw);
    return { filled: true, password: true };
  }
  if (filled && submit && user) submitAfterFill(user);
  return { filled, password: false };
}

// ---------------------------------------------------------------------------
// Otomatik gönderme ("İleri" / "Giriş yap")
// ---------------------------------------------------------------------------

const SUBMIT_TEXT = /^(?:log ?in|sign ?in|next|continue|submit|giriş(?: yap)?|oturum aç|devam(?: et)?|ileri|sonraki|weiter|anmelden|suivant|connexion|siguiente|iniciar sesión)$/i;
const NOT_SUBMIT = /forgot|unut|create|kaydol|sign ?up|register|üye ol|google|apple|facebook|microsoft|github|passkey|geçiş anahtarı|show|göster|back|geri|cancel|iptal/i;

function isVisibleButton(b: HTMLElement): boolean {
  if ((b as HTMLButtonElement).disabled || b.getAttribute('aria-disabled') === 'true') return false;
  if (b.closest('[aria-hidden="true"], [hidden], [inert]')) return false;
  const s = getComputedStyle(b);
  if (s.display === 'none' || s.visibility === 'hidden') return false;
  const r = b.getBoundingClientRect();
  return r.width > 4 && r.height > 4;
}

/**
 * Düğme metni, küçük harfe çevrilmiş. Türkçe "İ" için toLocaleLowerCase('tr') şart:
 * regex /i bayrağı "İleri"yi "ileri" ile eşleştirmez.
 */
function buttonText(b: HTMLElement): string {
  return (b.textContent || (b as HTMLInputElement).value || b.getAttribute('aria-label') || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('tr');
}

/**
 * Doldurulan alana ait gönder düğmesi. Önce aynı formdaki submit düğmesi; yoksa
 * (Google gibi form kullanmayan sayfalar) alandan SONRA gelen, metni "İleri/Giriş yap"
 * benzeri olan ilk görünür düğme. "Şifremi unuttum", sosyal giriş vb. asla seçilmez.
 */
function findSubmitButton(field: HTMLInputElement): HTMLElement | null {
  const sel = 'button, input[type="submit"], [role="button"]';
  const all = [...(field.form ?? document).querySelectorAll<HTMLElement>(sel)].filter(
    (b) => isVisibleButton(b) && !NOT_SUBMIT.test(buttonText(b)),
  );
  const after = all.filter((b) => field.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const explicit = after.find(
    (b) => (b instanceof HTMLButtonElement && b.type === 'submit' && b.hasAttribute('type')) || (b instanceof HTMLInputElement && b.type === 'submit'),
  );
  if (explicit) return explicit;
  const byText = after.find((b) => SUBMIT_TEXT.test(buttonText(b)));
  if (byText) return byText;
  // Formun tek düğmesi varsa o (çoğu basit giriş formu)
  if (field.form) {
    const formButtons = all.filter((b) => b instanceof HTMLButtonElement && b.type === 'submit');
    if (formButtons.length === 1) return formButtons[0]!;
  }
  return null;
}

function submitAfterFill(field: HTMLInputElement): void {
  // Framework'lerin (React/Angular) değeri işlemesi için kısa bekleme
  setTimeout(() => {
    if (!field.isConnected || !field.value) return;
    const btn = findSubmitButton(field);
    if (btn) {
      btn.click();
      return;
    }
    if (field.form) {
      try {
        field.form.requestSubmit();
        return;
      } catch {
        /* geçersiz form: Enter'a düş */
      }
    }
    // Son çare: alanda Enter
    field.focus();
    for (const type of ['keydown', 'keypress', 'keyup'] as const) {
      field.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    }
  }, 250);
}

// ---------------------------------------------------------------------------
// Çok adımlı giriş: e-posta dolduruldu, şifre adımı bekleniyor
// ---------------------------------------------------------------------------
//
// Google/Microsoft gibi sitelerde şifre alanı "İleri"ye basınca aynı sayfada
// (SPA) veya yeni bir sayfada belirir. Şifre alanı görünür olduğunda background'a
// sorulur; kullanıcının az önce seçtiği kaydın şifresi varsa doldurulur.

let awaitingPassword = false;
let followupTimer: ReturnType<typeof setInterval> | undefined;

function requestFollowup(): Promise<void> {
  awaitingPassword = false;
  clearInterval(followupTimer);
  return chrome.runtime
    .sendMessage({ type: 'content:followup', payload: {} })
    .then((r: { ok?: boolean; data?: { filled?: boolean } } | undefined) => {
      if (r?.ok && r.data?.filled) filledStage = 'password';
    })
    .catch(() => undefined);
}

function waitForPasswordField(): void {
  awaitingPassword = true;
  clearInterval(followupTimer);
  const started = Date.now();
  // Şifre alanı genelde DOM'da gizli durur ve sınıf/stil değişimiyle görünür olur;
  // MutationObserver bunu her zaman yakalamaz, bu yüzden kısa aralıklarla kontrol edilir.
  followupTimer = setInterval(() => {
    if (!awaitingPassword || Date.now() - started > 120_000) {
      awaitingPassword = false;
      clearInterval(followupTimer);
      return;
    }
    if (findPasswordField()) void requestFollowup();
  }, 300);
}


// ---------------------------------------------------------------------------
// Giriş / kayıt yakalama ("Kaydedilsin mi?")
// ---------------------------------------------------------------------------

/** Sayfadaki doldurulmuş kimlik bilgileri. Kayıt formlarında "new-password" alanı tercih edilir. */
function collect(): { username: string; password: string } | null {
  const pws = [...document.querySelectorAll<HTMLInputElement>('input[type="password"]')].filter((p) => p.value && isUsable(p));
  const pw = pws.find((p) => p.autocomplete === 'new-password') ?? pws[0] ?? null;
  const user = findUsernameField(pw);
  const username = user?.value.trim() ?? '';
  if (!pw && !username) return null;
  return { username, password: pw?.value ?? '' };
}

let lastSent = '';
function captureNow(): void {
  const c = collect();
  if (!c) return;
  const sig = `${c.username}\u0000${c.password}`;
  if (sig === lastSent) return;
  lastSent = sig;
  void chrome.runtime.sendMessage({ type: 'content:capture', payload: c }).catch(() => undefined);
}

function looksLikeSubmit(el: Element | null): boolean {
  const b = el?.closest('button, input[type="submit"], input[type="button"], [role="button"]');
  if (!b) return false;
  if (b instanceof HTMLButtonElement && b.type === 'submit') return true;
  if (b instanceof HTMLInputElement && b.type === 'submit') return true;
  const text = `${b.textContent ?? ''} ${b.getAttribute('aria-label') ?? ''} ${(b as HTMLInputElement).value ?? ''}`.toLocaleLowerCase('tr');
  return /log ?in|sign ?(in|up)|next|continue|submit|register|create|giriş|oturum|devam|ileri|kaydol|üye ol|kayıt/i.test(text);
}

// ---------------------------------------------------------------------------
// Sayfa içi kart (izole iframe)
// ---------------------------------------------------------------------------

const EXT_ORIGIN = new URL(chrome.runtime.getURL('')).origin;
let host: HTMLDivElement | null = null;
let frame: HTMLIFrameElement | null = null;
let currentMode: CardMode | null = null;
let fillClosed = false;
/** Doldurma yapıldığı adım: "username" ise yalnızca şifre alanı belirince kart tekrar çıkar. */
let filledStage: "username" | "password" | null = null;

function fillAllowed(): boolean {
  if (fillClosed || awaitingPassword || !hasLoginForm()) return false;
  if (filledStage === "password") return false;
  if (filledStage === "username") return findPasswordField() !== null;
  return true;
}
let checking = false;

// ---------------------------------------------------------------------------
// 2FA (tek kullanımlık kod) alanları
// ---------------------------------------------------------------------------

const OTP_HINTS = /otp|totp|2fa|mfa|one.?time|verif|doğrula|dogrula|kod|code|token|pin|authenticat|güvenlik|security/i;
const NOT_OTP = /zip|posta kodu|postal|promo|coupon|kupon|indirim|discount|captcha|referral|davet|phone|telefon|card|kart|cvv|cvc/i;

function otpHay(el: HTMLInputElement): string {
  return `${el.name} ${el.id} ${el.placeholder} ${el.getAttribute('aria-label') ?? ''} ${el.className}`.toLocaleLowerCase('tr');
}

/**
 * Sayfadaki 2FA kodu alanı: tek kutu veya 4-8 tek haneli kutudan oluşan grup.
 * Kupon/posta kodu/kart gibi kodlar elenir.
 */
function findOtpFields(): HTMLInputElement[] | null {
  const inputs = [...document.querySelectorAll<HTMLInputElement>('input')].filter(
    (i) => ['text', 'tel', 'number', 'password', ''].includes(i.type) && isUsable(i),
  );

  // 1) Ayrı kutular: aynı kapsayıcıda maxlength=1 olan 4-8 alan
  const singles = inputs.filter((i) => i.maxLength === 1);
  if (singles.length >= 4) {
    const parent = singles[0]!.parentElement?.closest('div, form, fieldset') ?? singles[0]!.parentElement;
    const group = singles.filter((i) => parent?.contains(i));
    if (group.length >= 4 && group.length <= 8) return group;
  }

  // 2) Tek kutu
  for (const el of inputs) {
    if (el.maxLength === 1) continue;
    const hay = otpHay(el);
    if (NOT_OTP.test(hay)) continue;
    if (el.autocomplete === 'one-time-code') return [el];
    if (el.type === 'password') continue; // şifre alanı (yalnızca one-time-code işaretliyse kabul)
    const shortNumeric = (el.maxLength >= 4 && el.maxLength <= 8) || el.inputMode === 'numeric' || /\\d|\[0-9\]/.test(el.pattern);
    if (OTP_HINTS.test(hay) && shortNumeric) return [el];
  }
  return null;
}

function fillOtp(code: string, submit: boolean): boolean {
  const fields = findOtpFields();
  if (!fields) return false;
  if (fields.length === 1) {
    setValue(fields[0]!, code);
  } else {
    fields.forEach((f, i) => {
      const ch = code[i];
      if (ch !== undefined) setValue(f, ch);
    });
  }
  const last = fields[fields.length - 1]!;
  if (submit) submitAfterFill(last);
  return true;
}

let otpClosed = false;
let generateClosed = false;

const RIGHT_POS = 'top:0;right:0;';
const PLACEMENT: Record<CardMode, { pos: string; width: number }> = {
  // Doldurma: üstte ortada hap; kaydetme: sağ üstte kart
  fill: { pos: 'top:0;left:50%;transform:translateX(-50%);', width: 460 },
  save: { pos: RIGHT_POS, width: 392 },
  passkey: { pos: 'top:0;left:50%;transform:translateX(-50%);', width: 460 },
  // Kaydetme/öneri/kod kartları hep sağ üstte
  // 2FA kodu / şifre üretici: sağ üstte
  otp: { pos: 'top:0;right:0;', width: 360 },
  generate: { pos: 'top:0;right:0;', width: 392 },
};

/** Öneri kartının bağlı olduğu alan; kart alanın hemen altında durur. */
let anchor: HTMLInputElement | null = null;
let raf = 0;

function positionAnchored(): void {
  if (!host || !anchor) return;
  if (!anchor.isConnected) return removeCard();
  const r = anchor.getBoundingClientRect();
  const w = PLACEMENT.generate.width;
  const left = Math.min(Math.max(r.left - 12, 4), Math.max(window.innerWidth - w - 4, 4));
  // Altta yer yoksa alanın üstüne aç
  const below = r.bottom + 2;
  const h = frame?.offsetHeight ?? 220;
  const top = below + h > window.innerHeight && r.top - h > 0 ? r.top - h + 6 : below;
  host.style.top = `${Math.round(top)}px`;
  host.style.left = `${Math.round(left)}px`;
  host.style.right = 'auto';
}

function schedulePosition(): void {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(positionAnchored);
}

window.addEventListener('scroll', schedulePosition, true);
window.addEventListener('resize', schedulePosition);

function showCard(mode: CardMode, at?: HTMLInputElement | null, side?: 'right'): void {
  if (mode === 'generate' && at && host && currentMode === mode) {
    anchor = at;
    positionAnchored();
    return;
  }
  if (host && currentMode === mode) return;
  if (mode === 'fill' && fillClosed) return;
  removeCard();
  currentMode = mode;
  host = document.createElement('div');
  // Sayfa stillerinden etkilenmemek için kapalı shadow root
  const root = host.attachShadow({ mode: 'closed' });
  host.style.cssText = `all:initial;position:fixed;z-index:2147483647;${side === 'right' ? RIGHT_POS : PLACEMENT[mode].pos}`;
  frame = document.createElement('iframe');
  // Iframe içinde prefers-color-scheme, iframe öğesinin color-scheme değerini izler (sistemi değil).
  // Sistemin gerçek tercihini üst sayfadan okuyup hem iframe'e hem içindeki belgeye aynı değeri veriyoruz:
  // böylece "Otomatik" tema doğru çalışır ve iki taraf eşleştiği için zemin şeffaf kalır.
  const scheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  frame.src = chrome.runtime.getURL(`src/inline/index.html?mode=${mode}&cs=${scheme}`);
  frame.allow = 'clipboard-write';
  frame.setAttribute('aria-label', 'Open Password');
  frame.setAttribute('allowtransparency', 'true');
  const width = side === 'right' ? 392 : PLACEMENT[mode].width;
  frame.style.cssText =
    // Gölge ve köşeler iframe içinde çizilir; iframe tamamen şeffaf ve kenarsızdır.
    // color-scheme iframe içindekiyle birebir aynı ('light'); 'normal' üst sayfanın meta değerine göre koyuya dönebilir ve opak zemin çizdirir.
    `border:0;width:${width}px;height:96px;color-scheme:${scheme};background:transparent;` +
    // Yükseklik geçişi yok: kartın içi kendi yüksekliğini canlandırır, iframe her karede onu izler (geride kalıp kırpmasın)
    'opacity:0;transform:translateY(-8px);transition:opacity .18s ease,transform .18s ease;';
  root.appendChild(frame);
  document.documentElement.appendChild(host);
  // Şifre önerisi alanın altında durur; diğer kartlar sabit konumda
  anchor = mode === 'generate' ? (at ?? findNewPasswordFields()[0] ?? null) : null;
  positionAnchored();
}

function removeCard(): void {
  anchor = null;
  host?.remove();
  host = null;
  frame = null;
  currentMode = null;
}

// İframe yalnızca kendi yüksekliğini bildirir; kaynak ve köken doğrulanır.
window.addEventListener('message', (e: MessageEvent) => {
  if (!frame || e.source !== frame.contentWindow || e.origin !== EXT_ORIGIN) return;
  const d = e.data as { op?: string; height?: number } | null;
  if (d?.op === 'op:resize' && typeof d.height === 'number') {
    frame.style.height = `${Math.min(Math.max(d.height, 40), 480)}px`;
    frame.style.opacity = '1';
    frame.style.transform = 'translateY(0)';
    schedulePosition();
  }
});

async function check(): Promise<void> {
  if (checking || currentMode === 'save') return;
  checking = true;
  try {
    const otp = !otpClosed && findOtpFields() !== null;
    const target = generateClosed ? null : focusedNewPasswordField();
    const newPassword = target !== null;
    const res = (await chrome.runtime.sendMessage({
      type: 'inline:check',
      payload: { otp, ...(newPassword ? { newPassword: true } : {}) },
    })) as
      | { ok: true; data: { mode: CardMode | null } }
      | { ok: false }
      | undefined;
    const mode = res?.ok ? res.data.mode : null;
    if (mode === 'save' || (mode === 'otp' && otp) || (mode === 'generate' && newPassword) || (mode === 'fill' && fillAllowed())) {
      showCard(mode, mode === 'generate' ? target : null);
    }
  } catch {
    // Eklenti güncellendi/yeniden yüklendi: sessizce yoksay
  } finally {
    checking = false;
  }
}

// ---------------------------------------------------------------------------
// Başlatma
// ---------------------------------------------------------------------------

if (!window.__openPasswordInjected && window.top === window) {
  window.__openPasswordInjected = true;

  chrome.runtime.onMessage.addListener((msg: ContentCommand, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || sender.tab) return false; // yalnızca background
    if (msg?.type === 'op:fill') {
      let res = { filled: false, password: false };
      try {
        res = fill(msg.username, msg.password, msg.submit === true, msg.email ?? '');
        if (res.filled) lastSent = `${msg.username}\u0000${msg.password}`; // kendi doldurduğumuzu tekrar sorma
        // Yalnızca e-posta dolduysa şifre adımını bekle
        if (res.filled && !res.password && msg.password) waitForPasswordField();
        if (res.password) lastSent = `${collect()?.username ?? ''}\u0000${msg.password}`;
      } catch {
        res = { filled: false, password: false };
      }
      sendResponse(res);
    } else if (msg?.type === 'op:fill-otp') {
      let filled = false;
      try {
        filled = fillOtp(msg.code, msg.submit);
        if (filled) otpClosed = true; // bu sayfada tekrar sorma
      } catch {
        filled = false;
      }
      sendResponse({ filled });
    } else if (msg?.type === 'op:fill-new-password') {
      let filled = false;
      try {
        const fields = findNewPasswordFields();
        for (const f of fields) {
          setValue(f, msg.password);
          filled = true;
        }
        if (filled) generateClosed = true;
      } catch {
        filled = false;
      }
      sendResponse({ filled });
    } else if (msg?.type === 'op:inline-close') {
      if (currentMode === 'otp') otpClosed = true;
      if (currentMode === 'generate') generateClosed = true;
      // Kullanıcı kapattıysa bu sayfada tekrar gösterme; doldurma bittiyse (ör. Google'da
      // e-posta adımı) sonraki adımda şifre alanı belirince kart yeniden çıkabilir.
      if (currentMode === 'fill' && !msg.done) fillClosed = true;
      if (currentMode === 'fill' && msg.done) filledStage = findPasswordField() ? 'password' : 'username';
      removeCard();
      sendResponse({ ok: true });
    } else if (msg?.type === 'op:inline-show') {
      showCard(msg.mode, null, msg.side);
      sendResponse({ ok: true });
    }
    return false;
  });

  // Şifre önerisi: kullanıcı kayıt formundaki şifre alanına girince alanın altında açılır
  document.addEventListener(
    'focusin',
    (e) => {
      if (generateClosed || !(e.target instanceof HTMLInputElement) || e.target.type !== 'password') return;
      if (findNewPasswordFields().includes(e.target)) {
        if (host && currentMode === 'generate') showCard('generate', e.target);
        else void check(); // açık bir "doldur" kartı varsa öneri onun yerini alır
      }
    },
    true,
  );
  // Kartın dışına tıklanınca öneriyi gizle (bu sayfada yeniden odaklanınca tekrar açılır)
  document.addEventListener(
    'mousedown',
    (e) => {
      if (currentMode === 'generate' && host && e.target !== host && e.target !== anchor) removeCard();
    },
    true,
  );

  // Form gönderimi yakalama: submit, gönder butonuna tıklama, şifre alanında Enter
  document.addEventListener('submit', captureNow, true);
  document.addEventListener(
    'click',
    (e) => {
      if (looksLikeSubmit(e.target as Element)) captureNow();
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !SKIP_TYPES.has(e.target.type)) captureNow();
    },
    true,
  );

  // Şifre adımı yeni bir sayfa olarak açıldıysa: önce "devam" doldurmasını dene
  void (findPasswordField() ? requestFollowup() : Promise.resolve()).then(() => check()); // sayfa açılışı: bekleyen kayıt varsa "kaydet" kartı, yoksa giriş formu için "doldur"
  // SPA'lar ve geç yüklenen formlar için (debounce'lu)
  let t: ReturnType<typeof setTimeout> | undefined;
  new MutationObserver(() => {
    if (host || (fillClosed && otpClosed && generateClosed)) return;
    clearTimeout(t);
    t = setTimeout(() => {
      if (fillAllowed() || (!otpClosed && findOtpFields()) || (!generateClosed && focusedNewPasswordField())) void check();
    }, 400);
  }).observe(document.documentElement, { childList: true, subtree: true });
}
