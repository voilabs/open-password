// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectForms } from '../src/content/form-classifier';
import { submitForm } from './submit-event';

type Listener = (command: unknown, sender: { id: string }, reply: (res: unknown) => void) => void;
let listener: Listener;
const captures: unknown[] = [];
const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const submit = (id: string) => submitForm(document.getElementById(id)!);
function send(command: unknown) {
  return new Promise((resolve) => listener(command, { id: 'ext' }, resolve));
}
const fill = () => send({ type: 'op:fill', origin: location.origin, username: 'ali', password: 'test-password' });

beforeAll(async () => {
  HTMLElement.prototype.getBoundingClientRect = () => ({ width: 200, height: 30, right: 200, bottom: 30 } as DOMRect);
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'ext',
      getURL: () => 'about:blank',
      onMessage: { addListener: (fn: Listener) => { listener = fn; } },
      sendMessage: async (m: { type: string; payload: unknown }) => {
        if (m.type === 'content:capture') captures.push(m.payload);
        return { ok: true, data: { mode: null } };
      },
    },
  });
  await import('../src/content/content');
});

beforeEach(() => {
  document.body.innerHTML = '';
  captures.length = 0;
});

describe('scope and submission', () => {
  it('isolates signup, login and search in the same document', async () => {
    document.body.innerHTML = `
      <form id="signup"><input type="email" value="new@example.org"><input id="new" type="password" autocomplete="new-password" value="other"><button>Kaydol</button></form>
      <form id="login"><input id="user" autocomplete="username webauthn"><input id="pass" type="password"><button>Giriş yap</button></form>
      <form id="search"><input type="search"><button>Ara</button></form>`;
    submit('search');
    expect(captures).toEqual([]);
    expect(await fill()).toEqual({ filled: true, password: true });
    expect(input('new').value).toBe('other');
    expect(input('user').value).toBe('ali');
    expect(input('pass').value).toBe('test-password');
    submit('login');
    expect(captures).toEqual([]);
    input('pass').value = 'edited';
    submit('login');
    expect(captures).toEqual([{ username: 'ali', password: 'edited', kind: 'login' }]);
    submit('signup');
    expect(captures[1]).toEqual({ username: 'new@example.org', password: 'other', kind: 'signup' });
  });

  it('respects the focused form and ignores Enter in an unrelated widget', async () => {
    document.body.innerHTML = `
      <form><input type="password" id="first" autocomplete="current-password" value="unchanged"></form>
      <form><input type="password" id="second" autocomplete="current-password"></form>
      <input type="search" id="query">`;
    input('second').focus();
    await fill();
    expect(input('first').value).toBe('unchanged');
    expect(input('second').value).toBe('test-password');
    input('query').focus();
    input('query').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(await fill()).toEqual({ filled: false, password: false });
    expect(captures).toEqual([]);
  });

  it('uses only confirmed new passwords on a change form', async () => {
    document.body.innerHTML = `
      <form id="change">
        <input type="password" id="old" autocomplete="current-password" value="old">
        <input type="password" id="new" autocomplete="new-password" value="one">
        <input type="password" id="again" autocomplete="new-password" value="two">
        <button>Kaydet</button>
      </form>
      <form><input type="password" id="other" autocomplete="new-password"></form>`;
    submit('change');
    expect(captures).toEqual([]);
    expect(await fill()).toEqual({ filled: false, password: false });
    input('new').focus();
    expect(await send({ type: 'op:fill-new-password', origin: location.origin, password: 'generated' })).toEqual({ filled: true });
    expect(['old', 'new', 'again', 'other'].map((id) => input(id).value)).toEqual(['old', 'generated', 'generated', '']);
    submit('change');
    expect(captures).toEqual([{ username: '', password: 'generated', kind: 'change-password', currentPassword: 'old' }]);
  });

  it('waits for native form validation before capturing', () => {
    document.body.innerHTML = '<form><input type="email" required><input type="password" value="bad"><button>Sign in</button></form>';
    document.querySelector('button')!.click();
    expect(captures).toEqual([]);
  });

  it('checks the original password when only the confirmation is labelled on signup', () => {
    document.body.innerHTML = '<form id="signup"><input type="password" value="one"><input type="password" name="confirmPassword" value="two"><button>Sign up</button></form>';
    submit('signup');
    expect(captures).toEqual([]);
    expect(detectForms()[0]?.newPasswords).toHaveLength(2);
  });

  it('keeps the username step for JS logins and ignores newsletter and profile steps', () => {
    document.body.innerHTML = `
      <form id="profile"><input autocomplete="username" value="profile"><button>Save</button></form>
      <form id="news"><input type="email" value="news@example.org"><button>Subscribe</button></form>
      <div><input autocomplete="username" value="js-user"><button type="button">İleri</button></div>`;
    submit('profile');
    submit('news');
    document.querySelector<HTMLButtonElement>('div button')!.click();
    expect(captures).toEqual([{ username: 'js-user', password: '', kind: 'username-step' }]);
  });

  it.each([
    '<input type="password" autocomplete="cc-csc" name="cvv">',
    '<input type="password" name="apiKey">',
    '<input type="password" name="pin" maxlength="4">',
    '<input type="password" autocomplete="current-password"><button>Delete account</button>',
    '<input type="password" placeholder="Confirm password"><button>Delete account</button>',
    '<div style="opacity:0"><input type="password" autocomplete="current-password"></div>',
  ])('skips non-login or invisible fields %s', async (html) => {
    document.body.innerHTML = '<form id="f">' + html + '</form>';
    for (const el of document.querySelectorAll('input')) el.value = 'private';
    expect(await fill()).toEqual({ filled: false, password: false });
    submit('f');
    expect(captures).toEqual([]);
  });
});

describe('one-time codes', () => {
  it.each(['code', 'kod', 'token', 'pin', 'shippingCode', 'productCode', 'coupon_code', 'recovery_code', 'postalCode', 'securityQuestion', 'emailVerificationCode', 'smsOtp'])(
    'does not treat %s as an OTP based on length or numeric input alone', (name) => {
      document.body.innerHTML = '<input name="' + name + '" inputmode="numeric" maxlength="6">';
      expect(detectForms()[0]?.otpGroups).toEqual([]);
    },
  );

  it('ignores credit card security codes even when labelled as a security code', () => {
    document.body.innerHTML = '<form><input autocomplete="cc-number"><input placeholder="Security code" maxlength="4"></form>';
    expect(detectForms()[0]?.otpGroups).toEqual([]);
  });

  it('does not offer codes in authenticator setup fields', () => {
    document.body.innerHTML = '<form><input name="totp_secret"><input aria-label="Authenticator name"></form>';
    expect(detectForms()[0]?.otpGroups).toEqual([]);
  });

  it('uses labels and prevents masked OTPs from being saved or filled as passwords', async () => {
    document.body.innerHTML = '<form id="f"><label for="masked">Doğrulama kodu</label><input type="password" id="masked" maxlength="6"><button>Doğrula</button></form>';
    expect(await fill()).toEqual({ filled: false, password: false });
    expect(await send({ type: 'op:fill-otp', origin: location.origin, code: '012345' })).toEqual({ filled: true });
    expect(input('masked').value).toBe('012345');
    submit('f');
    expect(captures).toEqual([]);
  });

  it('requires focus when multiple code fields share one form', async () => {
    document.body.innerHTML = '<form><input id="a" autocomplete="one-time-code"><input id="b" autocomplete="one-time-code"></form>';
    const command = { type: 'op:fill-otp', origin: location.origin, code: '012345' };
    expect(await send(command)).toEqual({ filled: false });
    input('b').focus();
    expect(await send(command)).toEqual({ filled: true });
    expect(input('a').value).toBe('');
    expect(input('b').value).toBe('012345');
    input('a').focus();
    expect(await send({ ...command, code: '987654' })).toEqual({ filled: true });
    expect(input('a').value).toBe('987654');
    expect(input('b').value).toBe('012345');
  });

  it('rejects unrelated groups and mismatched lengths, never splitting a code across forms', async () => {
    const boxes = '<input maxlength="1" inputmode="numeric">'.repeat(4);
    document.body.innerHTML = '<form>' + boxes + '</form><form class="otp">' + boxes + '</form>';
    expect(detectForms().map((f) => f.otpGroups[0]?.length ?? 0)).toEqual([0, 4]);
    expect(await send({ type: 'op:fill-otp', origin: location.origin, code: '123456' })).toEqual({ filled: false });
    expect([...document.querySelectorAll('input')].every((el) => !el.value)).toBe(true);
  });
});
