// @vitest-environment happy-dom
/** 2FA kod alanı tespiti ve doldurma: tek kutu, 6 ayrı kutu, kupon alanı (elenmeli). */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (msg: unknown, sender: { id: string }, respond: (r: unknown) => void) => void;
let listener: Listener | null = null;
const checks: Array<{ otp?: boolean }> = [];

beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = function () {
    return { width: 200, height: 30, right: 200, bottom: 30, top: 0, left: 0 } as DOMRect;
  };
  (globalThis as unknown as { chrome: unknown }).chrome = {
    runtime: {
      id: 'ext',
      getURL: (p: string) => `chrome-extension://ext/${p}`,
      onMessage: { addListener: (fn: Listener) => (listener = fn) },
      sendMessage: vi.fn(async (m: { type: string; payload: { otp?: boolean } }) => {
        if (m.type === 'inline:check') checks.push(m.payload);
        return { ok: true, data: { mode: null } };
      }),
    },
  };
});

beforeEach(() => {
  vi.resetModules();
  checks.length = 0;
  (window as Window & { __openPasswordInjected?: boolean }).__openPasswordInjected = false;
});

async function load(html: string): Promise<void> {
  document.body.innerHTML = html;
  await import('../src/content/content');
  await new Promise((r) => setTimeout(r, 30));
}

const fillOtp = (code: string): Promise<{ filled: boolean }> =>
  new Promise((resolve) => listener!({ type: 'op:fill-otp', origin: location.origin, code, submit: false }, { id: 'ext' }, resolve as (r: unknown) => void));

describe('2FA kod alanı', () => {
  it('tek kutu (one-time-code) algılanır ve doldurulur', async () => {
    await load(`<form><input id="c" type="text" inputmode="numeric" autocomplete="one-time-code"><button>Doğrula</button></form>`);
    expect(checks[0]).toEqual({ otp: true });
    expect(await fillOtp('123456')).toEqual({ filled: true });
    expect((document.getElementById('c') as HTMLInputElement).value).toBe('123456');
  });

  it('6 ayrı kutu tek tek doldurulur', async () => {
    await load(`<div class="otp">${[0, 1, 2, 3, 4, 5].map((i) => `<input id="d${i}" type="text" maxlength="1">`).join('')}</div>`);
    expect(checks[0]).toEqual({ otp: true });
    await fillOtp('987654');
    expect([0, 1, 2, 3, 4, 5].map((i) => (document.getElementById(`d${i}`) as HTMLInputElement).value).join('')).toBe('987654');
  });

  it('isimden algılama (name="totp", maxlength=6)', async () => {
    await load(`<input name="totp" maxlength="6" placeholder="Doğrulama kodu">`);
    expect(checks[0]).toEqual({ otp: true });
  });

  it('kupon / posta kodu alanı 2FA sayılmaz', async () => {
    await load(`<form><input name="coupon_code" maxlength="8" placeholder="Kupon kodu"><input name="zip_code" maxlength="5"><button>Uygula</button></form>`);
    expect(checks[0]).toEqual({ otp: false });
  });
});
