// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { submitForm } from './submit-event';

it('tracks a login, a masked code challenge and a pending save across SPA steps', async () => {
  HTMLElement.prototype.getBoundingClientRect = () => ({ width: 200, height: 30, right: 200, bottom: 30 } as DOMRect);
  const modes: string[] = [];
  let pending = false;
  let receive!: (msg: unknown, sender: { id: string }, reply: () => void) => void;
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'ext',
      getURL: (path: string) => {
        if (path) modes.push(new URLSearchParams(path.split('?')[1]).get('mode')!);
        return 'about:blank';
      },
      onMessage: { addListener: (fn: typeof receive) => { receive = fn; } },
      sendMessage: async (m: { type: string; payload: { otp?: boolean } }) => {
        const mode = m.payload.otp ? 'otp' : pending ? 'save' : 'fill';
        return { ok: true, data: { mode } };
      },
    },
  });
  document.body.innerHTML = `
    <form id="login"><input type="password" autocomplete="current-password"></form>
    <form id="challenge" hidden><input type="password" autocomplete="one-time-code"></form>
    <input id="search" type="search">`;
  await import('../src/content/content');
  await vi.waitFor(() => expect(modes).toEqual(['fill']));
  document.getElementById('search')!.focus();
  await vi.waitFor(() => expect(document.documentElement.querySelector(':scope > div')).toBeNull());
  document.getElementById('search')!.blur();
  document.getElementById('login')!.hidden = true;
  document.getElementById('challenge')!.hidden = false;
  pending = true;
  await vi.waitFor(() => expect(modes).toEqual(['fill', 'otp']));
  receive({ type: 'op:inline-show', mode: 'save' }, { id: 'ext' }, () => {});
  expect(modes.at(-1)).toBe('otp');
  receive({ type: 'op:inline-close', done: true }, { id: 'ext' }, () => {});
  await vi.waitFor(() => expect(modes).toEqual(['fill', 'otp', 'save']));
  pending = false;
  receive({ type: 'op:inline-close', done: true }, { id: 'ext' }, () => {});
  const next = document.createElement('input');
  next.autocomplete = 'one-time-code';
  document.body.append(next);
  next.focus();
  await vi.waitFor(() => expect(modes.at(-1)).toBe('otp'));

  receive({ type: 'op:inline-close', done: true }, { id: 'ext' }, () => {});
  const short = document.createElement('input');
  short.autocomplete = 'one-time-code';
  short.maxLength = 4;
  document.body.append(short);
  short.focus();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(modes).toEqual(['fill', 'otp', 'save', 'otp']);

  document.body.innerHTML = '<form><input type="password" autocomplete="current-password" value="edited"></form>';
  const form = document.querySelector('form')!;
  submitForm(form);
  pending = true;
  receive({ type: 'op:inline-show', mode: 'save' }, { id: 'ext' }, () => {});
  await vi.waitFor(() => expect(modes.at(-1)).toBe('save'));
  pending = false;
  receive({ type: 'op:inline-close', done: true }, { id: 'ext' }, () => {});
  form.querySelector('input')!.focus();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(modes).toEqual(['fill', 'otp', 'save', 'otp', 'save']);
});
