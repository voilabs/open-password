/** A single classification shared by the inline cards, filling and submission. */
export interface Fields {
  scope: HTMLElement;
  username: HTMLInputElement | null;
  password: HTMLInputElement | null;
  newPasswords: HTMLInputElement[];
  otpGroups: HTMLInputElement[][];
}

const BUTTON = 'button, input[type="submit"], input[type="button"], [role="button"]';
export const IGNORE_ACTION = /forgot|unut|google|apple|facebook|microsoft|github|passkey|geçiş anahtarı|show|göster|back|geri|cancel|iptal|delete|sil\b/i;
const LOGIN = /\b(?:log ?in|sign ?in|anmelden|connexion|iniciar sesión)\b|giriş|oturum aç/;
const NEXT = /\b(?:next|continue|weiter|suivant|siguiente|devam|ileri|sonraki)\b/;
const SIGNUP = /sign ?up|register|registration|kaydol|kayıt ol|üye ol|create (?:an |your )?account|hesap oluştur|hesabı oluştur|join|get started|başla|yeni şifre|şifre belirle|şifre oluştur|(?:set|change|reset) password|şifreyi değiştir/;
const OTHER = /subscribe|newsletter|abone|bülten|search|\bara(?:ma)?\b|contact|iletişim|comment|yorum|send|gönder|checkout|payment|ödeme|coupon|kupon|save|kaydet|update|güncelle|profile|profil|settings|ayarlar|delete|remove|sil\b|unsubscribe|forgot|unuttum|reset|sıfırla/;
const NON_CREDENTIAL = /captcha|coupon|promo|kupon|indirim|discount|referral|davet|gift card|posta kod|postal|zip ?code|cvv|cvc|card (?:number|code|security)|kart (?:numara|güvenlik)|recovery|backup code|kurtarma|yedek kod|api ?key|api ?token|access ?token|secret ?key|private ?key|passphrase|\bpin\b/;
const OTP = /(?:^|[^a-z])(?:totp|otp|2fa|mfa)(?:$|[^a-z])|(?:totp|otp|2fa|mfa)code|one ?time (?:code|password|passcode)|(?:two|2) (?:factor|step)|authenticator|(?:auth|authentication|verification|login|security) ?code|(?:doğrulama|dogrulama|tek kullanımlık|güvenlik) (?:kod|şifre)|iki (?:adımlı|aşamalı)/;
const OTP_SETTING = /\b(?:label|secret|seed|uri|issuer|device name|authenticator name|otp name|totp name)\b/;
const VERIFY = /verify|doğrula|dogrula|confirm code/;
const DELIVERY_CODE = /\b(?:sms|e ?mail|e ?posta|phone|telefon) (?:verification |doğrulama )?(?:otp|code|kod)|(?:sent|gönderilen) (?:to |by |via )?(?:your )?(?:e ?mail|phone|sms)/;
const PAYMENT = /checkout|payment|credit card|ödeme|kredi kart/;
const NEW = /\b(?:new|confirm|repeat|retype|register|signup|create|yeni|tekrar|kayit|kayıt)\b|newpass|confirmpass|passwordconfirm|password2|şifre onay/;
const OLD = /\b(?:old|current|existing|eski|mevcut)\b|oldpass|currentpass/;
const CONFIRM = /confirm|repeat|retype|tekrar|onay|password2/;

function normalize(text: string): string {
  return text.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/İ/g, 'i').toLowerCase().replace(/[\s_-]+/g, ' ').trim();
}

function tokens(el: HTMLInputElement): string[] {
  return (el.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/);
}

function hints(el: HTMLInputElement): string {
  const labels = Array.from(el.labels ?? [], (label) => label.textContent).join(' ');
  const labelledBy = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/)
    .map((id) => id && document.getElementById(id)?.textContent).join(' ');
  return normalize([el.name, el.id, el.placeholder, el.getAttribute('aria-label'), labels, labelledBy].join(' '));
}

function visible(el: HTMLElement): boolean {
  if (!el.isConnected || el.closest('[aria-hidden="true"], [hidden], [inert]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 4 || r.height <= 4 || r.right < 0 || r.bottom < 0) return false;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) < 0.1) return false;
  }
  return true;
}

export function usable(el: HTMLInputElement): boolean {
  return !el.disabled && !el.matches(':disabled') && !el.readOnly && el.getAttribute('aria-disabled') !== 'true'
    && !(el.type === 'password' && /hidden/i.test(el.name)) && visible(el);
}

/** Respect form="…" and keep independent form-less widgets separate. */
export function scopeOf(el: HTMLElement): HTMLElement {
  if (el instanceof HTMLFormElement) return el;
  if ((el instanceof HTMLInputElement || el instanceof HTMLButtonElement) && el.form) return el.form;
  const scope = el.closest<HTMLElement>('form, [role="form"], [role="dialog"], dialog, main, section, article') ?? document.body;
  if (scope.matches('form, [role="form"]')) return scope;
  for (let parent = el.parentElement; parent && parent !== scope; parent = parent.parentElement) {
    if (parent.querySelector('input') && parent.querySelector(BUTTON)) return parent;
  }
  return scope;
}

export function buttons(scope: HTMLElement): HTMLElement[] {
  const candidates = scope instanceof HTMLFormElement
    ? [...scope.elements, ...scope.querySelectorAll('[role="button"]')]
    : [...scope.querySelectorAll(BUTTON)];
  return candidates.filter((el): el is HTMLElement =>
    el instanceof HTMLElement && el.matches(BUTTON) && scopeOf(el) === scope && visible(el));
}

export function buttonText(el: HTMLElement): string {
  return normalize(el.textContent?.trim() || (el as HTMLInputElement).value || el.getAttribute('aria-label') || '');
}

export function isAction(text: string): boolean {
  return LOGIN.test(text) || NEXT.test(text) || SIGNUP.test(text) || text === 'submit';
}

function usernameScore(el: HTMLInputElement, hint: string): number {
  if (!['email', 'text', 'tel'].includes(el.type) || el.closest('[role="search"]')) return 0;
  const ac = tokens(el);
  if (ac.includes('username')) return 6;
  if (ac.includes('email') || el.type === 'email') return 5;
  if (/\b(?:user ?(?:name|id)?|login|e ?mail|e ?posta|mail|account|uid|identifier|phone|tel|telefon|kullanıcı|kullanici)\b/.test(hint)) return 4;
  return 0;
}

function classify(scope: HTMLElement, inputs: HTMLInputElement[]): Fields {
  const result: Fields = { scope, username: null, password: null, newPasswords: [], otpGroups: [] };
  const meta = normalize([scope.id, scope.className, scope.getAttribute('action'), scope.getAttribute('aria-label')].join(' '));
  // Recovery and registration links often share the sign-in form. When the
  // form has a labelled submit action, use that to identify its purpose.
  const controls = buttons(scope);
  const submits = controls.filter((el) =>
    (el instanceof HTMLButtonElement || el instanceof HTMLInputElement) && el.type === 'submit' && buttonText(el));
  const actions = (submits.length ? submits : controls).map(buttonText);
  const login = actions.some((text) => LOGIN.test(text) && !IGNORE_ACTION.test(text)) || LOGIN.test(meta);
  const signup = SIGNUP.test(meta) || actions.some((text) => SIGNUP.test(text));
  const other = OTHER.test(meta) || actions.some((text) => OTHER.test(text));
  const verify = actions.some((text) => VERIFY.test(text));
  const otpContext = OTP.test(meta) || verify;
  const payment = PAYMENT.test(meta) || inputs.some((el) => tokens(el).some((token) => token.startsWith('cc-')));
  const passwords: HTMLInputElement[] = [];
  const singles: HTMLInputElement[] = [];
  const names = new Map<HTMLInputElement, string>();
  let best = 0;
  let splitHint = false;
  let hasBlockedField = false;
  for (const el of inputs) {
    const ac = tokens(el);
    const hint = hints(el);
    names.set(el, hint);
    if (NON_CREDENTIAL.test(hint) || DELIVERY_CODE.test(hint) || ac.some((t) => /^(cc-|postal-code|address-|street-address)/.test(t))) {
      hasBlockedField = true;
      continue;
    }
    const explicitOtp = ac.includes('one-time-code');
    const otpHint = explicitOtp || OTP.test(hint);
    const numeric = el.inputMode === 'numeric' || el.type === 'number' || /\\d|\[0-9\]/.test(el.pattern);
    if (el.maxLength === 1) {
      singles.push(el);
      splitHint ||= otpHint;
      continue;
    }
    const short = el.maxLength >= 4 && el.maxLength <= 8;
    if (otpHint || (otpContext && (numeric || short) && /\b(?:kod|code|token)\b/.test(hint))) {
      if (!payment && !OTP_SETTING.test(hint) && (el.maxLength < 0 || el.maxLength >= 4)
          && el.type !== 'email' && !ac.includes('username')) result.otpGroups.push([el]);
      continue;
    }
    if (el.type === 'password') {
      if (!((short || numeric) && /\b(?:code|kod|token|passcode)\b/.test(hint))) passwords.push(el);
      continue;
    }
    if (passwords.length || ac.includes('new-password') || ac.includes('current-password')) continue;
    const score = usernameScore(el, hint);
    if (score > best) {
      best = score;
      result.username = el;
    }
  }
  if (singles.length >= 4 && singles.length <= 8) {
    let group = singles[0]!.parentElement;
    while (group && group !== scope && !singles.every((el) => group!.contains(el))) group = group.parentElement;
    const groupHint = normalize([group?.id, group?.className, group?.getAttribute('aria-label'), meta].join(' '));
    const numericChallenge = verify && singles.every((el) => el.inputMode === 'numeric');
    if (!payment && !hasBlockedField && !NON_CREDENTIAL.test(groupHint) && !DELIVERY_CODE.test(groupHint)
        && (splitHint || OTP.test(groupHint) || numericChallenge)) result.otpGroups.push(singles);
  }
  const first = passwords[0];
  if (!first) {
    const explicit = result.username && tokens(result.username).includes('username');
    const nextStep = actions.some((text) => NEXT.test(text)) && (explicit || best >= 5);
    if (signup || (other && !login) || hasBlockedField || result.otpGroups.length || inputs.length > 2 || !(login || nextStep)) {
      result.username = null;
    }
    return result;
  }

  const fresh = passwords.filter((el) => tokens(el).includes('new-password') || NEW.test(names.get(el)!));
  const current = passwords.find((el) => tokens(el).includes('current-password') || OLD.test(names.get(el)!));
  if (!login && !signup && passwords.length === 1 && other && CONFIRM.test(names.get(first)!) && !tokens(first).includes('new-password')) {
    result.username = null;
    return result;
  }
  if (fresh.length || (signup && !login) || passwords.length > 1) {
    const candidates = passwords.filter((el) => el !== current);
    // A signup can mark just the confirmation. On a change form the first field may be the old password.
    const confirmation = candidates[1] && CONFIRM.test(names.get(candidates[1])!);
    if (candidates.length <= 2 && (current || fresh[0] === first || (signup && (!fresh.length || confirmation)))) {
      result.newPasswords = candidates;
    } else {
      result.newPasswords = fresh.filter((el) => el !== current);
    }
    if (!result.newPasswords.length) result.username = null;
    return result;
  }
  if (!login && (other || hasBlockedField || (!current && !result.username))) {
    result.username = null;
    return result;
  }
  result.password = first;
  if (!result.username && login && inputs.length === 2 && inputs[1] === first) {
    const candidate = inputs[0]!;
    if (candidate.type === 'text' && !names.get(candidate) && !candidate.autocomplete && !result.otpGroups.length) {
      result.username = candidate;
    }
  }
  return result;
}

export function detectForms(only?: HTMLElement): Fields[] {
  const groups = new Map<HTMLElement, HTMLInputElement[]>();
  const elements = only instanceof HTMLFormElement ? only.elements : (only ?? document).querySelectorAll('input');
  for (const el of elements) {
    if (!(el instanceof HTMLInputElement) || !['text', 'email', 'tel', 'password', 'number'].includes(el.type)) continue;
    const scope = scopeOf(el);
    // HTMLFormElement.elements already contains only controls owned by that form.
    if (only && !(only instanceof HTMLFormElement) && scope !== only) continue;
    if (!usable(el)) continue;
    const group = groups.get(scope) ?? [];
    group.push(el);
    groups.set(scope, group);
  }
  return Array.from(groups, ([scope, inputs]) => classify(scope, inputs));
}
