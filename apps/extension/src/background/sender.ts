/**
 * Who sent a message? Popup, in-page card or content script, from which frame of which tab.
 * Everything is decided from what the browser says about the sender, never from the message.
 */

import { CONTENT_ALLOWED, INLINE_ALLOWED, SUBFRAME_ALLOWED, type MessageType } from '../shared/messages';
import { isTrustedFrame, originOf, sameLoginSite } from '../shared/security-policy';

/** Mesajı gönderen bağlam. Sekme bilgisi tarayıcıdan gelir, sayfa tarafından taklit edilemez. */
export interface Ctx {
  readonly tabId?: number;
  readonly tabUrl?: string;
  /** Gönderen çerçevenin origin'i (tarayıcı sağlar; sayfa taklit edemez). */
  readonly origin?: string;
  readonly windowId?: number;
  readonly frameId?: number;
  readonly documentId?: string;
}

type SenderKind = 'popup' | 'inline' | 'content';

/** Göndereni sınıflandırır: popup/options, sayfa içi eklenti iframe'i veya content script. */
function classify(sender: chrome.runtime.MessageSender, id: string, base: string): SenderKind | null {
  if (sender.id !== id) return null;
  // Not on screen yet: nothing there can be meant for the user
  if (sender.documentLifecycle === 'prerender') return null;
  const url = sender.url ?? '';
  if (url.startsWith(`${base}src/options/`)) return 'popup';
  if (!sender.tab) return url.startsWith(`${base}src/popup/`) ? 'popup' : null;
  // The card is always a frame inside a page, never a tab of its own
  if (url.startsWith(`${base}src/inline/`)) return sender.frameId ? 'inline' : null;
  return sender.frameId === undefined || url.startsWith(base) ? null : 'content';
}

/**
 * The context of a message from a tab, or null when frame, origin and tab do not belong together.
 * Every value comes from the browser; nothing here is taken from the message.
 */
function contextOf(kind: SenderKind, type: MessageType, sender: chrome.runtime.MessageSender): Ctx | null {
  const { tab, frameId, documentId } = sender;
  if (!tab) return {};
  const origin = sender.origin ?? originOf(sender.url) ?? undefined;
  let tabUrl = tab.url;
  if (kind === 'content' && !isTrustedFrame(origin, tabUrl)) {
    // A sign-in that leaves for another host of the site: the tab may already carry the next address
    const leaving = type === 'content:capture' && frameId === 0 && originOf(sender.url) === origin && !!sender.url && !!tabUrl && sameLoginSite(sender.url, tabUrl);
    if (!leaving) return null;
    tabUrl = sender.url;
  }
  if (kind === 'content' && frameId !== 0 && !SUBFRAME_ALLOWED.has(type)) return null;
  return {
    ...(tab.id !== undefined ? { tabId: tab.id } : {}),
    ...(tabUrl ? { tabUrl } : {}),
    ...(origin ? { origin } : {}),
    ...(tab.windowId !== undefined ? { windowId: tab.windowId } : {}),
    ...(frameId !== undefined ? { frameId } : {}),
    ...(documentId ? { documentId } : {}),
  };
}

/**
 * The sender of a message it is allowed to send, or null.
 * @param base chrome.runtime.getURL('')
 */
export function verifySender(type: MessageType, sender: chrome.runtime.MessageSender, id: string, base: string): { kind: SenderKind; ctx: Ctx } | null {
  const kind = classify(sender, id, base);
  if (!kind) return null;
  // En az yetki: content script yalnızca "kart gösterilsin mi?" sorabilir; iframe yalnızca inline:* çağırabilir.
  if (kind === 'content' ? !CONTENT_ALLOWED.has(type) : kind === 'inline' ? !INLINE_ALLOWED.has(type) : CONTENT_ALLOWED.has(type) || INLINE_ALLOWED.has(type)) return null;
  const ctx = contextOf(kind, type, sender);
  return ctx && { kind, ctx };
}
