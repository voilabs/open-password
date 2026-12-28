/**
 * DOMObserver: keeps an index of the page's inputs up to date without rescanning the page.
 *
 *  - Added and removed subtrees are the only parts that are queried again.
 *  - Field texts are cached and dropped only for fields near a change.
 *  - Changes that cannot affect a form (a ticking clock, a chat list) do not wake the listeners.
 *  - Bursts are merged: listeners run once things settle, and at the latest after MAX_WAIT_MS.
 */

import { composedContains, eventTarget, findShadowRoots, follows, INPUT_TYPES } from './dom-query';
import { forgetField, rememberPassword } from './field-classifier';
import type { InputSource } from './form-classifier';

const DEBOUNCE_MS = 250;
const MAX_WAIT_MS = 1000;
const MAX_NEARBY = 64;
/** Custom elements may attach their shadow root after insertion, which no mutation reports. */
const UPGRADE_CHECKS_MS = [500, 1500, 4000];

const OPTIONS: MutationObserverInit = {
  childList: true, subtree: true, attributes: true, characterData: true,
  attributeFilter: [
    'hidden', 'aria-hidden', 'inert', 'class', 'style', 'disabled', 'readonly', 'open', 'type', 'autocomplete',
    'name', 'id', 'placeholder', 'aria-label', 'aria-labelledby', 'aria-invalid', 'maxlength', 'inputmode', 'for',
  ],
};
/** These change what a field is called, the rest only whether it can be used. */
const NAMING = new Set(['type', 'autocomplete', 'name', 'id', 'placeholder', 'aria-label', 'aria-labelledby', 'for']);

export interface PageChange {
  /** The address changed without a page load. */
  readonly route: boolean;
  /** A frame was removed (a sign-in dialog in an iframe closed). */
  readonly frameGone: boolean;
}

export class DOMObserver implements InputSource {
  readonly #inputs = new Set<HTMLInputElement>();
  #sorted: HTMLInputElement[] | null = null;
  readonly #observer: MutationObserver;
  readonly #ignore: (node: Node) => boolean;
  readonly #listener: (change: PageChange) => void;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #waitingSince = 0;
  #pending = { route: false, frameGone: false, relevant: false };
  #href = location.href;

  /** @param ignore true for our own overlay elements, whose changes must not wake us */
  constructor(listener: (change: PageChange) => void, ignore: (node: Node) => boolean) {
    this.#listener = listener;
    this.#ignore = ignore;
    this.#observer = new MutationObserver((records) => this.#process(records));
  }

  start(): void {
    this.#observer.observe(document.documentElement, OPTIONS);
    this.#index(document.documentElement);
    for (const ms of UPGRADE_CHECKS_MS) setTimeout(() => this.#findUpgraded(), ms);
    // history.pushState cannot be hooked from an isolated world; the Navigation API reports it
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    navigation?.addEventListener('currententrychange', () => this.#checkRoute());
    for (const type of ['popstate', 'hashchange']) window.addEventListener(type, () => this.#checkRoute());
    // A field that gets focus is indexed even if it was missed (late shadow roots)
    document.addEventListener('focusin', (e) => {
      const el = eventTarget(e);
      if (el instanceof HTMLInputElement && !this.#inputs.has(el)) {
        for (const node of e.composedPath()) if (node instanceof Element && node.shadowRoot) this.#observeRoots(node);
        this.#add(el);
      }
    }, true);
  }

  /** Known inputs in document order, up to date even in the middle of a burst of changes. */
  inputs(): HTMLInputElement[] {
    const records = this.#observer.takeRecords();
    if (records.length) this.#process(records);
    if (!this.#sorted) {
      for (const el of this.#inputs) if (!el.isConnected) this.#inputs.delete(el);
      this.#sorted = [...this.#inputs].sort((a, b) => (a === b ? 0 : follows(a, b) ? -1 : 1));
    }
    return this.#sorted;
  }

  #add(el: HTMLInputElement): void {
    if (INPUT_TYPES.has(el.type)) rememberPassword(el);
    if (this.#inputs.has(el)) return;
    this.#inputs.add(el);
    this.#sorted = null;
  }

  #observeRoots(node: Element | ShadowRoot): boolean {
    let found = false;
    findShadowRoots(node, (root) => {
      found = true;
      this.#observer.observe(root, OPTIONS);
      for (const el of root.querySelectorAll('input')) this.#add(el);
    });
    return found;
  }

  #index(node: Element): void {
    if (node instanceof HTMLInputElement) this.#add(node);
    for (const el of node.querySelectorAll('input')) this.#add(el);
    this.#observeRoots(node);
  }

  #findUpgraded(): void {
    if (this.#observeRoots(document.documentElement)) this.#schedule();
  }

  #process(records: MutationRecord[]): void {
    let relevant = false;
    const renamed = new Set<Node>();
    for (const r of records) {
      if (this.#ignore(r.target)) continue;
      if (r.type === 'childList') {
        for (const node of r.addedNodes) {
          if (!(node instanceof Element) || this.#ignore(node)) continue;
          const before = this.#inputs.size;
          this.#index(node);
          // Buttons and messages matter too, but only next to a field we know
          if (this.#inputs.size !== before) relevant = true;
          renamed.add(r.target);
        }
        for (const node of r.removedNodes) {
          if (this.#ignore(node)) continue;
          if (node instanceof HTMLIFrameElement || (node instanceof Element && node.querySelector('iframe'))) this.#pending.frameGone = relevant = true;
          if (node instanceof Element) renamed.add(r.target);
        }
      } else if (r.type === 'characterData') {
        renamed.add(r.target.parentNode ?? r.target);
      } else {
        if (r.target instanceof HTMLInputElement) this.#add(r.target);
        if (NAMING.has(r.attributeName ?? '')) renamed.add(r.target);
        // Showing, hiding or enabling something matters when it holds a field
        if (!relevant && this.#holdsField(r.target)) relevant = true;
      }
    }
    if (renamed.size > MAX_NEARBY) {
      // A page-sized change: comparing every node with every field costs more than reading them again
      this.#sorted = null;
      for (const el of this.#inputs) forgetField(el);
      renamed.clear();
      relevant ||= this.#inputs.size > 0;
    }
    if (renamed.size) {
      this.#sorted = null;
      for (const el of this.#inputs) {
        if (!el.isConnected) {
          this.#inputs.delete(el);
          forgetField(el);
          relevant = true;
          continue;
        }
        const near = el.form ?? el.closest('label, form, [role="form"], [role="dialog"], dialog, section, main') ?? document.body;
        for (const node of renamed) {
          if (near.contains(node) || node.contains(el) || node === el.getRootNode()) {
            forgetField(el);
            relevant = true;
            break;
          }
        }
        // Labels elsewhere in the document point at the field by id
        if (el.id && renamed.size && [...(el.labels ?? [])].some((l) => [...renamed].some((n) => l.contains(n)))) forgetField(el);
      }
    }
    if (location.href !== this.#href) this.#noteRoute();
    if (relevant || this.#pending.route) this.#pending.relevant = true;
    if (this.#pending.relevant) this.#schedule();
  }

  #holdsField(node: Node): boolean {
    if (node instanceof HTMLInputElement) return true;
    for (const el of this.#inputs) if (composedContains(node, el)) return true;
    // A disabled or hidden button inside a form with fields
    return node instanceof Element && !!node.closest('form, [role="form"], [role="dialog"], dialog') && this.#inputs.size > 0;
  }

  #noteRoute(): void {
    this.#href = location.href;
    this.#pending.route = true;
  }

  #checkRoute(): void {
    if (location.href === this.#href) return;
    this.#noteRoute();
    this.#pending.relevant = true;
    this.#schedule();
  }

  #schedule(): void {
    const now = Date.now();
    this.#waitingSince ||= now;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      const { route, frameGone } = this.#pending;
      this.#pending = { route: false, frameGone: false, relevant: false };
      this.#waitingSince = 0;
      this.#listener({ route, frameGone });
    }, Math.max(0, Math.min(DEBOUNCE_MS, this.#waitingSince + MAX_WAIT_MS - now)));
  }
}
