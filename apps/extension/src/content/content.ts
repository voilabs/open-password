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
 *  - Şifre yalnızca kullanıcı kartta bir hesap seçtiğinde, background
 *    tarafından bu script'e gönderilir ve doğrudan alana yazılır.
 *  - Yalnızca görünür, etkin alanlar doldurulur (gizli alan tuzaklarına karşı).
 *  - Alt çerçevelerde yalnızca sekmeyle aynı kökene sahip olanlarda çalışır.
 *
 * The parts: DOMObserver keeps the list of fields, FormClassifier (with FieldClassifier) says what
 * they are, AutofillOverlay draws, AutofillEngine writes, SubmissionDetector and
 * CredentialCaptureManager notice sign-ins. This file connects them to the background.
 */

import type { CardMode, ContentCommand, MenuField, MessageMap, MessageType, Response } from '../shared/messages';
import { AutofillEngine, type Targets } from './autofill-engine';
import { AutofillOverlay } from './autofill-overlay';
import { CredentialCaptureManager, pageMessages } from './credential-capture';
import { eventTarget } from './dom-query';
import { DOMObserver, type PageChange } from './dom-observer';
import { loginField, type Fields } from './form-classifier';
import { LoginFlowManager } from './login-flow';
import { SubmissionDetector } from './submission-detector';

declare global {
  interface Window {
    __openPasswordInjected?: boolean;
  }
}

/** After loading, a page gets this long to draw its form or its error before it is judged. */
const ARRIVE_MS = 1000;
const LOAD_LIMIT_MS = 5000;

const isTop = window.top === window;

/** Every frame up to the top has our origin. A foreign frame in between makes access throw. */
function trustedFrame(): boolean {
  try {
    for (let w: Window = window; w !== w.parent; w = w.parent) if (w.parent.location.origin !== location.origin) return false;
    return location.origin !== 'null';
  } catch {
    return false;
  }
}

function start(): void {
  /** Resolves to null when the background refuses, or the extension was updated. */
  const ask = async <K extends MessageType>(type: K, payload: MessageMap[K]['req']): Promise<MessageMap[K]['res'] | null> => {
    try {
      const res = (await chrome.runtime.sendMessage({ type, payload })) as Response<K> | undefined;
      return res?.ok ? res.data : null;
    } catch {
      return null;
    }
  };

  const overlay = new AutofillOverlay({
    isTop,
    relay: (mode, field) => {
      if (mode === 'save' || mode === 'passkey') return;
      void ask('content:show', { mode, ...(field ? { field } : {}) });
    },
    onIcon: (field) => openMenu(field),
  });
  const observer = new DOMObserver(onChange, (node) => overlay.owns(node));
  const engine: AutofillEngine = new AutofillEngine({
    source: observer,
    cardField: (active) => (overlay.holdsFocus(active) ? overlay.field : null),
    passwordFilled: () => flow.stage === 'password',
    markKnown: (username, password) => capture.markKnown(username, password),
  });
  const capture = new CredentialCaptureManager({
    detect: (scope) => engine.detect(scope),
    send: (type, payload) => void ask(type, payload as never),
  });
  const submission = new SubmissionDetector(capture, observer);
  const flow = new LoginFlowManager({
    passwordReady: () => !!engine.targets().login?.password,
    followUp: async () => (await ask('content:followup', {}))?.filled === true,
  });

  // --- Which card belongs on the page now ---------------------------------------

  let fillClosed = false;
  let generateClosed = false;
  const closedOtp = new WeakSet<HTMLInputElement>();
  let checking = false;
  let recheck: 'fields' | 'pending' | null = null;

  type FieldMode = 'fill' | 'otp' | 'generate';

  function cardTargets(): Record<FieldMode, HTMLInputElement | null> {
    const { login, otp, generate, focus }: Targets = engine.targets();
    const submitted = login?.password && login.password.value && capture.submitted.has(login.password);
    const canFill = !submitted && !fillClosed && !flow.waiting && flow.stage !== 'password' && (flow.stage !== 'username' || login?.password);
    const codeField = otp[0];
    const fitsTotp = otp.length === 1 ? codeField!.maxLength < 0 || codeField!.maxLength >= 6 : otp.length >= 6;
    return {
      fill: canFill && login ? loginField(login) : null,
      otp: codeField && fitsTotp && !closedOtp.has(codeField) ? codeField : null,
      generate: !generateClosed && generate.length ? focus : null,
    };
  }

  /** Cards the user is working in, or opened on purpose, stay until they are closed. */
  function protectedCard(): boolean {
    return overlay.mode === 'passkey'
      || (overlay.mode === 'menu' && (overlay.remote || !!overlay.field?.isConnected))
      || (overlay.mode === 'save' && overlay.holdsFocus(document.activeElement));
  }

  async function check(includePending = false): Promise<void> {
    overlay.dropIfDetached();
    if (protectedCard()) return;
    if (checking) {
      if (includePending) recheck = 'pending';
      else recheck ??= 'fields';
      return;
    }
    checking = true;
    try {
      const fields = cardTargets();
      const mode = overlay.mode;
      // A pending save can survive navigation, even on a page without inputs.
      if (mode === 'save' && !fields.otp) return;
      if (!includePending && (mode === 'fill' || mode === 'otp' || mode === 'generate') && overlay.field && fields[mode] === overlay.field) return;
      if (!includePending && mode !== 'otp' && !fields.fill && !fields.generate && !fields.otp) {
        if (overlay.field) overlay.remove();
        return;
      }
      const res = await ask('inline:check', {
        otp: !!fields.otp,
        ...(fields.generate ? { newPassword: true } : {}),
        ...(fields.fill ? { login: true } : {}),
      });
      if (recheck || protectedCard()) return;
      const next = res?.mode ?? null;
      if (next === 'save') {
        if (isTop) overlay.show(next, null);
      } else if (next === 'menu') {
        // The background recognised a look-alike of a site in the vault: warn at the field
        if (fields.fill && fields.fill === cardTargets().fill) overlay.show('menu', fields.fill, { field: 'login' });
      } else if (next && next !== 'passkey' && fields[next] && fields[next] === cardTargets()[next]) {
        overlay.show(next, fields[next]);
      } else if (overlay.field) overlay.remove();
    } finally {
      checking = false;
      if (recheck) {
        const pending = recheck === 'pending';
        recheck = null;
        void check(includePending || pending);
      }
    }
  }

  // --- Icon and menu ----------------------------------------------------------------

  let iconAllowed: boolean | null = null;
  let askingPolicy = false;

  function kindOf(field: HTMLInputElement, forms: Fields[]): MenuField | null {
    for (const f of forms) {
      if (f.newPasswords.includes(field)) return 'new';
      if (f.otpGroups.some((g) => g.includes(field))) return 'otp';
      if (field === f.password || (field === f.username && !f.newPasswords.length)) return 'login';
    }
    return null;
  }

  async function updateIcons(): Promise<void> {
    const forms = engine.detect();
    const fields = forms.flatMap((f) => f.fields.map((x) => x.el)).filter((el) => kindOf(el, forms));
    if (!fields.length) return overlay.setIcons([]);
    if (iconAllowed === null) {
      if (askingPolicy) return;
      askingPolicy = true;
      iconAllowed = (await ask('content:policy', {}))?.icon === true;
      askingPolicy = false;
      return updateIcons();
    }
    overlay.setIcons(iconAllowed ? fields : []);
  }

  function openMenu(field: HTMLInputElement): void {
    const kind = kindOf(field, engine.detect());
    if (!kind) return;
    if (overlay.mode === 'menu' && overlay.field === field) return overlay.remove();
    field.focus();
    overlay.show('menu', field, { field: kind });
  }

  // --- Commands from the background ---------------------------------------------------

  function onCommand(msg: ContentCommand): unknown {
    // Values meant for another origin: the tab navigated while the command was on its way
    if ('origin' in msg && msg.origin !== location.origin) return { filled: false, password: false };
    switch (msg.type) {
      case 'op:fill-plan':
        return engine.plan();
      case 'op:fill': {
        const res = engine.fill(msg);
        flow.noteFill(res, !!msg.password || msg.awaitPassword === true);
        return res;
      }
      case 'op:fill-otp': {
        const field = engine.fillOtp(msg);
        if (field) closedOtp.add(field);
        return { filled: !!field };
      }
      case 'op:fill-new-password': {
        const filled = engine.fillNewPassword(msg);
        if (filled) generateClosed = true;
        return { filled };
      }
      case 'op:inline-close': {
        const { mode, field, remote } = overlay;
        if (mode === 'otp' && field) closedOtp.add(field);
        if (mode === 'generate') generateClosed = true;
        // Kullanıcı kapattıysa bu sayfada tekrar gösterme; doldurma bittiyse (ör. Google'da
        // e-posta adımı) sonraki adımda şifre alanı belirince kart yeniden çıkabilir.
        if ((mode === 'fill' || mode === 'menu') && !msg.done) fillClosed = true;
        overlay.remove(true);
        if (mode === 'otp' || mode === 'passkey' || mode === 'fill' || mode === 'save') void check(mode === 'otp' || mode === 'passkey');
        return { ok: true, remote };
      }
      case 'op:inline-show':
        showFor(msg.mode, msg);
        return { ok: true };
      case 'op:inline-hide':
        if (overlay.remote) overlay.remove();
        return { ok: true };
      case 'op:inline-verify':
        return { ok: overlay.intact(), remote: overlay.remote };
      case 'op:locked':
        flow.stop();
        capture.reset();
        if (overlay.mode && overlay.mode !== 'passkey') overlay.remove();
        return { ok: true };
    }
  }

  function showFor(mode: CardMode, msg: Extract<ContentCommand, { type: 'op:inline-show' }>): void {
    if (mode === 'save') {
      // Keep the pending save in the background until the challenge finishes.
      if (overlay.mode !== 'otp' && overlay.mode !== 'passkey') void check(true);
    } else if (msg.remote) {
      if (overlay.mode === 'save' || overlay.mode === 'passkey' || overlay.field) return;
      overlay.show(mode, null, { remote: true, ...(msg.field ? { field: msg.field } : {}) });
    } else if (mode === 'fill') {
      // The keyboard shortcut: asked for on purpose, so an earlier "close" does not count
      fillClosed = false;
      const target = engine.targets().login;
      if (target) overlay.show('fill', loginField(target), msg.side ? { side: msg.side } : {});
    } else overlay.show(mode, null, msg.side ? { side: msg.side } : {});
  }

  chrome.runtime.onMessage.addListener((msg: ContentCommand, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || sender.tab || typeof msg?.type !== 'string') return false; // yalnızca background
    let res: unknown;
    try {
      res = onCommand(msg);
    } catch {
      res = { filled: false, password: false };
    }
    sendResponse(res);
    return false;
  });

  // --- Page events ----------------------------------------------------------------------

  function onChange({ route, frameGone }: PageChange): void {
    submission.onChange();
    // Signed out and back at a login form without a page load: start over
    if (route && flow.stage === 'password') flow.stage = null;
    // The sign-in may have happened in a frame that is gone now: the page itself has to be judged
    if (frameGone && isTop) setTimeout(() => void arrive(), ARRIVE_MS);
    void updateIcons();
    void check();
  }

  /** Reports what this document shows, so that a sign-in sent by the previous one can be judged. */
  async function arrive(): Promise<void> {
    const forms = engine.detect();
    const form = forms.find((f) => f.password ?? f.newPasswords[0]);
    const res = await ask('content:arrived', {
      form: form?.kind ?? null,
      error: pageMessages().errors.size > 0,
      challenge: forms.some((f) => f.otpGroups.length > 0),
    });
    if (res?.awaiting) capture.watch(res.awaiting, null);
  }

  document.addEventListener('focusin', (e) => {
    if (!engine.writing && eventTarget(e) instanceof HTMLInputElement) {
      if (iconAllowed === false) iconAllowed = null; // a vault may have been set up since
      void check();
      void updateIcons();
    }
  }, true);
  document.addEventListener('input', (e) => {
    const el = eventTarget(e);
    if (el instanceof HTMLInputElement && e.isTrusted) engine.noteInput(el);
  }, true);
  // Kartın dışına tıklanınca öneriyi gizle (bu sayfada yeniden odaklanınca tekrar açılır)
  document.addEventListener('mousedown', (e) => {
    if ((overlay.mode === 'generate' || overlay.mode === 'menu') && !overlay.contains(e) && eventTarget(e) !== overlay.field) overlay.remove();
  }, true);

  observer.start();
  submission.start();
  void flow.resume().then(() => check(true));
  void updateIcons();

  let arrived = false;
  const onLoaded = (): void => {
    if (arrived) return;
    arrived = true;
    setTimeout(() => void arrive(), ARRIVE_MS);
  };
  if (document.readyState === 'complete') onLoaded();
  else {
    window.addEventListener('load', onLoaded, { once: true });
    setTimeout(onLoaded, LOAD_LIMIT_MS);
  }
}

if (!window.__openPasswordInjected && trustedFrame()) {
  window.__openPasswordInjected = true;
  // A prerendered page is not a tab yet; the background would refuse its messages
  if ((document as Document & { prerendering?: boolean }).prerendering) document.addEventListener('prerenderingchange', start, { once: true });
  else start();
}
