/**
 * AutofillOverlay: what Open Password draws over a page.
 *
 *  - The card: an isolated extension iframe (src/inline) inside a closed shadow root. The page
 *    cannot read it, and vault data never enters this script.
 *  - The icon inside fields, also in a closed shadow root with every style set explicitly.
 *
 * In a same-origin subframe there may be no room for a card, so the tab's top frame shows it.
 */

import type { CardMode, MenuField } from '../shared/messages';
import iconUrl from '../ui/field-icon.png?inline';
import { composedContains, composedParent, deepActiveElement } from './dom-query';

const RIGHT_POS = 'top:0;right:0;';
const CENTER_POS = 'top:0;left:50%;transform:translateX(-50%);';
const PLACEMENT: Record<CardMode, { pos: string; width: number }> = {
  // Doldurma: üstte ortada hap; kaydetme: sağ üstte kart
  fill: { pos: CENTER_POS, width: 460 },
  save: { pos: RIGHT_POS, width: 392 },
  passkey: { pos: CENTER_POS, width: 460 },
  // 2FA kodu / şifre üretici / menü: sağ üstte (alan biliniyorsa altında)
  otp: { pos: RIGHT_POS, width: 360 },
  generate: { pos: RIGHT_POS, width: 392 },
  menu: { pos: RIGHT_POS, width: 392 },
};
/** These open right below the field they belong to. */
const ANCHORED: ReadonlySet<CardMode> = new Set<CardMode>(['generate', 'menu']);

const MAX_CARD_HEIGHT = 720;

const ICON_SIZE = 20;
const ICON_GAP = 8;
/** Narrower fields (split code boxes) have no room for an icon. */
const MIN_FIELD_WIDTH = 96;
const MAX_ICONS = 8;
/** The icon waits just outside the field's edge and is clipped there, so it seems to come out of it. */
const ICON_TRAVEL = ICON_SIZE + ICON_GAP;
const ICON_SLIDE_MS = 240;
const ICON_CLIP = `inset(-4px -${ICON_GAP}px)`;

interface Icon {
  readonly host: HTMLElement;
  readonly button: HTMLButtonElement;
  shown: boolean;
  hovered: boolean;
  rtl: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

export interface ShowOptions {
  readonly side?: 'right';
  readonly field?: MenuField;
  /** The card speaks for fields in a subframe. */
  readonly remote?: boolean;
}

export interface OverlayHost {
  readonly isTop: boolean;
  /** Subframes: the top frame shows (or, with null, removes) the card. */
  relay(mode: CardMode | null, field?: MenuField): void;
  onIcon(field: HTMLInputElement): void;
}

/** The modal dialog a field is in. Everything outside a modal dialog is inert, our card included. */
function modalOf(el: Element | null): Element | null {
  try {
    if (!el) return [...document.querySelectorAll('dialog:modal')].at(-1) ?? null;
    for (let node: Element | null = el; node; node = composedParent(node)) if (node.matches('dialog:modal')) return node;
  } catch {
    /* :modal is not supported */
  }
  return null;
}

export class AutofillOverlay {
  readonly #owner: OverlayHost;
  readonly #extOrigin = new URL(chrome.runtime.getURL('')).origin;
  /** Everything we put into the page, so that our own changes can be told apart. */
  readonly #hosts = new WeakSet<Node>();
  readonly #icons = new Map<HTMLInputElement, Icon>();
  readonly #guard: MutationObserver;
  readonly #resize: ResizeObserver | null;
  #host: HTMLDivElement | null = null;
  #frame: HTMLIFrameElement | null = null;
  #anchor: HTMLInputElement | null = null;
  /** The field that had the focus last; still "the user's field" while the focus is in our card. */
  #current: Element | null = null;
  #width = 0;
  /** Height the card asked for. */
  #height = 96;
  #raf = 0;
  /** Which card is up (in a subframe: which one the top frame shows for us). */
  mode: CardMode | null = null;
  /** The field the card belongs to; null for cards about the page as a whole. */
  field: HTMLInputElement | null = null;
  /** The card belongs to fields in a subframe. */
  remote = false;

  constructor(owner: OverlayHost) {
    this.#owner = owner;
    // A page that restyles or moves our elements is trying to disguise them: take them away
    this.#guard = new MutationObserver((records) => this.#tampered(records));
    this.#resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.reposition());
    window.addEventListener('scroll', () => this.reposition(), true);
    window.addEventListener('resize', () => {
      this.#fit();
      this.reposition();
    });
    // Read after the event: while focus moves, no element is focused
    for (const type of ['focusin', 'focusout']) document.addEventListener(type, () => setTimeout(() => this.reposition()), true);
    // İframe yalnızca kendi yüksekliğini bildirir; kaynak ve köken doğrulanır.
    window.addEventListener('message', (e: MessageEvent) => {
      if (!this.#frame || e.source !== this.#frame.contentWindow || e.origin !== this.#extOrigin) return;
      const d = e.data as { op?: string; height?: number } | null;
      if (d?.op !== 'op:resize' || typeof d.height !== 'number') return;
      this.#height = Math.max(d.height, 40);
      this.#fit();
      this.#frame.style.opacity = '1';
      this.#frame.style.transform = 'translateY(0)';
      this.reposition();
    });
  }

  owns(node: Node): boolean {
    return this.#hosts.has(node);
  }

  /** Is the focus inside the card? */
  holdsFocus(active: Element | null): boolean {
    return !!this.#host && active === this.#host;
  }

  contains(e: Event): boolean {
    return e.composedPath().some((n) => n instanceof Node && this.#hosts.has(n));
  }

  // --- Card ---------------------------------------------------------------------

  show(mode: CardMode, at: HTMLInputElement | null, { side, field = 'login', remote = false }: ShowOptions = {}): void {
    if (this.mode === mode && (!this.#owner.isTop || this.#host?.isConnected)) {
      this.field = at;
      this.remote = remote;
      if (!ANCHORED.has(mode) || !at) return;
      this.#anchor = at;
      this.reposition();
      return;
    }
    this.remove();
    this.mode = mode;
    this.field = at;
    this.remote = remote;
    if (!this.#owner.isTop) {
      this.#owner.relay(mode, field);
      return;
    }
    const host = document.createElement('div');
    // Sayfa stillerinden etkilenmemek için kapalı shadow root
    const root = host.attachShadow({ mode: 'closed' });
    host.style.cssText = `all:initial;position:fixed;z-index:2147483647;${side === 'right' ? RIGHT_POS : PLACEMENT[mode].pos}`;
    const frame = document.createElement('iframe');
    // Iframe içinde prefers-color-scheme, iframe öğesinin color-scheme değerini izler (sistemi değil).
    // Sistemin gerçek tercihini üst sayfadan okuyup hem iframe'e hem içindeki belgeye aynı değeri veriyoruz:
    // böylece "Otomatik" tema doğru çalışır ve iki taraf eşleştiği için zemin şeffaf kalır.
    const scheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    frame.src = chrome.runtime.getURL(`src/inline/index.html?mode=${mode}&cs=${scheme}${mode === 'menu' ? `&field=${field}` : ''}`);
    frame.allow = 'clipboard-write';
    frame.setAttribute('aria-label', 'Open Password');
    frame.setAttribute('allowtransparency', 'true');
    this.#width = side === 'right' ? 392 : PLACEMENT[mode].width;
    frame.style.cssText =
      // Gölge ve köşeler iframe içinde çizilir; iframe tamamen şeffaf ve kenarsızdır.
      // color-scheme iframe içindekiyle birebir aynı ('light'); 'normal' üst sayfanın meta değerine göre koyuya dönebilir ve opak zemin çizdirir.
      `border:0;width:${this.#width}px;height:96px;color-scheme:${scheme};background:transparent;` +
      // Yükseklik geçişi yok: kartın içi kendi yüksekliğini canlandırır, iframe her karede onu izler (geride kalıp kırpmasın)
      'opacity:0;transform:translateY(-8px);transition:opacity .18s ease,transform .18s ease;';
    root.appendChild(frame);
    this.#host = host;
    this.#frame = frame;
    this.#attach(host, modalOf(at));
    // Şifre önerisi ve menü alanın altında durur; diğer kartlar sabit konumda
    this.#anchor = ANCHORED.has(mode) ? at : null;
    this.#place();
  }

  /** @param relayed the top frame already took the card down */
  remove(relayed = false): void {
    if (!this.#owner.isTop && this.mode && !relayed) this.#owner.relay(null);
    if (this.#host) this.#guard.takeRecords();
    this.#anchor = null;
    this.field = null;
    this.mode = null;
    this.remote = false;
    this.#host?.remove();
    this.#host = null;
    this.#frame = null;
    this.reposition();
  }

  /** The page dropped the element our card was in (a dialog that closed). */
  dropIfDetached(): void {
    if (this.#host && !this.#host.isConnected) this.remove();
  }

  /**
   * Can the user really see the card they are clicking on? Asked by the background before it
   * obeys a click, so that a page cannot collect clicks on a card it made invisible or covered.
   */
  intact(): boolean {
    const host = this.#host;
    if (!host?.isConnected) return false;
    this.#tampered(this.#guard.takeRecords());
    if (!this.#host) return false;
    for (let node: Element | null = host; node; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (parseFloat(s.opacity) < 0.9 || s.visibility === 'hidden' || s.display === 'none') return false;
      // Reader and dark-mode filters are fine, fading and blurring are not
      if (/opacity|blur/.test(s.filter) || (s.clipPath && s.clipPath !== 'none') || (s.maskImage && s.maskImage !== 'none')) return false;
    }
    const r = host.getBoundingClientRect();
    if (r.width < this.#width * 0.9) return false;
    const x = Math.min(Math.max(r.left + r.width / 2, 0), window.innerWidth - 1);
    const y = Math.min(Math.max(r.top + Math.min(r.height / 2, 60), 0), window.innerHeight - 1);
    return document.elementFromPoint(x, y) === host;
  }

  /** Adds one of our elements above everything else, including modal dialogs. */
  #attach(host: HTMLElement, modal: Element | null): void {
    this.#hosts.add(host);
    (modal ?? document.documentElement).appendChild(host);
    if (typeof host.showPopover === 'function') {
      try {
        host.setAttribute('popover', 'manual');
        host.showPopover();
      } catch {
        host.removeAttribute('popover'); // still a fixed element with the highest z-index
      }
    }
    this.#guard.observe(host, { attributes: true });
  }

  #tampered(records: MutationRecord[]): void {
    for (const { target } of records) {
      if (target === this.#host) this.remove();
      else for (const [field, icon] of this.#icons) if (icon.host === target) this.#removeIcon(field);
    }
  }

  /** Changes one of our elements without setting off the guard. */
  #restyle(host: HTMLElement, style: Partial<CSSStyleDeclaration>): void {
    this.#tampered(this.#guard.takeRecords());
    Object.assign(host.style, style);
    this.#guard.takeRecords();
  }

  // --- Position -------------------------------------------------------------------

  reposition(): void {
    if (!this.#anchor && !this.#icons.size) return;
    cancelAnimationFrame(this.#raf);
    this.#raf = requestAnimationFrame(() => {
      this.#place();
      for (const [field, icon] of [...this.#icons]) this.#placeIcon(field, icon);
    });
  }

  /** As tall as the card, but never taller than the window: the card scrolls inside then. */
  #fit(): void {
    if (this.#frame) this.#frame.style.height = `${Math.min(this.#height, MAX_CARD_HEIGHT, Math.max(window.innerHeight, 96))}px`;
  }

  #place(): void {
    if (!this.#host || !this.#anchor) return;
    if (!this.#anchor.isConnected) return this.remove();
    const r = this.#anchor.getBoundingClientRect();
    const left = Math.min(Math.max(r.left - 12, 4), Math.max(window.innerWidth - this.#width - 4, 4));
    // Altta yer yoksa alanın üstüne aç
    const below = r.bottom + 2;
    const h = this.#frame?.offsetHeight ?? 220;
    const top = below + h > window.innerHeight && r.top - h > 0 ? r.top - h + 6 : below;
    this.#restyle(this.#host, { top: `${Math.round(top)}px`, left: `${Math.round(left)}px`, right: 'auto' });
  }

  // --- Icon -------------------------------------------------------------------------

  /** Puts the icon into exactly these fields. */
  setIcons(fields: readonly HTMLInputElement[]): void {
    const wanted = new Set(fields.slice(0, MAX_ICONS));
    for (const [field, icon] of [...this.#icons]) if (!wanted.has(field) || !icon.host.isConnected) this.#removeIcon(field);
    for (const field of wanted) if (!this.#icons.has(field)) this.#addIcon(field);
    this.reposition();
  }

  #addIcon(field: HTMLInputElement): void {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    host.style.cssText = `all:initial;position:fixed;z-index:2147483646;width:${ICON_SIZE}px;height:${ICON_SIZE}px;visibility:hidden;clip-path:${ICON_CLIP};`;
    const button = document.createElement('button');
    button.type = 'button';
    // Out of the tab order: the page's own order stays, and Ctrl+Shift+L does the same by keyboard
    button.tabIndex = -1;
    button.title = 'Open Password';
    button.setAttribute('aria-label', 'Open Password');
    button.style.cssText =
      `all:initial;display:block;box-sizing:border-box;width:${ICON_SIZE}px;height:${ICON_SIZE}px;padding:0;border:0;border-radius:999px;cursor:pointer;` +
      `opacity:0;transform:translateX(${ICON_TRAVEL}px);`;
    const img = document.createElement('img');
    img.src = iconUrl;
    img.alt = '';
    img.draggable = false;
    img.style.cssText = `all:initial;display:block;width:${ICON_SIZE}px;height:${ICON_SIZE}px;border-radius:999px;pointer-events:none;`;
    button.appendChild(img);
    root.appendChild(button);
    const icon: Icon = { host, button, shown: false, hovered: false, rtl: false };
    for (const [type, hovered] of [['pointerenter', true], ['pointerleave', false]] as const) {
      button.addEventListener(type, () => {
        icon.hovered = hovered;
        this.#pose(icon);
      });
    }
    // Keep the focus in the field: it tells which form the menu is for
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', (e) => {
      if (!e.isTrusted) return;
      e.preventDefault();
      e.stopPropagation();
      this.#owner.onIcon(field);
    });
    this.#icons.set(field, icon);
    const modal = modalOf(field);
    this.#hosts.add(host);
    (modal ?? document.documentElement).appendChild(host);
    this.#guard.observe(host, { attributes: true });
    this.#resize?.observe(field);
  }

  #removeIcon(field: HTMLInputElement): void {
    const icon = this.#icons.get(field);
    clearTimeout(icon?.timer);
    icon?.host.remove();
    this.#icons.delete(field);
    this.#resize?.unobserve(field);
  }

  /** The icon keeps the user company in the field they are in, and while its menu is open. */
  #active(field: HTMLInputElement): boolean {
    const focus = deepActiveElement();
    if (!this.holdsFocus(focus)) this.#current = focus;
    return this.#current === field || (this.mode === 'menu' && this.field === field);
  }

  #pose({ button, shown, hovered, rtl }: Icon): void {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    Object.assign(button.style, {
      transition: `opacity ${ICON_SLIDE_MS}ms ease${still ? '' : `,transform ${ICON_SLIDE_MS}ms cubic-bezier(0.23,1,0.32,1)`}`,
      opacity: shown ? (hovered ? '1' : '.75') : '0',
      transform: shown ? (hovered && !still ? 'scale(1.08)' : 'none') : still ? 'none' : `translateX(${rtl ? -ICON_TRAVEL : ICON_TRAVEL}px)`,
    });
  }

  /** Slides the icon back to the edge, then takes it out of the way of the page. */
  #slideOut(icon: Icon): void {
    if (!icon.shown) return;
    icon.shown = icon.hovered = false;
    this.#pose(icon);
    icon.timer = setTimeout(() => this.#restyle(icon.host, { visibility: 'hidden' }), ICON_SLIDE_MS);
  }

  #slideIn(icon: Icon, rtl: boolean): void {
    if (icon.shown) return;
    clearTimeout(icon.timer);
    if (icon.rtl !== rtl) {
      // Start from the other edge, without travelling across the field
      icon.rtl = rtl;
      icon.button.style.transition = 'none';
      icon.button.style.transform = `translateX(${rtl ? -ICON_TRAVEL : ICON_TRAVEL}px)`;
    }
    void icon.button.offsetWidth; // the starting point has to be known before it can move
    icon.shown = true;
    this.#pose(icon);
  }

  #placeIcon(field: HTMLInputElement, icon: Icon): void {
    if (!field.isConnected) return this.#removeIcon(field);
    if (!this.#active(field)) return this.#slideOut(icon);
    const hide = (): void => {
      clearTimeout(icon.timer);
      icon.shown = icon.hovered = false;
      this.#pose(icon);
      this.#restyle(icon.host, { visibility: 'hidden' });
    };
    const r = field.getBoundingClientRect();
    if (r.width < MIN_FIELD_WIDTH || r.height < ICON_SIZE || r.bottom < 0 || r.top > window.innerHeight) return hide();
    const rtl = getComputedStyle(field).direction === 'rtl';
    const y = r.top + r.height / 2;
    let x = rtl ? r.left + ICON_GAP : r.right - ICON_GAP - ICON_SIZE;
    // Step aside for the site's own button in the field ("show password")
    for (let i = 0; i < 2; i++) {
      const hit = this.#at(x + ICON_SIZE / 2, y);
      if (hit === undefined || hit === field || (hit && composedContains(hit, field))) break;
      const near = hit && this.#nearField(hit, field) ? hit.closest('button, [role="button"], a') ?? hit : null;
      const box = near?.getBoundingClientRect();
      if (!box || box.width > 72) return hide(); // covered by something unrelated, such as a sticky header
      x = rtl ? box.right + 4 : box.left - 4 - ICON_SIZE;
    }
    this.#restyle(icon.host, { left: `${Math.round(x)}px`, top: `${Math.round(y - ICON_SIZE / 2)}px`, visibility: 'visible' });
    if (this.#icons.has(field)) this.#slideIn(icon, rtl);
  }

  /** The page's topmost element at a point; undefined when that cannot be told. */
  #at(x: number, y: number): Element | null | undefined {
    if (typeof document.elementsFromPoint !== 'function') return undefined;
    let hit = document.elementsFromPoint(x, y).find((el) => !this.#hosts.has(el)) ?? null;
    while (hit?.shadowRoot) {
      const inner: Element | undefined = hit.shadowRoot.elementsFromPoint(x, y).find((el) => el !== hit && !this.#hosts.has(el));
      if (!inner || !composedContains(hit.shadowRoot, inner)) break;
      hit = inner;
    }
    return hit;
  }

  #nearField(hit: Element, field: HTMLInputElement): boolean {
    let wrapper: HTMLElement | null = field;
    for (let i = 0; i < 3 && wrapper; i++) {
      wrapper = composedParent(wrapper);
      if (wrapper && composedContains(wrapper, hit)) return true;
    }
    return false;
  }
}
