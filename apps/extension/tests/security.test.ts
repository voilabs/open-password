import { describe, expect, it } from 'vitest';
import { verifySender } from '../src/background/sender';
import { parsePayload } from '../src/shared/message-schema';
import type { MessageType } from '../src/shared/messages';
import { decodePunycode, isSecurePage, isTrustedFrame, lookalikeOf, sameLoginSite } from '../src/shared/security-policy';

const BASE = 'chrome-extension://self/';
type Sender = chrome.runtime.MessageSender;
const tab = (url: string) => ({ id: 7, windowId: 1, url }) as chrome.tabs.Tab;
const page = (more: Partial<Sender> = {}): Sender => ({ id: 'self', url: 'https://site.example/login', origin: 'https://site.example', frameId: 0, documentId: 'D', tab: tab('https://site.example/login'), ...more });
const verify = (type: MessageType, sender: Sender) => verifySender(type, sender, 'self', BASE);

describe('message senders', () => {
  it('accepts a content script of the top frame, with the browser\'s own values', () => {
    expect(verify('content:capture', page())).toEqual({
      kind: 'content', ctx: { tabId: 7, tabUrl: 'https://site.example/login', origin: 'https://site.example', windowId: 1, frameId: 0, documentId: 'D' },
    });
  });
  it('refuses other extensions, prerendered pages and senders without a frame', () => {
    expect(verify('inline:check', page({ id: 'other' }))).toBeNull();
    expect(verify('inline:check', page({ documentLifecycle: 'prerender' } as Partial<Sender>))).toBeNull();
    const { frameId: _f, ...noFrame } = page();
    expect(verify('inline:check', noFrame)).toBeNull();
  });
  it('refuses cross-origin and sandboxed subframes, and accepts same-origin ones without passkeys', () => {
    expect(verify('inline:check', page({ frameId: 3, origin: 'https://evil.example', url: 'https://evil.example/' }))).toBeNull();
    expect(verify('inline:check', page({ frameId: 3, origin: 'null' }))).toBeNull();
    expect(verify('inline:check', page({ frameId: 3 }))?.ctx.frameId).toBe(3);
    expect(verify('content:webauthn', page({ frameId: 3 }))).toBeNull();
  });
  it('refuses a document whose tab has moved on, except for the credentials it sent to the same site', () => {
    const gone = page({ tab: tab('https://app.site.example/home') });
    expect(verify('inline:check', gone)).toBeNull();
    expect(verify('content:capture', gone)?.ctx.tabUrl).toBe('https://site.example/login');
    expect(verify('content:capture', page({ tab: tab('https://other.example/') }))).toBeNull();
    expect(verify('content:capture', page({ frameId: 2, tab: tab('https://app.site.example/home') }))).toBeNull();
  });
  it('keeps vault messages away from pages and cards', () => {
    for (const type of ['listEntries', 'saveEntry', 'unlock', 'autofill', 'getState'] as const) {
      expect(verify(type, page())).toBeNull();
      expect(verify(type, page({ url: `${BASE}src/inline/index.html`, origin: 'chrome-extension://self', frameId: 4 }))).toBeNull();
    }
    expect(verify('inline:fill', page())).toBeNull();
  });
  it('accepts the card only as a frame inside a page, and the popup only for its own messages', () => {
    const inline = { url: `${BASE}src/inline/index.html?mode=fill`, origin: 'chrome-extension://self' };
    expect(verify('inline:fill', page({ ...inline, frameId: 4 }))?.kind).toBe('inline');
    expect(verify('inline:fill', page({ ...inline, frameId: 0 }))).toBeNull();
    expect(verify('listEntries', { id: 'self', url: `${BASE}src/popup/index.html` })?.kind).toBe('popup');
    expect(verify('inline:fill', { id: 'self', url: `${BASE}src/popup/index.html` })).toBeNull();
    // The larger window: a page of its own, allowed in a tab
    expect(verify('listEntries', { id: 'self', url: `${BASE}src/options/vault.html#id`, tab: tab(`${BASE}src/options/vault.html`) })?.kind).toBe('popup');
  });
});

describe('message schemas', () => {
  it('passes valid payloads and drops unknown keys', () => {
    expect(parsePayload('content:capture', { username: 'a', password: 'b', kind: 'login', extra: 1 })).toEqual({ username: 'a', password: 'b', kind: 'login' });
    expect(parsePayload('inline:state', {})).toEqual({});
  });
  it.each<[MessageType, unknown]>([
    ['content:capture', { username: 'a', password: 'b' }],
    ['content:capture', { username: 'a', password: 'b', kind: 'admin' }],
    ['content:capture', { username: 'a', password: 'x'.repeat(1025), kind: 'login' }],
    ['content:capture', null],
    ['content:capture', ['a', 'b']],
    ['content:outcome', { verdict: 'pending' }],
    ['content:show', { mode: 'save' }],
    ['content:show', { mode: 'passkey' }],
    ['inline:fill', { entryId: { toString: 'x' } }],
    ['inline:save', { action: 'delete' }],
    ['content:qr-region', { rect: { x: 0, y: 0, w: Infinity, h: 1 }, viewportWidth: 1, viewportHeight: 1 }],
    ['content:webauthn', { requestId: '1', kind: 'other', options: {} }],
    ['listEntries', {}],
    ['toString' as MessageType, {}],
  ])('refuses %s %j', (type, payload) => expect(parsePayload(type, payload)).toBeNull());
});

describe('pages and frames', () => {
  it('handles credentials on HTTPS and loopback only', () => {
    expect(['https://a.example/', 'http://localhost:3000/x', 'http://127.0.0.1/'].every(isSecurePage)).toBe(true);
    for (const url of ['http://a.example/', 'http://localhost.evil.example/', 'http://localhost@evil.example/', 'ftp://a.example', 'about:blank', undefined]) expect(isSecurePage(url)).toBe(false);
  });
  it('trusts only frames of the tab\'s own origin', () => {
    expect(isTrustedFrame('https://a.example', 'https://a.example/x')).toBe(true);
    for (const origin of ['https://b.example', 'https://x.a.example', 'https://a.example:8443', 'http://a.example', 'null', undefined]) expect(isTrustedFrame(origin, 'https://a.example/x')).toBe(false);
  });
  it('continues a sign-in only within one registrable domain', () => {
    expect(sameLoginSite('https://login.a.example', 'https://a.example/home')).toBe(true);
    for (const [a, b] of [['https://a.example', 'https://b.example'], ['https://a.github.io', 'https://b.github.io'], ['http://localhost:1', 'http://localhost:2'], ['https://a.example', 'http://a.example']] as const) expect(sameLoginSite(a, b)).toBe(false);
  });
});

describe('look-alike domains', () => {
  const saved = ['https://www.acmebank.example/login', 'https://münchen.example', 'http://localhost:3000'];
  it('decodes punycode like the URL parser encodes it', () => {
    for (const name of ['bücher', 'münchen', 'пример', '例え', 'acmebаnk', 'ü']) {
      expect(decodePunycode(new URL(`https://${name}.example`).hostname.split('.')[0]!.slice(4))).toBe(name);
    }
    expect(decodePunycode('99999999999')).toBeNull();
  });
  it.each(['https://acmebаnk.example', 'https://аcmeвank.example', 'https://acrnebank.example', 'https://login.acmebänk.example', 'https://acmebank.example.account.example', 'https://acmebank.example.evil.co.uk'])('recognises %s', (url) => {
    expect(lookalikeOf(url, saved)).toBe('acmebank.example');
  });
  it.each(['https://acmebank.example', 'https://eu.acmebank.example', 'https://acme.example', 'https://notacmebank.example', 'https://xn--mnchen-3ya.example', 'http://localhost:4000'])('leaves %s alone', (url) => {
    expect(lookalikeOf(url, saved)).toBeNull();
  });
});
