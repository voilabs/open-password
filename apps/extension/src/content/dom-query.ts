/**
 * DOM access shared by the detection modules: open shadow roots, visibility, form scopes.
 * Closed shadow roots stay invisible to us, as they do to the page.
 */

import { IGNORE_ACTION, normalize } from './vocabulary';

const BUTTON = 'button, input[type="submit"], input[type="button"], input[type="image"], [role="button"]';
const CONTAINER = 'form, [role="form"], [role="dialog"], dialog, main, section, article';
export const INPUT_TYPES: ReadonlySet<string> = new Set(['text', 'email', 'tel', 'password', 'number']);

/** Open shadow roots seen so far. Disconnected ones are dropped while iterating. */
const shadowRoots = new Set<ShadowRoot>();

/** Registers every open shadow root under `node` and passes each to `found`. */
export function findShadowRoots(node: ParentNode & Node, found?: (root: ShadowRoot) => void): void {
  const visit = (el: Element): void => {
    const root = el.shadowRoot;
    if (!root || shadowRoots.has(root)) return;
    shadowRoots.add(root);
    found?.(root);
    findShadowRoots(root, found);
  };
  if (node instanceof Element) visit(node);
  for (const el of node.querySelectorAll('*')) visit(el);
}

export function composedParent(node: Node): HTMLElement | null {
  if (node.parentElement) return node.parentElement;
  const root = node.getRootNode();
  return root instanceof ShadowRoot && root.host instanceof HTMLElement ? root.host : null;
}

/** contains() that looks through open shadow roots. */
export function composedContains(ancestor: Node, node: Node): boolean {
  for (let n: Node | null = node; n; ) {
    if (ancestor.contains(n)) return true;
    const root: Node = n.getRootNode();
    n = root instanceof ShadowRoot ? root.host : null;
  }
  return false;
}

/** querySelectorAll() that also returns matches inside the known open shadow roots. */
export function queryDeep<T extends Element>(scope: ParentNode & Node, selector: string): T[] {
  const out = [...scope.querySelectorAll<T>(selector)];
  for (const root of shadowRoots) {
    if (!root.isConnected) shadowRoots.delete(root);
    else if (root !== scope && composedContains(scope, root.host)) out.push(...root.querySelectorAll<T>(selector));
  }
  return out;
}

/** Document order across shadow roots, by comparing the hosts the two nodes hang from. */
export function follows(before: Element, after: Element): boolean {
  const chain = (el: Element): Element[] => {
    const list = [el];
    for (let root = el.getRootNode(); root instanceof ShadowRoot; root = root.host.getRootNode()) list.unshift(root.host);
    return list;
  };
  const a = chain(before);
  const b = chain(after);
  let i = 0;
  while (i < a.length - 1 && i < b.length - 1 && a[i] === b[i]) i++;
  return (a[i]!.compareDocumentPosition(b[i]!) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

/** The focused element, looking into open shadow roots. */
export function deepActiveElement(): Element | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

/** The element an event really happened on (events are retargeted at shadow boundaries). */
export function eventTarget(e: Event): EventTarget | null {
  const { target } = e;
  return target instanceof Element && target.shadowRoot ? e.composedPath()[0] ?? target : target;
}

/** Whether a person can see the element: rendered, on the page's canvas, and not faded or clipped away. */
export function visible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const r = el.getBoundingClientRect();
  // Page coordinates: a field scrolled out of the window is still usable, one parked at -9999px is not
  if (r.width <= 4 || r.height <= 4 || r.right + window.scrollX < 0 || r.bottom + window.scrollY < 0) return false;
  let opacity = 1;
  for (let node: HTMLElement | null = el; node; node = composedParent(node)) {
    if (node.hidden || node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('inert')) return false;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
    const o = parseFloat(style.opacity);
    if (!Number.isNaN(o)) opacity *= o;
    if (opacity < 0.1) return false;
    if (/^inset\((?:50|100)%/.test(style.clipPath ?? '') || /^rect\((?:0(?:px)?|1px)(?:,? (?:0(?:px)?|1px)){3}\)$/.test(style.clip ?? '')) return false;
    if (node !== el && style.overflow === 'hidden') {
      const box = node.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) return false;
    }
  }
  return true;
}

/** Respect form="…" and keep independent form-less widgets separate. */
export function scopeOf(el: HTMLElement): HTMLElement {
  if (el instanceof HTMLFormElement) return el;
  if ((el instanceof HTMLInputElement || el instanceof HTMLButtonElement) && el.form) return el.form;
  let scope: HTMLElement = document.body;
  for (let node: HTMLElement | null = el; node; node = composedParent(node)) {
    if (node.matches(CONTAINER)) {
      scope = node;
      break;
    }
  }
  if (scope.matches('form, [role="form"]')) return scope;
  const complete = (node: HTMLElement): boolean => queryDeep(node, 'input').length > 0 && queryDeep<HTMLElement>(node, BUTTON).some(isOwnAction);
  let parent = composedParent(el);
  for (; parent && parent !== scope; parent = composedParent(parent)) if (complete(parent)) return parent;
  // A section can hold just the field, with "Next" elsewhere in the main part of the page (Google)
  const main = scope.matches('section, article') ? scope.closest<HTMLElement>('main, [role="main"]') : null;
  if (main) for (; parent && main.contains(parent); parent = composedParent(parent)) if (complete(parent)) return parent;
  return scope;
}

/**
 * A "show password" or "clear" button inside a field's wrapper does not make that wrapper a form,
 * and neither does one nobody can see (Google keeps a hidden captcha next to the e-mail field).
 */
function isOwnAction(button: HTMLElement): boolean {
  const text = buttonText(button);
  return text !== '' && !IGNORE_ACTION.test(text) && visible(button);
}

export function buttons(scope: HTMLElement): HTMLElement[] {
  const candidates = queryDeep<HTMLElement>(scope, BUTTON);
  if (scope instanceof HTMLFormElement) {
    // Controls attached with form="…" can live anywhere in the document
    for (const el of scope.elements) if (el instanceof HTMLElement && el.matches(BUTTON) && !candidates.includes(el)) candidates.push(el);
  }
  return candidates.filter((el) => scopeOf(el) === scope && visible(el));
}

export function closestButton(e: Event): HTMLElement | null {
  for (const node of e.composedPath()) if (node instanceof HTMLElement && node.matches(BUTTON)) return node;
  return null;
}

export function buttonText(el: HTMLElement): string {
  return normalize(el.textContent?.trim() || (el as HTMLInputElement).value || el.getAttribute('aria-label') || el.getAttribute('alt') || el.title || '');
}
