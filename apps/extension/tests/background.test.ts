import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from '@core/storage/adapter';
import type { UUID, VaultEntry } from '@core/types';
import { emptyEntryInput, entryMatch, type MatchedEntry } from '@core/vault';
import { rememberUse } from '@core/usage';
import { imitatedDomain, rankMatches, valuesFor } from '../src/background/credential-matcher';
import { FLOW_TTL_MS, LoginFlowManager } from '../src/background/login-flow';
import { PENDING_TTL_MS, SavePromptManager, type Sender } from '../src/background/save-prompt';
import { attachPassword } from '../src/shared/accounts';
import { evaluateOutcome, type OutcomeSignals } from '../src/shared/login-outcome';

class MemoryStore implements KeyValueStore {
  readonly data = new Map<string, unknown>();
  async get<T>(key: string) { return this.data.get(key) as T | undefined; }
  async set<T>(key: string, value: T) { this.data.set(key, structuredClone(value)); }
  async remove(key: string) { this.data.delete(key); }
  async keys(prefix = '') { return [...this.data.keys()].filter((k) => k.startsWith(prefix)); }
}
const entry = (id: string, urls: string[], more: Partial<VaultEntry> = {}): VaultEntry => ({ ...emptyEntryInput(), id: id as UUID, createdAt: '', updatedAt: '', title: id, username: id, password: `fake-${id}`, urls, ...more });

describe('CredentialMatcher', () => {
  const rank = (page: string, entries: VaultEntry[], used = {}) =>
    rankMatches(entries.map((e) => ({ match: { entry: e, quality: entryMatch(e, page, 'domain') } as MatchedEntry })), page, used).map((x) => x.match.entry.id);

  it('orders by address, origin, host and domain, then by last use', () => {
    const page = 'https://app.site.example/login';
    const list = [entry('domain', ['https://site.example']), entry('host', ['https://app.site.example:8443']), entry('origin', ['https://app.site.example']), entry('same', ['https://app.site.example/login'])];
    expect(rank(page, list)).toEqual(['same', 'origin', 'host', 'domain']);
    expect(rank(page, [entry('a', ['app.site.example']), entry('b', ['app.site.example'])], { b: 5 })).toEqual(['b', 'a']);
    expect(rank(page, list, { domain: 9 })[0]).toBe('same');
  });
  it('remembers a bounded number of uses', () => {
    let used = {};
    for (let i = 0; i < 520; i++) used = rememberUse(used, `e${i}` as UUID, i);
    expect(Object.keys(used)).toHaveLength(500);
    expect(used).toHaveProperty('e519');
    expect(used).not.toHaveProperty('e0');
  });
  it('gives out only what the page has a field for', () => {
    const e = entry('x', [], { username: 'ada', email: 'ada@test.example', customFields: [{ name: 'Company ID', value: '42', hidden: false }, { name: 'Secret', value: 'no', hidden: true }] });
    expect(valuesFor(e, { username: 'email', password: false, custom: [] })).toEqual({ username: 'ada@test.example', password: '', custom: [] });
    expect(valuesFor(e, { username: 'username', password: true, custom: [['other'], ['tenant', 'company id']] })).toEqual({ username: 'ada', password: 'fake-x', custom: [{ index: 1, value: '42' }] });
    expect(valuesFor(e, { username: 'username', password: true, custom: [['company id']] }, true)).toEqual({ username: '', password: 'fake-x', custom: [] });
  });
  it('reports an imitated domain only when nothing belongs to the page', () => {
    const e = entry('x', ['https://acmebank.example']);
    const view = { list: () => [e], matchForUrl: (u: string) => (entryMatch(e, u) === 'none' ? [] : [{ entry: e, quality: 'exact' as const }]) };
    expect(imitatedDomain('https://acrnebank.example/', view, 'host')).toBe('acmebank.example');
    expect(imitatedDomain('https://acmebank.example/', view, 'host')).toBeNull();
  });
  it('does not widen a login limited to a path when its password is updated', () => {
    const e = entry('x', ['https://site.example/team'], { matchMode: 'prefix' });
    expect(attachPassword(e, 'new', 'https://site.example', 'host', {}).urls).toEqual(['https://site.example/team']);
    expect(attachPassword(e, 'new', 'https://other.site.example', 'host', {}).urls).toEqual(['https://site.example/team', 'https://other.site.example']);
  });
});

describe('LoginFlowManager', () => {
  const setup = () => { const clock = { now: 1000 }; const store = new MemoryStore(); return { clock, store, flow: new LoginFlowManager(store, () => clock.now) }; };
  const id = 'entry' as UUID;
  it('hands the account over once, on the same site and tab', async () => {
    const { flow, store } = setup();
    await flow.begin(1, id, 'https://login.site.example');
    expect(JSON.stringify([...store.data])).not.toContain('fake-');
    expect(await flow.take(2, 'https://site.example/pw')).toBeNull();
    expect(await flow.take(1, 'https://site.example/pw')).toBe(id);
    expect(await flow.take(1, 'https://site.example/pw')).toBeNull();
  });
  it('is void on another site and after two minutes', async () => {
    const { flow, clock, store } = setup();
    await flow.begin(1, id, 'https://site.example');
    expect(await flow.take(1, 'https://evil.example/')).toBeNull();
    expect(await flow.take(1, 'https://site.example/')).toBeNull();
    await flow.begin(1, id, 'https://site.example');
    clock.now += FLOW_TTL_MS + 1;
    expect(await flow.purge()).toBe(0);
    expect(store.data.size).toBe(0);
  });
});

describe('SavePromptManager', () => {
  const from = (more: Partial<Sender> = {}): Sender => ({ tabId: 1, tabUrl: 'https://site.example/login', frameId: 0, documentId: 'A', ...more });
  const setup = () => { const clock = { now: 1000 }; const store = new MemoryStore(); return { clock, store, prompts: new SavePromptManager(store, () => clock.now) }; };
  const submit = async (p: SavePromptManager, more = {}, sender = from()) => p.hold(1, await p.merge(sender, { username: 'ada', password: 'fake-1', kind: 'login', ...more }));
  const home = { form: null, error: false, challenge: false };
  const next = from({ documentId: 'B', tabUrl: 'https://site.example/home' });
  const dead = async () => false;

  it('asks only after the sign-in was judged a success, and once', async () => {
    const { prompts } = setup();
    await submit(prompts);
    expect(await prompts.ready(1, next.tabUrl)).toBeNull();
    expect(await prompts.settle(1, next.tabUrl, 'success')).toBe(true);
    expect(await prompts.settle(1, next.tabUrl, 'success')).toBe(false);
    expect((await prompts.ready(1, next.tabUrl))?.password).toBe('fake-1');
  });
  it('forgets a failed sign-in', async () => {
    const { prompts, store } = setup();
    await submit(prompts);
    expect(await prompts.settle(1, next.tabUrl, 'failure')).toBe(false);
    expect(store.data.size).toBe(0);
  });
  it('judges the page that follows', async () => {
    const { prompts } = setup();
    await submit(prompts);
    expect(await prompts.arrive(from(), home, dead)).toBeNull(); // the same document
    expect((await prompts.arrive(next, home, dead))?.verdict).toBe('success');
    expect((await prompts.arrive(next, { ...home, form: 'login' }, dead))?.verdict).toBe('failure');
    expect((await prompts.arrive(next, { ...home, error: true }, dead))?.verdict).toBe('failure');
    expect((await prompts.arrive(next, { ...home, challenge: true }, dead))?.verdict).toBe('pending');
  });
  it('does not take an unrelated frame for the result', async () => {
    const { prompts } = setup();
    await submit(prompts, {}, from({ frameId: 5, documentId: 'F' }));
    expect(await prompts.arrive(from({ frameId: 9, documentId: 'X' }), home, dead)).toBeNull();
    expect(await prompts.arrive(next, home, async () => true)).toBeNull();
    expect((await prompts.arrive(next, home, dead))?.verdict).toBe('success');
  });
  it('joins the account name of the first step with the password of the second', async () => {
    const { prompts } = setup();
    await submit(prompts, { password: '', kind: 'username-step' });
    expect(await prompts.settle(1, next.tabUrl, 'success')).toBe(false);
    expect((await prompts.merge(next, { username: '', password: 'fake-2', kind: 'login' })).username).toBe('ada');
    const elsewhere = from({ tabUrl: 'https://evil.example/' });
    expect((await prompts.merge(elsewhere, { username: '', password: 'fake-2', kind: 'login' })).username).toBe('');
  });
  it('expires, and remembers a dismissal without keeping the password', async () => {
    const { prompts, clock, store } = setup();
    await submit(prompts);
    await prompts.settle(1, next.tabUrl, 'success');
    const p = (await prompts.get(1, next.tabUrl))!;
    await prompts.dismiss(p);
    expect(await prompts.wasDismissed(p)).toBe(true);
    expect(await prompts.wasDismissed({ ...p, password: 'other' })).toBe(false);
    clock.now += PENDING_TTL_MS + 1;
    expect(await prompts.ready(1, next.tabUrl)).toBeNull();
    clock.now += 10 * 60_000;
    expect(await prompts.purge()).toBe(0);
    expect(JSON.stringify([...store.data])).not.toContain('fake-1');
  });
});

describe('evaluateOutcome', () => {
  const base: OutcomeSignals = { kind: 'login', formGone: false, movedOn: false, navigated: false, error: false, success: false, challenge: false, cleared: false, settled: true };
  it.each<[string, Partial<OutcomeSignals>, string]>([
    ['nothing happened', {}, 'pending'],
    ['only the address changed', { movedOn: true }, 'pending'],
    ['form gone and settled', { formGone: true }, 'success'],
    ['form gone, not settled', { formGone: true, settled: false }, 'pending'],
    ['form gone at a new address', { formGone: true, movedOn: true, settled: false }, 'success'],
    ['error on the form', { error: true }, 'failure'],
    ['error elsewhere after moving on', { error: true, formGone: true, movedOn: true }, 'success'],
    ['second factor', { formGone: true, movedOn: true, challenge: true }, 'pending'],
    ['sent back to the form', { navigated: true, movedOn: true }, 'failure'],
    ['sign-in form emptied', { cleared: true }, 'pending'],
    ['change form emptied', { cleared: true, kind: 'change-password' }, 'success'],
    ['success message', { success: true }, 'success'],
    ['contradicting messages', { success: true, error: true }, 'pending'],
  ])('%s', (_name, signals, verdict) => expect(evaluateOutcome({ ...base, ...signals })).toBe(verdict));
});
