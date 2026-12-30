/**
 * FormClassifier: groups inputs into forms (with or without a <form> tag) and decides what each
 * form is for. A single classification is shared by the cards, the icon, filling and capturing.
 */

import type { FormKind } from '../shared/messages';
import { buttons, buttonText, INPUT_TYPES, queryDeep, scopeOf, visible } from './dom-query';
import { classifyField, isPassword, tokens, usable, type FieldInfo, type FormContext } from './field-classifier';
import { CHANGE, CONFIRM, DELIVERY_CODE, IGNORE_ACTION, LOGIN, NEW, NEXT, NON_CREDENTIAL, normalize, OLD, OTHER, OTP, PASSWORDLESS, PAYMENT, RESET, SIGNUP, VERIFY } from './vocabulary';

export interface Fields {
  scope: HTMLElement;
  kind: FormKind;
  /** 0–100: how sure the kind is. */
  confidence: number;
  username: HTMLInputElement | null;
  /** The password a saved login fills. Null on forms that choose a new one. */
  password: HTMLInputElement | null;
  /** The old password on a change form: read when capturing, never filled. */
  currentPassword: HTMLInputElement | null;
  /** The new password and its confirmation. */
  newPasswords: HTMLInputElement[];
  otpGroups: HTMLInputElement[][];
  /** Every visible input of the form with its final classification. */
  fields: FieldInfo[];
}

export function isAction(text: string): boolean {
  return LOGIN.test(text) || NEXT.test(text) || SIGNUP.test(text) || CHANGE.test(text) || RESET.test(text) || PASSWORDLESS.test(text) || text === 'submit';
}

/** The field a login card or icon belongs to. */
export function loginField(form: Fields): HTMLInputElement | null {
  return form.newPasswords.length ? null : form.password ?? form.username;
}

function headings(scope: HTMLElement): string {
  return queryDeep<HTMLElement>(scope, 'h1, h2, h3, legend, [role="heading"]').slice(0, 4)
    .map((el) => (visible(el) ? el.textContent ?? '' : '')).join(' ').slice(0, 300);
}

function classifyForm(scope: HTMLElement, inputs: HTMLInputElement[], cached: boolean): Fields {
  const result: Fields = {
    scope, kind: 'unknown', confidence: 0, username: null, password: null, currentPassword: null, newPasswords: [], otpGroups: [], fields: [],
  };
  const meta = normalize([scope.id, scope.getAttribute('class'), scope.getAttribute('action'), scope.getAttribute('aria-label')].join(' '));
  // Recovery and registration links often share the sign-in form. When the
  // form has a labelled submit action, use that to identify its purpose.
  const controls = buttons(scope);
  const submits = controls.filter((el) =>
    (el instanceof HTMLButtonElement || el instanceof HTMLInputElement) && el.type === 'submit' && buttonText(el));
  const actions = (submits.length ? submits : controls).map(buttonText);
  const says = (words: RegExp): boolean => words.test(meta) || actions.some((text) => words.test(text));

  let login = actions.some((text) => LOGIN.test(text) && !IGNORE_ACTION.test(text)) || LOGIN.test(meta);
  let reset = says(RESET);
  let change = says(CHANGE);
  let register = says(SIGNUP);
  // "Next" with "Create account" beside it is a sign-in step that links to registration, unless the title says otherwise
  const proceeds = actions.some((text) => (NEXT.test(text) || LOGIN.test(text)) && !SIGNUP.test(text) && !IGNORE_ACTION.test(text));
  if (register && !login && proceeds && !SIGNUP.test(meta)) {
    const title = normalize(headings(scope));
    login = LOGIN.test(title);
    register = !login && (SIGNUP.test(title) || inputs.some(isPassword));
  }
  // A button that only says "Continue" leaves the purpose to the title above it
  if (!login && !reset && !change && !register) {
    const title = normalize(headings(scope));
    reset = RESET.test(title);
    change = CHANGE.test(title);
    register = SIGNUP.test(title);
    login = !reset && !change && !register && LOGIN.test(title);
  }
  const signup = register || change || reset;
  const passwordless = actions.some((text) => PASSWORDLESS.test(text));
  // "Forgot e-mail?" next to the button that goes on is only a helper
  const other = !passwordless && (OTHER.test(meta) || actions.some((text) => OTHER.test(text) && !(proceeds && IGNORE_ACTION.test(text))));
  const verify = actions.some((text) => VERIFY.test(text));
  const payment = PAYMENT.test(meta) || inputs.some((el) => tokens(el).some((token) => token.startsWith('cc-')));
  const context: FormContext = { login, signup, challenge: OTP.test(meta) || verify, payment };

  const infos = inputs.map((el) => classifyField(el, context, cached));
  const byEl = new Map(infos.map((info) => [info.el, info]));
  const hintOf = (el: HTMLInputElement): string => byEl.get(el)!.hint;
  const foreign = infos.some((info) => info.foreign);

  const done = (kind: FormKind, ...key: Array<HTMLInputElement | null>): Fields => {
    const scores = key.filter((el): el is HTMLInputElement => !!el).map((el) => byEl.get(el)?.confidence ?? 0);
    const base = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    const purpose = kind === 'login' || kind === 'username-step' ? login : kind === 'otp' ? context.challenge : kind === 'passwordless' ? passwordless : signup;
    result.kind = kind;
    result.confidence = Math.min(100, Math.round(base + (100 - base) * (purpose ? 0.5 : 0)));
    result.fields = [...byEl.values()];
    return result;
  };
  const settle = (el: HTMLInputElement, type: FieldInfo['type'], floor: number, signal: string): void => {
    const info = byEl.get(el)!;
    byEl.set(el, { ...info, type, confidence: info.type === type ? Math.max(info.confidence, floor) : floor, signals: [...info.signals, signal] });
  };

  // One-time codes: a single field, or 4–8 boxes with one character each
  const passwords: HTMLInputElement[] = [];
  let best = 0;
  for (const info of infos) {
    if (info.type === 'otp') result.otpGroups.push([info.el]);
    else if (info.foreign || info.single || info.otpHint) continue;
    else if (isPassword(info.el) && info.type !== 'unknown') passwords.push(info.el);
    else if (!passwords.length && (info.type === 'username' || info.type === 'email' || info.type === 'phone') && info.confidence > best) {
      best = info.confidence;
      result.username = info.el;
    }
  }
  const boxes = infos.filter((info) => info.single && !info.foreign);
  if (boxes.length >= 4 && boxes.length <= 8) {
    let group = boxes[0]!.el.parentElement;
    while (group && group !== scope && !boxes.every((b) => group!.contains(b.el))) group = group.parentElement;
    const groupHint = normalize([group?.id, group?.getAttribute('class'), group?.getAttribute('aria-label'), meta].join(' '));
    const numericChallenge = verify && boxes.every((b) => b.el.inputMode === 'numeric');
    if (!payment && !foreign && !NON_CREDENTIAL.test(groupHint) && !DELIVERY_CODE.test(groupHint)
        && (boxes.some((b) => b.otpHint) || OTP.test(groupHint) || numericChallenge)) {
      result.otpGroups.push(boxes.map((b) => b.el));
      for (const b of boxes) settle(b.el, 'otp', 80, 'split code');
    }
  }

  const first = passwords[0];
  if (!first) {
    const user = result.username;
    const type = user && byEl.get(user)!.type;
    // A lone "username" is enough on a page whose title, maybe outside the form, speaks of signing in
    const explicit = !!user && (user.type === 'email' || tokens(user).some((t) => t === 'username' || t === 'email')
      || (type === 'username' && inputs.length === 1 && LOGIN.test(normalize(headings(document.body)))));
    const nextStep = explicit && type !== 'phone' && actions.some((text) => NEXT.test(text));
    if (signup || (other && !login) || foreign || result.otpGroups.length || inputs.length > 2 || !(login || nextStep || passwordless)) {
      result.username = null;
    }
    if (result.otpGroups.length) return done('otp', result.otpGroups[0]![0]!);
    if (!result.username) return done('unknown');
    return done(passwordless ? 'passwordless' : 'username-step', result.username);
  }

  const fresh = passwords.filter((el) => tokens(el).includes('new-password') || NEW.test(hintOf(el)));
  const current = passwords.find((el) => tokens(el).includes('current-password') || OLD.test(hintOf(el)));
  if (!login && !signup && passwords.length === 1 && other && CONFIRM.test(hintOf(first)) && !tokens(first).includes('new-password')) {
    // "Type your password to delete the account": nothing to fill, nothing to learn
    result.username = null;
    return done('unknown');
  }
  if (fresh.length || (signup && !login) || passwords.length > 1) {
    const candidates = passwords.filter((el) => el !== current);
    // A signup can mark just the confirmation. On a change form the first field may be the old password.
    const confirmation = candidates[1] && CONFIRM.test(hintOf(candidates[1]));
    if (candidates.length <= 2 && (current || fresh[0] === first || (signup && (!fresh.length || confirmation)))) {
      result.newPasswords = candidates;
    } else if (change && !current && !fresh.length && candidates.length === 3) {
      // Three passwords without any names on a change form: old, new, new again
      result.newPasswords = candidates.slice(1);
    } else {
      result.newPasswords = fresh.filter((el) => el !== current);
    }
    if (!result.newPasswords.length) {
      result.username = null;
      return done('unknown');
    }
    // An unmarked password in front of the new ones is the old one
    const before = passwords.slice(0, passwords.indexOf(result.newPasswords[0]!)).at(-1);
    result.currentPassword = current ?? before ?? null;
    if (result.currentPassword) settle(result.currentPassword, 'current-password', 75, 'position:before new password');
    result.newPasswords.forEach((el, i) => settle(el, i ? 'confirm-password' : 'new-password', 75, i ? 'position:after new password' : 'form:new password'));
    const kind = result.currentPassword ? 'change-password' : reset ? 'reset-password' : change && !result.username ? 'change-password' : 'signup';
    return done(kind, result.newPasswords[0]!);
  }
  if (!login && (other || foreign || (!current && !result.username))) {
    result.username = null;
    return done('unknown');
  }
  result.password = first;
  settle(first, 'current-password', 60, 'form:single password');
  if (!result.username && login && inputs.length === 2 && inputs[1] === first) {
    // Nothing names the field, but it is the only one in front of the password of a sign-in form
    const candidate = inputs[0]!;
    if (candidate.type === 'text' && !hintOf(candidate) && !candidate.autocomplete && !result.otpGroups.length) {
      result.username = candidate;
      settle(candidate, 'username', 55, 'position:before password');
    }
  }
  return done('login', first, result.username);
}

/** Where detectForms gets its inputs from: the observer's index, or a full query without one. */
export interface InputSource {
  inputs(): Iterable<HTMLInputElement>;
}

export function detectForms(only?: HTMLElement, source?: InputSource): Fields[] {
  const groups = new Map<HTMLElement, HTMLInputElement[]>();
  const elements = source ? source.inputs() : queryDeep<HTMLInputElement>(document, 'input');
  for (const el of elements) {
    if (!INPUT_TYPES.has(el.type)) continue;
    const scope = scopeOf(el);
    if (only && scope !== only) continue;
    if (!usable(el)) continue;
    const group = groups.get(scope);
    if (group) group.push(el);
    else groups.set(scope, [el]);
  }
  return Array.from(groups, ([scope, inputs]) => classifyForm(scope, inputs, !!source));
}
