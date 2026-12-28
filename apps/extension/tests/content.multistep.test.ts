// @vitest-environment happy-dom
/**
 * Çok adımlı giriş (Google benzeri), otomatik gönderme açık:
 * kart "Giriş yap" → e-posta dolar → "İleri"ye kendisi basar → şifre adımı
 * görünür olunca şifre dolar → "Giriş yap"a kendisi basar.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

type Listener = (msg: unknown, sender: { id: string }, respond: (r: unknown) => void) => void;
const listeners: Listener[] = [];
let followupPassword: string | null = null;
const clicks: string[] = [];

function deliver<T>(msg: unknown): Promise<T> {
  return new Promise((resolve) => listeners[0]!(msg, { id: 'ext' }, resolve as (r: unknown) => void));
}
const $ = <T extends HTMLElement = HTMLInputElement>(id: string): T => document.getElementById(id) as T;

beforeAll(async () => {
  // happy-dom yerleşim hesaplamaz; görünürlüğü .hidden sınıfına göre taklit et
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const hidden = this.closest('.hidden') !== null;
    return { width: hidden ? 0 : 200, height: hidden ? 0 : 30, right: 200, bottom: 30 } as DOMRect;
  };
  // Google gibi: form yok, düğmeler div içinde
  document.body.innerHTML = `
    <div id="s1">
      <input id="email" type="email" autocomplete="username" />
      <button id="forgot" type="button">E-postanızı mı unuttunuz?</button>
      <button id="next" type="button"><span>İleri</span></button>
    </div>
    <input id="trap" type="password" name="hiddenPassword" tabindex="-1" aria-hidden="true" />
    <div id="s2" class="hidden">
      <input id="pw" type="password" autocomplete="current-password" />
      <button id="signin" type="button">Giriş yap</button>
    </div>`;
  $('forgot').onclick = () => clicks.push('forgot');
  $('next').onclick = () => {
    clicks.push('next');
    $('s1').classList.add('hidden');
    $('s2').classList.remove('hidden');
  };
  $('signin').onclick = () => clicks.push('signin');

  (globalThis as unknown as { chrome: unknown }).chrome = {
    runtime: {
      id: 'ext',
      getURL: (p: string) => `chrome-extension://ext/${p}`,
      onMessage: { addListener: (fn: Listener) => listeners.push(fn) },
      sendMessage: vi.fn(async (m: { type: string }) => {
        if (m.type === 'content:followup') {
          if (!followupPassword) return { ok: true, data: { filled: false } };
          const r = await deliver<{ filled: boolean }>({ type: 'op:fill', origin: location.origin, username: '', password: followupPassword, submit: true });
          followupPassword = null;
          return { ok: true, data: { filled: r.filled } };
        }
        return { ok: true, data: { mode: null } };
      }),
    },
  };
  await import('../src/content/content');
});

describe('content script — çok adımlı giriş + otomatik gönderme', () => {
  it('e-posta → İleri → şifre → Giriş yap', async () => {
    const r = await deliver<{ filled: boolean; password: boolean }>({
      type: 'op:fill',
      origin: location.origin,
      awaitPassword: true,
      username: 'ali@gmail.com',
      password: 'S3cret!pass',
      submit: true,
    });
    expect(r).toEqual({ filled: true, password: false });
    expect($('email').value).toBe('ali@gmail.com');
    followupPassword = 'S3cret!pass'; // background'un tutacağı "devam" kaydı

    // "İleri" otomatik tıklanır → şifre adımı açılır → şifre dolar → "Giriş yap" tıklanır
    await vi.waitFor(() => expect(clicks).toEqual(['next', 'signin']), { timeout: 3000 });
    expect($('pw').value).toBe('S3cret!pass');
    expect($('trap').value).toBe('');
    expect(clicks).not.toContain('forgot');
  });
});
