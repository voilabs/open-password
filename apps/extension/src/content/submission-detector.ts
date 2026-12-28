/**
 * SubmissionDetector: notices that credentials were sent, whichever way the site does it:
 * a native submit, Enter, a button (also one that cancels its own submit), a page that navigates
 * away, or a form that simply disappears after a click.
 */

import { buttonText, closestButton, eventTarget } from './dom-query';
import { CredentialCaptureManager, type Snapshot } from './credential-capture';
import { isAction, type InputSource } from './form-classifier';
import { IGNORE_ACTION } from './vocabulary';

/** How long after a click a vanished form or a navigation is attributed to it. */
const RECENT_MS = 10_000;
/** A navigation follows the click much sooner, or it was caused by something else. */
const NAVIGATION_MS = 3000;

/** checkValidity() without the "invalid" events it would fire on the page. */
function isValid(form: HTMLFormElement): boolean {
  return [...form.elements].every((el) => !(el instanceof HTMLInputElement) || !el.willValidate || el.validity.valid);
}

export class SubmissionDetector {
  readonly #capture: CredentialCaptureManager;
  readonly #source: InputSource;
  /** What the form held at the last click or Enter that we could not classify. */
  #recent: { readonly snapshot: Snapshot; readonly at: number } | null = null;
  #forget: ReturnType<typeof setTimeout> | undefined;

  constructor(capture: CredentialCaptureManager, source: InputSource) {
    this.#capture = capture;
    this.#source = source;
  }

  start(): void {
    // Native submit fires only after browser validation
    document.addEventListener('submit', (e) => {
      const form = eventTarget(e);
      if (form instanceof HTMLFormElement && (!e.submitter || !IGNORE_ACTION.test(buttonText(e.submitter)))) this.#send(form);
    }, true);
    document.addEventListener('click', (e) => this.#onClick(e), true);
    document.addEventListener('keydown', (e) => {
      const el = eventTarget(e);
      if (e.key !== 'Enter' || e.isComposing || !(el instanceof HTMLInputElement)) return;
      if (el.form) this.#unlessSubmitted(e, el, el.form);
      else this.#send(el);
    }, true);
    // form.submit() fires no submit event: the last click tells what was sent
    window.addEventListener('pagehide', () => this.#flushRecent(NAVIGATION_MS));
  }

  /** The page changed: a form that was just clicked and is now gone was a submission. */
  onChange(): void {
    if (!this.#recent) return;
    const { field } = this.#recent.snapshot;
    if (field && (!field.isConnected || field.getClientRects().length === 0)) this.#flushRecent();
  }

  #send(source: HTMLElement): void {
    this.#clearRecent();
    const snapshot = this.#capture.read(source);
    if (snapshot) this.#capture.submit(snapshot);
  }

  #onClick(e: MouseEvent): void {
    const btn = closestButton(e);
    if (btn && IGNORE_ACTION.test(buttonText(btn))) return;
    if ((btn instanceof HTMLButtonElement || btn instanceof HTMLInputElement) && btn.form && ['submit', 'image'].includes(btn.type)) {
      this.#unlessSubmitted(e, btn, btn.form);
      return;
    }
    if (btn && isAction(buttonText(btn))) {
      this.#send(btn);
      return;
    }
    // Something else was clicked (an unlabelled icon, a <div> acting as a button): remember, decide later
    const el = eventTarget(e);
    if (!e.isTrusted || !(el instanceof HTMLElement) || el instanceof HTMLInputElement) return;
    // Following a link ("Forgot password?") leaves the form without sending it
    if (el.closest('a[href]')) return this.#clearRecent();
    if (!CredentialCaptureManager.hasPassword(this.#source.inputs())) return;
    this.#remember(this.#capture.read(btn ?? el));
  }

  /**
   * A submit button whose handler cancels the event and sends the values itself never fires
   * "submit". Only then, and only for a valid form, is the click taken as the submission.
   */
  #unlessSubmitted(e: Event, source: HTMLElement, form: HTMLFormElement): void {
    if (!CredentialCaptureManager.hasPassword(this.#source.inputs())) return;
    const snapshot = this.#capture.read(source);
    if (!snapshot || (!form.noValidate && !isValid(form))) return;
    this.#remember(snapshot);
    setTimeout(() => {
      if (e.defaultPrevented && this.#recent?.snapshot === snapshot) this.#flushRecent();
    }, 0);
  }

  #remember(snapshot: Snapshot | null): void {
    if (!snapshot?.password) return;
    this.#recent = { snapshot, at: Date.now() };
    clearTimeout(this.#forget);
    this.#forget = setTimeout(() => this.#clearRecent(), RECENT_MS);
  }

  #clearRecent(): void {
    clearTimeout(this.#forget);
    this.#recent = null;
  }

  #flushRecent(maxAge = RECENT_MS): void {
    const recent = this.#recent;
    this.#clearRecent();
    if (recent && Date.now() - recent.at < maxAge) this.#capture.submit(recent.snapshot);
  }
}
