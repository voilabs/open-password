// @vitest-environment happy-dom
/**
 * "Giriş yap" kartı yalnızca gerçek giriş formlarında çıkmalı;
 * bülten, arama, iletişim ve kayıt formlarında çıkmamalı.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = function () {
    return { width: 200, height: 30, right: 200, bottom: 30, top: 0, left: 0 } as DOMRect;
  };
  (globalThis as unknown as { chrome: unknown }).chrome = {
    runtime: {
      id: 'ext',
      // happy-dom cannot navigate an iframe to a chrome-extension URL.
      getURL: (p: string) => p ? 'about:blank' : 'chrome-extension://ext/',
      onMessage: { addListener: () => undefined },
      // Background her zaman "kayıt var, göster" desin; karar content script'in form tespitine kalsın
      sendMessage: vi.fn(async () => ({ ok: true, data: { mode: 'fill' } })),
    },
  };
});

beforeEach(() => {
  vi.resetModules();
  for (const c of [...document.documentElement.children]) if (c.tagName === 'DIV') c.remove();
  (window as Window & { __openPasswordInjected?: boolean }).__openPasswordInjected = false;
});

async function cardShownFor(html: string): Promise<boolean> {
  document.body.innerHTML = html;
  await import('../src/content/content');
  await new Promise((r) => setTimeout(r, 50));
  return [...document.documentElement.children].some((c) => c.tagName === 'DIV' && (c as HTMLElement).style.zIndex === '2147483647');
}

describe('giriş formu tespiti', () => {
  it('klasik giriş formu → kart çıkar', async () => {
    expect(
      await cardShownFor(`<form><input type="text" autocomplete="username"><input type="password" autocomplete="current-password"><button type="submit">Giriş yap</button></form>`),
    ).toBe(true);
  });

  it('çok adımlı ilk adım (e-posta + İleri) → kart çıkar', async () => {
    expect(await cardShownFor(`<div><input type="email" autocomplete="username"><button>İleri</button></div>`)).toBe(true);
  });

  it('giriş formunun yanındaki kurtarma ve kayıt bağlantıları İleri düğmesini gizlemez', async () => {
    expect(await cardShownFor(`<form>
      <input type="email" autocomplete="username webauthn">
      <button type="button">Forgot your username?</button>
      <button type="submit">Next</button>
      <a role="button">Create an account</a>
    </form>`)).toBe(true);
  });

  it('kayıt formundaki ikincil giriş bağlantısı doldurma kartı açmaz', async () => {
    expect(await cardShownFor(`<form>
      <input type="email" autocomplete="username">
      <button type="submit">Create an account</button><a role="button">Sign in</a>
    </form>`)).toBe(false);
  });

  it('bülten aboneliği (e-posta + Abone ol) → kart ÇIKMAZ', async () => {
    expect(await cardShownFor(`<form><input type="email" name="email" placeholder="E-posta adresiniz"><button>Abone ol</button></form>`)).toBe(false);
  });

  it('arama kutusu → kart ÇIKMAZ', async () => {
    expect(await cardShownFor(`<form role="search"><input type="search" name="q"><button>Ara</button></form>`)).toBe(false);
  });

  it('iletişim formu (çok alan) → kart ÇIKMAZ', async () => {
    expect(
      await cardShownFor(
        `<form><input type="text" name="name"><input type="email" name="email"><input type="tel" name="phone"><input type="text" name="subject"><button>Gönder</button></form>`,
      ),
    ).toBe(false);
  });

  it('kayıt formu (yeni şifre + tekrar) → doldurma kartı ÇIKMAZ', async () => {
    expect(
      await cardShownFor(
        `<form><input type="email" autocomplete="email"><input type="password" autocomplete="new-password"><input type="password" autocomplete="new-password"><button>Hesap oluştur</button></form>`,
      ),
    ).toBe(false);
  });

  it('tek şifre alanlı kayıt formu ("Kaydol") → doldurma kartı ÇIKMAZ', async () => {
    expect(
      await cardShownFor(`<form><input type="email" name="email"><input type="password" name="password"><button type="submit">Kaydol</button></form>`),
    ).toBe(false);
  });

  it('profil ayarları (kullanıcı adı + Kaydet) → kart ÇIKMAZ', async () => {
    expect(await cardShownFor(`<form><input type="text" autocomplete="username" value="ali"><button>Değişiklikleri kaydet</button></form>`)).toBe(false);
  });

  it('şifre alanı olmayan sayfa (yalnızca metin alanı) → kart ÇIKMAZ', async () => {
    expect(await cardShownFor(`<main><input type="text" name="title"><textarea></textarea><button>Yayınla</button></main>`)).toBe(false);
  });

  it('tek şifre alanlı giriş formu (autocomplete yok) → kart çıkar', async () => {
    expect(
      await cardShownFor(`<form><input type="email" name="email"><input type="password" name="password"><button type="submit">Giriş yap</button></form>`),
    ).toBe(true);
  });
});
