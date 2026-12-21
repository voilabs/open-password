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
import { buttons, buttonText, detectForms, IGNORE_ACTION, isAction, scopeOf, usable, type Fields } from './forms';

declare global {
  interface Window {
    __openPasswordInjected?: boolean;
  }
}

// ---------------------------------------------------------------------------
// Alan algılama
// ---------------------------------------------------------------------------

function loginField(form: Fields): HTMLInputElement | null {
  return form.newPasswords.length ? null : form.password ?? form.username;
}

function targets() {
  const active = document.activeElement;
  const selected = active instanceof HTMLInputElement ? active : host && active === host ? cardField : null;
  const focus = selected && usable(selected) ? selected : null;
  const forms = detectForms(focus ? scopeOf(focus) : undefined);
  const login = forms.find((f) => f.password) ?? forms.find(loginField);
  // Multiple independent challenges can share one scope. Never guess between them.
  const groups = focus || !login ? forms.flatMap((f) => f.otpGroups) : login.otpGroups;
  const otp = focus
    ? groups.find((group) => group.includes(focus))
    : groups.length === 1 && (!login || filledStage === 'password') ? groups[0] : null;
  const generate = forms.find((f) => focus && f.newPasswords.includes(focus))?.newPasswords ?? [];
  return {
    login: login && (!focus || focus === login.password || focus === login.username) ? login : null,
    otp: otp ?? [],
    generate,
    focus,
  };
}

// ---------------------------------------------------------------------------
// Doldurma
// ---------------------------------------------------------------------------

let writing = false;

/** React/Vue gibi framework'lerin değişikliği algılaması için native setter + olaylar. */
function setValue(el: HTMLInputElement, value: string): void {
  writing = true;
  try {
    el.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
  } finally {
    writing = false;
  }
}

/** Alan açıkça e-posta istiyor mu? (type=email, autocomplete=email veya ad/id'de "mail") */
function wantsEmail(el: HTMLInputElement): boolean {
  if (el.type === 'email' || /email/i.test(el.autocomplete)) return true;
  return /e-?mail|eposta|e-posta/i.test(`${el.name} ${el.id} ${el.placeholder}`);
}

function fill(username: string, password: string, submit = false, email = ''): { filled: boolean; password: boolean } {
  const form = targets().login;
  if (!form) return { filled: false, password: false };
  const pw = form.password;
  const user = username || email ? form.username : null;
  let filled = false;
  // E-posta isteyen alana kayıttaki e-posta; yoksa kullanıcı adı
  const login = user && email && wantsEmail(user) ? email : username || email;
  if (user && login) {
    setValue(user, login);
    filled = true;
  }
  if (pw && password) {
    if (pw.type !== 'password' || !usable(pw) || scopeOf(pw) !== form.scope) return { filled: false, password: false };
    setValue(pw, password);
    lastSent = signature(form.username?.value.trim() ?? '', password);
    if (submit && !form.otpGroups.length) submitAfterFill(pw);
    return { filled: true, password: true };
  }
  if (filled) lastSent = signature(login, '');
  if (filled && submit && user) submitAfterFill(user);
  return { filled, password: false };
}

// ---------------------------------------------------------------------------
// Otomatik gönderme ("İleri" / "Giriş yap")
// ---------------------------------------------------------------------------

const SUBMIT_TEXT = /^(?:log ?in|sign ?in|next|continue|submit|giriş(?: yap)?|oturum aç|devam(?: et)?|ileri|sonraki|weiter|anmelden|suivant|connexion|siguiente|iniciar sesión)$/i;
const NOT_SUBMIT = /create|kaydol|sign ?up|register|üye ol|save|kaydet|update|güncelle/i;

/**
 * Aynı kapsamdaki "İleri/Giriş yap" düğmesine, ardından submit düğmesine bak.
 */
function findSubmitButton(field: HTMLInputElement): HTMLElement | null {
  const all = buttons(scopeOf(field)).filter(
    (b) => !b.matches(':disabled') && b.getAttribute('aria-disabled') !== 'true'
      && !IGNORE_ACTION.test(buttonText(b)) && !NOT_SUBMIT.test(buttonText(b)),
  );
  const after = all.filter((b) => field.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const byText = after.find((b) => SUBMIT_TEXT.test(buttonText(b)));
  if (byText) return byText;
  const explicit = after.find(
    (b) => (b instanceof HTMLButtonElement && b.type === 'submit' && b.hasAttribute('type')) || (b instanceof HTMLInputElement && b.type === 'submit'),
  );
  if (explicit) return explicit;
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
    if (!usable(field) || !field.value) return;
    const btn = findSubmitButton(field);
    if (btn) {
      btn.click();
      return;
    }
    if (buttons(scopeOf(field)).length) return;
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
    if (targets().login?.password) void requestFollowup();
  }, 300);
}


// ---------------------------------------------------------------------------
// Giriş / kayıt yakalama ("Kaydedilsin mi?")
// ---------------------------------------------------------------------------

const signature = (user: string, password: string) => user + '\u0000' + password;
let lastSent = '';
const submittedPasswords = new WeakSet<HTMLInputElement>();

function captureNow(source: HTMLElement): void {
  const form = detectForms(scopeOf(source))[0];
  if (!form) return;
  const { username: user, password: current, newPasswords } = form;
  const pw = newPasswords[0] ?? current;
  if (source instanceof HTMLInputElement && source.type !== 'submit' && source.type !== 'button'
      && source !== user && source !== pw && !newPasswords.includes(source)) return;
  if (pw && (!pw.value || newPasswords.some((el) => el.value !== pw.value))) return;
  const username = user?.value.trim() ?? '';
  const password = pw?.value ?? '';
  if (!pw && !username) return;
  if (pw) submittedPasswords.add(pw);
  const sig = signature(username, password);
  if (sig === lastSent) return;
  lastSent = sig;
  void chrome.runtime.sendMessage({ type: 'content:capture', payload: { username, password } }).catch(() => undefined);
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

let checking = false;
let recheck: 'fields' | 'pending' | null = null;
let cardField: HTMLInputElement | null = null;

// ---------------------------------------------------------------------------
// 2FA (tek kullanımlık kod) alanları
// ---------------------------------------------------------------------------

function fillOtp(code: string, submit: boolean): boolean {
  const fields = targets().otp;
  if (!fields.length || (fields.length > 1 && fields.length !== code.length)) return false;
  if (fields.some((el) => el.maxLength > 1 && el.maxLength < code.length)) return false;
  if (fields.length === 1) {
    setValue(fields[0]!, code);
  } else {
    for (const [i, field] of fields.entries()) {
      if (!usable(field)) return false;
      setValue(field, code[i]!);
    }
  }
  const last = fields[fields.length - 1]!;
  closedOtp.add(fields[0]!);
  if (submit) submitAfterFill(last);
  return true;
}

const closedOtp = new WeakSet<HTMLInputElement>();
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
  if (host && currentMode === mode) {
    cardField = at ?? null;
    if (mode !== 'generate' || !at) return;
    anchor = at;
    positionAnchored();
    return;
  }
  if (mode === 'fill' && fillClosed) return;
  removeCard();
  currentMode = mode;
  cardField = at ?? null;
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
  anchor = mode === 'generate' ? (at ?? null) : null;
  positionAnchored();
}

function removeCard(): void {
  anchor = null;
  cardField = null;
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

function cardTargets() {
  const { login, otp, generate, focus } = targets();
  const submitted = login?.password && login.password.value && submittedPasswords.has(login.password);
  const canFill = !submitted && !fillClosed && !awaitingPassword && filledStage !== 'password'
    && (filledStage !== 'username' || login?.password);
  const codeField = otp[0];
  const fitsTotp = otp.length === 1 ? codeField!.maxLength < 0 || codeField!.maxLength >= 6 : otp.length >= 6;
  return {
    fill: canFill && login ? loginField(login) : null,
    otp: codeField && fitsTotp && !closedOtp.has(codeField) ? codeField : null,
    generate: !generateClosed && generate.length ? focus : null,
  };
}

function protectedCard(): boolean {
  return currentMode === 'passkey' || (currentMode === 'save' && document.activeElement === host);
}

async function check(includePending = false): Promise<void> {
  if (protectedCard()) return;
  if (checking) {
    if (includePending) recheck = 'pending';
    else recheck ??= 'fields';
    return;
  }
  checking = true;
  try {
    const fields = cardTargets();
    // A pending save can survive navigation, even on a page without inputs.
    if (currentMode === 'save' && !fields.otp) return;
    if (!includePending && currentMode && currentMode !== 'save' && currentMode !== 'passkey'
        && cardField && fields[currentMode] === cardField) return;
    if (!includePending && currentMode !== 'otp' && !fields.fill && !fields.generate && !fields.otp) {
      if (cardField) removeCard();
      return;
    }
    const res = (await chrome.runtime.sendMessage({
      type: 'inline:check',
      payload: { otp: !!fields.otp, ...(fields.generate ? { newPassword: true } : {}) },
    })) as { ok: boolean; data?: { mode: CardMode | null } } | undefined;
    if (recheck || protectedCard()) return;
    const mode = res?.ok ? res.data?.mode : null;
    if (mode === 'save') showCard(mode);
    else if (mode && mode !== 'passkey' && fields[mode] && fields[mode] === cardTargets()[mode]) {
      showCard(mode, fields[mode]);
    } else if (cardField) removeCard();
  } catch {
    // Eklenti güncellendi/yeniden yüklendi: sessizce yoksay
  } finally {
    checking = false;
    if (recheck) {
      const pending = recheck === 'pending';
      recheck = null;
      void check(includePending || pending);
    }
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
        if (res.filled) filledStage = res.password ? 'password' : 'username';
        if (res.filled && !res.password && msg.password) waitForPasswordField();
      } catch {
        res = { filled: false, password: false };
      }
      sendResponse(res);
    } else if (msg?.type === 'op:fill-otp') {
      let filled = false;
      try {
        filled = fillOtp(msg.code, msg.submit);
      } catch {
        filled = false;
      }
      sendResponse({ filled });
    } else if (msg?.type === 'op:fill-new-password') {
      let filled = false;
      try {
        const fields = targets().generate;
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
      if (currentMode === 'otp' && cardField) closedOtp.add(cardField);
      if (currentMode === 'generate') generateClosed = true;
      // Kullanıcı kapattıysa bu sayfada tekrar gösterme; doldurma bittiyse (ör. Google'da
      // e-posta adımı) sonraki adımda şifre alanı belirince kart yeniden çıkabilir.
      if (currentMode === 'fill' && !msg.done) fillClosed = true;
      const previous = currentMode;
      removeCard();
      if (previous === 'otp' || previous === 'passkey' || previous === 'fill' || previous === 'save') {
        void check(previous === 'otp' || previous === 'passkey');
      }
      sendResponse({ ok: true });
    } else if (msg?.type === 'op:inline-show') {
      if (msg.mode === 'save') {
        // Keep the pending save in the background until the challenge finishes.
        if (currentMode !== 'otp' && currentMode !== 'passkey') void check(true);
      } else if (msg.mode === 'fill') {
        const target = targets().login;
        if (target) showCard('fill', loginField(target), msg.side);
      } else showCard(msg.mode, null, msg.side);
      sendResponse({ ok: true });
    }
    return false;
  });

  document.addEventListener('focusin', (e) => {
    if (!writing && e.target instanceof HTMLInputElement) void check();
  }, true);
  // Kartın dışına tıklanınca öneriyi gizle (bu sayfada yeniden odaklanınca tekrar açılır)
  document.addEventListener(
    'mousedown',
    (e) => {
      if (currentMode === 'generate' && host && e.target !== host && e.target !== anchor) removeCard();
    },
    true,
  );

  // Native submit fires only after browser validation. JS-only flows have no submit event.
  document.addEventListener('submit', (e) => {
    if (e.target instanceof HTMLFormElement && (!e.submitter || !IGNORE_ACTION.test(buttonText(e.submitter)))) {
      captureNow(e.target);
    }
  }, true);
  document.addEventListener('click', (e) => {
    const btn = e.target instanceof Element
      ? e.target.closest<HTMLElement>('button, input[type="submit"], input[type="button"], [role="button"]') : null;
    if (!btn || ((btn instanceof HTMLButtonElement || btn instanceof HTMLInputElement) && btn.form && btn.type === 'submit')) return;
    const text = buttonText(btn);
    if (isAction(text) && !IGNORE_ACTION.test(text)) captureNow(btn);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.target.form && !e.isComposing) captureNow(e.target);
  }, true);

  void (targets().login?.password ? requestFollowup() : Promise.resolve()).then(() => check(true));
  // Re-evaluate SPA steps even while a card is visible. Ignore changes to our own iframe host.
  let t: ReturnType<typeof setTimeout> | undefined;
  new MutationObserver((records) => {
    if (records.every((r) => r.target === host || (r.target === document.documentElement && r.addedNodes[0] === host))) return;
    clearTimeout(t);
    t = setTimeout(() => void check(), 250);
  }).observe(document.documentElement, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['hidden', 'aria-hidden', 'inert', 'class', 'style', 'disabled', 'readonly', 'type', 'autocomplete'],
  });
}
