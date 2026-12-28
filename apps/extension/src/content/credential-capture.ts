/**
 * CredentialCaptureManager: reads what a submitted form holds, hands it to the background once,
 * and then watches the page until it is clear whether the sign-in worked.
 *
 * The page's own values are the only thing read here. After they are sent, only a salted
 * fingerprint is kept, to recognise the same submission reported twice.
 */

import { evaluateOutcome } from '../shared/login-outcome';
import type { FormKind } from '../shared/messages';
import { queryDeep, scopeOf, visible } from './dom-query';
import { isPassword } from './field-classifier';
import type { Fields } from './form-classifier';
import { ERROR_TEXT, normalize, SUCCESS_TEXT } from './vocabulary';

export interface Snapshot {
  readonly kind: FormKind;
  readonly username: string;
  readonly password: string;
  readonly currentPassword: string;
  /** The password field that was sent, to see whether its form goes away. */
  readonly field: HTMLInputElement | null;
}

const TICK_MS = 250;
const WATCH_MS = 60_000;
/** How long the form must stay away before that counts. */
const HOLD_MS = 500;
const SETTLE_MS = 1500;

const seed = crypto.getRandomValues(new Uint32Array(2));
/** Not reversible and useless outside this document: only for comparing two submissions. */
function fingerprint(username: string, password: string): string {
  let a = seed[0]!;
  let b = seed[1]!;
  for (const c of `${username}\u0000${password}`) {
    const n = c.codePointAt(0)!;
    a = Math.imul(a ^ n, 2654435761);
    b = Math.imul(b ^ n, 1597334677);
  }
  return `${a >>> 0}.${b >>> 0}`;
}

const MESSAGES = [
  '[role="alert"]', '[role="status"]', '[aria-live="assertive"]', '[aria-live="polite"]', '[class*="error" i]', '[class*="invalid" i]',
  '[class*="alert" i]', '[class*="success" i]', '[class*="toast" i]', '[class*="message" i]', '[id*="error" i]', '[data-testid*="error" i]',
].join(',');

export interface PageMessages {
  readonly errors: ReadonlySet<string>;
  readonly successes: ReadonlySet<string>;
}

/** Visible error and success messages, by their text. */
export function pageMessages(): PageMessages {
  const errors = new Set<string>();
  const successes = new Set<string>();
  for (const el of queryDeep<HTMLElement>(document, MESSAGES).slice(0, 200)) {
    if (el instanceof HTMLInputElement) continue;
    const text = normalize((el.textContent ?? '').slice(0, 400));
    if (!text || text.length > 300 || !visible(el)) continue;
    if (ERROR_TEXT.test(text)) errors.add(text);
    else if (SUCCESS_TEXT.test(text)) successes.add(text);
  }
  return { errors, successes };
}

const isNew = (now: ReadonlySet<string>, before: ReadonlySet<string>): boolean => [...now].some((t) => !before.has(t));

export interface CaptureHost {
  detect(scope?: HTMLElement): Fields[];
  send(type: 'content:capture' | 'content:outcome', payload: unknown): void;
}

export class CredentialCaptureManager {
  readonly #host: CaptureHost;
  #last = '';
  /** Password fields that were sent: the fill card is not offered on them again. */
  readonly submitted = new WeakSet<HTMLInputElement>();
  #timer: ReturnType<typeof setInterval> | undefined;

  constructor(host: CaptureHost) {
    this.#host = host;
  }

  markKnown(username: string, password: string): void {
    this.#last = fingerprint(username, password);
  }

  /** The vault was locked, or this page is done. */
  reset(): void {
    this.#last = '';
    clearInterval(this.#timer);
  }

  /** What the form around `source` would send; null when it is not a credential form or not complete. */
  read(source: HTMLElement): Snapshot | null {
    const form = this.#host.detect(scopeOf(source))[0];
    if (!form) return null;
    const { username: user, password: current, newPasswords } = form;
    const pw = newPasswords[0] ?? current;
    if (source instanceof HTMLInputElement && !['submit', 'button', 'image'].includes(source.type)
        && source !== user && source !== pw && !newPasswords.includes(source)) return null;
    if (pw && (!pw.value || newPasswords.some((el) => el.value !== pw.value))) return null;
    const username = user?.value.trim() ?? '';
    if (!pw && !username) return null;
    return { kind: form.kind, username, password: pw?.value ?? '', currentPassword: form.currentPassword?.value ?? '', field: pw };
  }

  /** Sends a submission to the background. Reporting the same one again does nothing. */
  submit(s: Snapshot): void {
    if (s.field) this.submitted.add(s.field);
    const sig = fingerprint(s.username, s.password);
    if (sig === this.#last) return;
    this.#last = sig;
    this.#host.send('content:capture', {
      username: s.username,
      password: s.password,
      kind: s.kind,
      ...(s.currentPassword ? { currentPassword: s.currentPassword } : {}),
    });
    if (s.password) this.watch(s.kind, s.field);
  }

  /**
   * Follows the page until the submission is judged.
   * @param field the submitted password field; null when an earlier document submitted it
   */
  watch(kind: FormKind, field: HTMLInputElement | null): void {
    clearInterval(this.#timer);
    const start = Date.now();
    const href = location.href;
    const before = pageMessages();
    const credentials = field ? [...this.#host.detect(scopeOf(field))[0]?.fields ?? []].map((f) => f.el) : [];
    const wasInvalid = credentials.some((el) => el.getAttribute('aria-invalid') === 'true');
    let picture = '';
    let since = start;
    this.#timer = setInterval(() => {
      const now = Date.now();
      if (now - start > WATCH_MS) return clearInterval(this.#timer);
      const forms = this.#host.detect();
      const messages = pageMessages();
      const formGone = !(field && visible(field)) && !forms.some((f) => f.kind === kind && (f.password ?? f.newPasswords[0]));
      const state = {
        kind,
        formGone,
        movedOn: !field || location.href !== href,
        navigated: false,
        error: isNew(messages.errors, before.errors) || (!wasInvalid && credentials.some((el) => el.isConnected && el.getAttribute('aria-invalid') === 'true')),
        success: isNew(messages.successes, before.successes),
        challenge: forms.some((f) => f.otpGroups.length > 0),
        cleared: !!field && !formGone && field.isConnected && !field.value,
      };
      const next = JSON.stringify(state);
      if (next !== picture) {
        picture = next;
        since = now;
      }
      // An error is final at once; anything else must hold for a moment (spinners, re-rendering)
      if (!state.error && now - since < HOLD_MS) return;
      const verdict = evaluateOutcome({ ...state, settled: now - since >= SETTLE_MS });
      if (verdict === 'pending') return;
      clearInterval(this.#timer);
      // The same password may be right on the next try (a captcha was wrong): allow it to be sent again
      if (verdict === 'failure') {
        this.#last = '';
        if (field) this.submitted.delete(field);
      }
      this.#host.send('content:outcome', { verdict });
    }, TICK_MS);
  }

  /** Does the page hold a password somebody typed? Cheap check before reading a whole form. */
  static hasPassword(inputs: Iterable<HTMLInputElement>): boolean {
    for (const el of inputs) if (isPassword(el) && el.value) return true;
    return false;
  }
}
