/**
 * AutofillEngine: finds the fields a command is meant for and writes to them the way a person
 * would, so that React, Vue, Angular and Svelte notice. It only ever writes to visible, editable
 * fields, and never replaces what the user typed unless the user picked the account to replace it.
 */

import type { FillCommand, FillNewPasswordCommand, FillOtpCommand, FillPlan, FillResult } from '../shared/messages';
import { buttons, buttonText, deepActiveElement, follows, scopeOf } from './dom-query';
import { classifyField, fieldNames, tokens, usable } from './field-classifier';
import { detectForms, loginField, type Fields, type InputSource } from './form-classifier';
import { IGNORE_ACTION, NOT_SUBMIT, SUBMIT_TEXT } from './vocabulary';

const NO_CONTEXT = { login: false, signup: false, challenge: false, payment: false };
const NOTHING: FillResult = { filled: false, password: false };
const MAX_CUSTOM = 30;

export interface Targets {
  /** The sign-in form in question, unless the focus is on something else. */
  readonly login: Fields | null;
  readonly otp: HTMLInputElement[];
  /** The new-password fields of the focused form. */
  readonly generate: HTMLInputElement[];
  readonly focus: HTMLInputElement | null;
}

export interface EngineHost {
  readonly source: InputSource;
  /** The field our card belongs to, while the focus is inside that card. */
  cardField(active: Element | null): HTMLInputElement | null;
  /** The password was already filled on this page: a code step may follow. */
  passwordFilled(): boolean;
  /** These values come from the vault: do not offer to save them. */
  markKnown(username: string, password: string): void;
}

export class AutofillEngine {
  readonly #host: EngineHost;
  #writing = false;
  /** Fields whose current value was typed by the user. */
  readonly #typed = new WeakSet<HTMLInputElement>();
  /** The fields offered in the last plan, by index. */
  #planned: HTMLInputElement[] = [];

  constructor(host: EngineHost) {
    this.#host = host;
  }

  /** True while we write, so that our own events are not taken for the user's. */
  get writing(): boolean {
    return this.#writing;
  }

  noteInput(el: HTMLInputElement): void {
    if (this.#writing) return;
    if (el.value) this.#typed.add(el);
    else this.#typed.delete(el);
  }

  detect(scope?: HTMLElement): Fields[] {
    return detectForms(scope, this.#host.source);
  }

  targets(): Targets {
    const active = deepActiveElement();
    const selected = active instanceof HTMLInputElement ? active : this.#host.cardField(active);
    const focus = selected && usable(selected) ? selected : null;
    const forms = this.detect(focus ? scopeOf(focus) : undefined);
    const login = forms.find((f) => f.password) ?? forms.find(loginField);
    // Multiple independent challenges can share one scope. Never guess between them.
    const groups = focus || !login ? forms.flatMap((f) => f.otpGroups) : login.otpGroups;
    const otp = focus
      ? groups.find((group) => group.includes(focus))
      : groups.length === 1 && (!login || this.#host.passwordFilled()) ? groups[0] : null;
    const generate = forms.find((f) => focus && f.newPasswords.includes(focus))?.newPasswords ?? [];
    return {
      login: login && (!focus || focus === login.password || focus === login.username) ? login : null,
      otp: otp ?? [],
      generate,
      focus,
    };
  }

  // --- What to ask for -------------------------------------------------------

  plan(): FillPlan {
    const form = this.targets().login;
    this.#planned = [];
    if (!form) return { username: null, password: false, custom: [] };
    const taken = new Set<HTMLInputElement | null>([form.username, form.password, ...form.newPasswords, ...form.otpGroups.flat()]);
    this.#planned = form.fields.map((f) => f.el).filter((el) => !taken.has(el) && !el.value && el.maxLength !== 1).slice(0, MAX_CUSTOM);
    return {
      username: form.username ? (this.#wantsEmail(form.username) ? 'email' : 'username') : null,
      password: form.password?.type === 'password',
      custom: this.#planned.map(fieldNames),
    };
  }

  /** Does the field ask for an e-mail address rather than any account name? */
  #wantsEmail(el: HTMLInputElement): boolean {
    if (el.type === 'email' || tokens(el).includes('email')) return true;
    if (tokens(el).includes('username')) return /mail|posta/i.test(`${el.name} ${el.id} ${el.placeholder}`);
    return classifyField(el, NO_CONTEXT).type === 'email';
  }

  // --- Writing -----------------------------------------------------------------

  /** Native setter (past React's value tracking) plus the events a keystroke would cause. */
  #write(el: HTMLInputElement, value: string): void {
    this.#writing = true;
    try {
      el.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      if (setter) setter.call(el, value);
      else el.value = value;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText' }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.blur();
      this.#typed.delete(el);
    } finally {
      this.#writing = false;
    }
  }

  #mayWrite(el: HTMLInputElement, value: string, overwrite: boolean): boolean {
    return overwrite || !el.value || el.value === value || !this.#typed.has(el);
  }

  fill(cmd: Omit<FillCommand, 'type' | 'origin'>): FillResult {
    const { username, password, submit = false, overwrite = false, custom = [] } = cmd;
    const form = this.targets().login;
    if (!form) return NOTHING;
    const pw = form.password;
    const user = username ? form.username : null;
    if (pw && password && (pw.type !== 'password' || !this.#mayWrite(pw, password, overwrite))) return NOTHING;
    if (user && !this.#mayWrite(user, username, overwrite)) return NOTHING;

    let filled = false;
    if (user) {
      this.#write(user, username);
      filled = true;
    }
    for (const { index, value } of custom) {
      const el = this.#planned[index];
      if (!el || el === pw || el === user || el.value || !usable(el) || scopeOf(el) !== form.scope) continue;
      this.#write(el, value);
      filled = true;
    }
    this.#planned = [];
    if (pw && password) {
      // The page ran its own handlers since the check above
      if (pw.type !== 'password' || !usable(pw) || scopeOf(pw) !== form.scope) return { filled, password: false };
      this.#write(pw, password);
      this.#host.markKnown(form.username?.value.trim() ?? '', password);
      if (submit && !form.otpGroups.length) this.#submitAfterFill(pw);
      return { filled: true, password: true };
    }
    if (filled && user) {
      this.#host.markKnown(username, '');
      if (submit) this.#submitAfterFill(user);
    }
    return { filled, password: false };
  }

  /** @returns the first field written to, or null */
  fillOtp({ code, submit }: Pick<FillOtpCommand, 'code' | 'submit'>): HTMLInputElement | null {
    const fields = this.targets().otp;
    if (!fields.length || (fields.length > 1 && fields.length !== code.length)) return null;
    if (fields.some((el) => el.maxLength > 1 && el.maxLength < code.length)) return null;
    if (fields.length === 1) {
      this.#write(fields[0]!, code);
    } else {
      for (const [i, field] of fields.entries()) {
        if (!usable(field)) return null;
        this.#write(field, code[i]!);
      }
    }
    if (submit) this.#submitAfterFill(fields.at(-1)!);
    return fields[0]!;
  }

  fillNewPassword({ password, username }: Pick<FillNewPasswordCommand, 'password' | 'username'>): boolean {
    const { generate, focus } = this.targets();
    if (!generate.length || !focus) return false;
    const user = username ? this.detect(scopeOf(focus)).find((f) => f.newPasswords.includes(focus))?.username : null;
    if (user && username && !user.value) this.#write(user, username);
    for (const el of generate) this.#write(el, password);
    return true;
  }

  // --- Optional: press the button afterwards (a setting, off by default) ----------

  /** "Next" / "Sign in" in the same scope, otherwise its submit button. */
  #submitButton(field: HTMLInputElement): HTMLElement | null {
    const all = buttons(scopeOf(field)).filter(
      (b) => !b.matches(':disabled') && b.getAttribute('aria-disabled') !== 'true'
        && !IGNORE_ACTION.test(buttonText(b)) && !NOT_SUBMIT.test(buttonText(b)),
    );
    const after = all.filter((b) => follows(field, b));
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

  #submitAfterFill(field: HTMLInputElement): void {
    // Framework'lerin (React/Angular) değeri işlemesi için kısa bekleme
    setTimeout(() => {
      if (!usable(field) || !field.value) return;
      const btn = this.#submitButton(field);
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
        field.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, composed: true }));
      }
    }, 250);
  }
}
