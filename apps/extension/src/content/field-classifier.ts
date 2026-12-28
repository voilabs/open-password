/**
 * FieldClassifier: what a single input holds, with a confidence from 0 to 100.
 *
 * It weighs type, autocomplete, name, id, placeholder, ARIA names, labels and the form the input
 * sits in. Relations between fields (which of three passwords is the old one…) are settled
 * afterwards by the FormClassifier.
 */

import { ConfidenceScorer } from './confidence-scorer';
import { visible } from './dom-query';
import { CONFIRM, DELIVERY_CODE, EMAIL, HONEYPOT, NEW, NON_CREDENTIAL, OLD, OTP, OTP_SETTING, PASSWORD, PHONE, PIN, USERNAME, normalize } from './vocabulary';

export type FieldType = 'username' | 'email' | 'phone' | 'current-password' | 'new-password' | 'confirm-password' | 'otp' | 'pin' | 'unknown';

/** Below this a field is not touched. */
export const MIN_CONFIDENCE = 50;

/** What the surrounding form says about its purpose. */
export interface FormContext {
  readonly login: boolean;
  readonly signup: boolean;
  /** Asks to verify something, or is named after two-factor sign-in. */
  readonly challenge: boolean;
  readonly payment: boolean;
}

export interface FieldInfo {
  readonly el: HTMLInputElement;
  readonly type: FieldType;
  readonly confidence: number;
  readonly signals: readonly string[];
  /** Names and labels, normalized. */
  readonly hint: string;
  /** One box of a split code (maxlength=1). */
  readonly single: boolean;
  /** It is a one-time code field or something named like one. */
  readonly otpHint: boolean;
  /** Card number, coupon, recovery code…: its presence says this is not a plain sign-in form. */
  readonly foreign: boolean;
}

/** Inputs that were password fields before a "show password" button turned them into text. */
const revealed = new WeakSet<HTMLInputElement>();
export function rememberPassword(el: HTMLInputElement): void {
  if (el.type === 'password') revealed.add(el);
}
export function isPassword(el: HTMLInputElement): boolean {
  return el.type === 'password' || (el.type === 'text' && revealed.has(el));
}

export function tokens(el: HTMLInputElement): string[] {
  return (el.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/);
}

interface Names {
  /** name and id */
  readonly attr: string;
  readonly placeholder: string;
  /** aria-label, aria-labelledby and <label> */
  readonly label: string;
}

/** Texts are read once per field; DOMObserver drops them when the field or its form changes. */
const nameCache = new WeakMap<HTMLInputElement, Names>();
export const forgetField = (el: HTMLInputElement): boolean => nameCache.delete(el);

function readNames(el: HTMLInputElement): Names {
  const root = el.getRootNode() as Document | ShadowRoot;
  const labels = Array.from(el.labels ?? [], (label) => label.textContent).join(' ');
  const labelledBy = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/)
    .map((id) => id && (root.getElementById?.(id) ?? document.getElementById(id))?.textContent).join(' ');
  // A component that wraps its input in a shadow root usually carries the name on its host
  const host = root instanceof ShadowRoot ? root.host : null;
  const outer = host ? ['name', 'id', 'label', 'aria-label', 'placeholder'].map((a) => host.getAttribute(a) ?? '').join(' ') : '';
  return {
    attr: normalize(`${el.name} ${el.id}`),
    placeholder: normalize(el.placeholder),
    label: normalize([el.getAttribute('aria-label'), labels, labelledBy, outer].join(' ')).slice(0, 300),
  };
}

function namesOf(el: HTMLInputElement, cached: boolean): Names {
  const hit = cached ? nameCache.get(el) : undefined;
  if (hit) return hit;
  const names = readNames(el);
  if (cached) nameCache.set(el, names);
  return names;
}

/** Texts a custom field's name is compared with. */
export function fieldNames(el: HTMLInputElement): string[] {
  const root = el.getRootNode() as Document | ShadowRoot;
  const labelledBy = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => (id && root.getElementById?.(id)?.textContent) || '');
  const all = [el.name, el.id, el.placeholder, el.getAttribute('aria-label') ?? '', ...labelledBy, ...Array.from(el.labels ?? [], (l) => l.textContent ?? '')];
  return [...new Set(all.map((s) => normalize(s).replace(/[*:]+$/, '').trim().slice(0, 200)).filter(Boolean))];
}

/** Visible, editable and not a trap: the only inputs that are ever written to. */
export function usable(el: HTMLInputElement): boolean {
  if (el.disabled || el.matches(':disabled') || el.readOnly || el.getAttribute('aria-disabled') === 'true') return false;
  if (el.type === 'password' && /hidden/i.test(el.name)) return false;
  if (!visible(el)) return false;
  const { attr, placeholder, label } = namesOf(el, false);
  return !HONEYPOT.test(`${attr} ${placeholder} ${label}`);
}

const HINTS: ReadonlyArray<readonly [FieldType, RegExp]> = [['username', USERNAME], ['email', EMAIL], ['phone', PHONE]];

export function classifyField(el: HTMLInputElement, form: FormContext, cached = false): FieldInfo {
  const names = namesOf(el, cached);
  const hint = `${names.attr} ${names.placeholder} ${names.label}`.trim();
  const ac = tokens(el);
  const base = { el, hint, single: el.maxLength === 1, otpHint: ac.includes('one-time-code') || OTP.test(hint), foreign: false };
  const none = (signal: string, foreign = false): FieldInfo => ({ ...base, type: 'unknown', confidence: 0, signals: [signal], foreign });

  if (ac.some((t) => /^(cc-|postal-code|address-|street-address)/.test(t))) return none('autocomplete:foreign', true);
  if (NON_CREDENTIAL.test(hint) || DELIVERY_CODE.test(hint)) return none('name:foreign', true);
  if (PIN.test(hint)) return { ...base, type: 'pin', confidence: isPassword(el) || el.inputMode === 'numeric' ? 90 : 70, signals: ['name:pin'], foreign: true };
  if (base.single) return none('split-code box');

  const score = new ConfidenceScorer<FieldType>();
  const numeric = el.inputMode === 'numeric' || el.type === 'number' || /\\d|\[0-9\]/.test(el.pattern);
  const short = el.maxLength >= 4 && el.maxLength <= 8;
  const codeWord = /\b(?:kod|code|token|passcode)\b/.test(hint);

  if (base.otpHint || (form.challenge && (numeric || short) && codeWord)) {
    const plausible = !form.payment && !OTP_SETTING.test(hint) && (el.maxLength < 0 || el.maxLength >= 4)
      && el.type !== 'email' && !ac.includes('username');
    if (!plausible) return none('code field we cannot fill');
    if (ac.includes('one-time-code')) score.add('otp', 97, 'autocomplete:one-time-code');
    if (OTP.test(hint)) score.add('otp', 80, 'name:otp');
    if (form.challenge) score.add('otp', 40, 'form:challenge');
    if (numeric) score.add('otp', 30, 'input:numeric');
    if (short) score.add('otp', 30, 'maxlength:code');
  } else if (isPassword(el)) {
    if ((short || numeric) && codeWord) return none('masked code');
    score.add('current-password', 45, 'type:password').add('new-password', 30, 'type:password').add('confirm-password', 10, 'type:password');
    if (PASSWORD.test(hint)) score.add('current-password', 40, 'name:password').add('new-password', 30, 'name:password');
    if (ac.includes('current-password')) score.add('current-password', 95, 'autocomplete:current-password');
    if (ac.includes('new-password')) score.add('new-password', 92, 'autocomplete:new-password').add('confirm-password', 50, 'autocomplete:new-password');
    if (OLD.test(hint)) score.add('current-password', 75, 'name:current');
    if (CONFIRM.test(hint)) score.add('confirm-password', 95, 'name:confirm');
    else if (NEW.test(hint)) score.add('new-password', 80, 'name:new');
    if (form.login) score.add('current-password', 35, 'form:login');
    if (form.signup) score.add('new-password', 60, 'form:signup');
  } else if (['email', 'text', 'tel'].includes(el.type) && !el.closest('[role="search"]')
      && !ac.includes('new-password') && !ac.includes('current-password')) {
    if (ac.includes('username')) score.add('username', 95, 'autocomplete:username');
    if (ac.includes('email')) score.add('email', 90, 'autocomplete:email');
    if (ac.includes('tel') || ac.includes('tel-national')) score.add('phone', 85, 'autocomplete:tel');
    if (el.type === 'email') score.add('email', 85, 'type:email');
    if (el.type === 'tel') score.add('phone', 40, 'type:tel');
    for (const [type, words] of HINTS) {
      // "user_email" is an e-mail field; a label reading "e-mail or username" takes either
      if (words.test(names.attr) && !(type === 'username' && EMAIL.test(names.attr))) score.add(type, 60, 'name');
      if (words.test(names.label)) score.add(type, 60, 'label');
      if (words.test(names.placeholder)) score.add(type, 50, 'placeholder');
    }
    // Context supports a guess, it never makes one
    if (form.login) for (const { label } of score.ranked()) score.add(label, 15, 'form:login');
  }

  const [best] = score.ranked();
  if (!best) return none('no evidence');
  return { ...base, type: best.score >= MIN_CONFIDENCE ? best.label : 'unknown', confidence: best.score, signals: best.signals };
}
