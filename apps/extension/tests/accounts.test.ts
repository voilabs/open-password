/**
 * "Which account?" when saving a password or passkey: which entries are offered, which one is
 * pre-selected, and what attaching does to the chosen entry.
 */
import { describe, expect, it } from 'vitest';
import type { PasskeyCredential, UUID, VaultEntry } from '@core/types';
import { emptyEntryInput } from '@core/vault';
import { attachPasskey, attachPassword, passkeyCandidates, passwordCandidates, type OwnedEntry } from '../src/shared/accounts';

let n = 0;
function owned(p: Partial<VaultEntry>, vaultId = 'default'): OwnedEntry {
  n++;
  const entry: VaultEntry = {
    ...emptyEntryInput(),
    id: `e${n}` as UUID,
    title: `Entry ${n}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: `2026-02-${String(n).padStart(2, '0')}T00:00:00.000Z`,
    ...p,
  };
  return { entry, vaultId };
}

const credential = (p: Partial<PasskeyCredential> = {}): PasskeyCredential => ({
  credentialId: 'new-cred',
  rpId: 'example.com',
  rpName: 'Example',
  userHandle: 'handle-1',
  userName: 'me@x.com',
  userDisplayName: 'Me',
  privateKey: 'pk',
  alg: -7,
  createdAt: '2026-03-01T00:00:00.000Z',
  ...p,
});

describe('passkey save: choose an account', () => {
  const mail = owned({ title: 'Example (mail)', username: '', email: 'me@x.com', urls: ['https://accounts.example.com/login'] });
  const other = owned({ title: 'Example (work)', username: 'work-user', urls: ['https://example.com'] }, 'work');
  const sibling = owned({ title: 'Sub', username: 'me@x.com', urls: ['https://shop.other.com'] });
  const lookalike = owned({ title: 'Evil', username: 'me@x.com', urls: ['https://evilexample.com'] });

  it('offers the logins within the RP ID scope and pre-selects the matching user name', () => {
    const { candidates, suggestedEntryId } = passkeyCandidates([mail, other, sibling, lookalike].map((x) => x), 'example.com', 'https://example.com', ['me@x.com', 'Me']);
    expect(candidates.map((c) => c.id)).toEqual([mail.entry.id, other.entry.id]);
    expect(suggestedEntryId).toBe(mail.entry.id);
    expect(candidates[1]!.vaultId).toBe('work');
  });

  it('pre-selects by display name too, and nothing when no account matches', () => {
    expect(passkeyCandidates([mail, other], 'example.com', 'https://example.com', ['someone', 'work-user']).suggestedEntryId).toBe(other.entry.id);
    expect(passkeyCandidates([mail, other], 'example.com', 'https://example.com', ['nobody', '']).suggestedEntryId).toBeNull();
  });

  it('a narrower RP ID does not offer the parent domain', () => {
    expect(passkeyCandidates([mail, other], 'accounts.example.com', 'https://accounts.example.com', ['me@x.com']).candidates.map((c) => c.id)).toEqual([mail.entry.id]);
  });

  it('attaching keeps the password and replaces an older passkey of the same account', () => {
    const e = owned({
      username: '',
      email: 'me@x.com',
      password: 'secret',
      urls: ['https://accounts.example.com'],
      passkeys: [credential({ credentialId: 'old', userHandle: 'handle-1' }), credential({ credentialId: 'keep', userHandle: 'handle-2' })],
    }).entry;
    const out = attachPasskey(e, credential(), 'https://example.com', 'host');
    expect(out.password).toBe('secret');
    expect(out.passkeys?.map((p) => p.credentialId)).toEqual(['keep', 'new-cred']);
    expect(out.urls).toEqual(['https://accounts.example.com', 'https://example.com']);
    expect(out.username).toBe(''); // the e-mail field already names the account
    expect((out as Partial<VaultEntry>).id).toBeUndefined();
  });

  it('fills an empty account name from the passkey and does not repeat a matching URL', () => {
    const e = owned({ username: '', urls: ['https://www.example.com'] }).entry;
    const out = attachPasskey(e, credential(), 'https://example.com', 'host');
    expect(out.username).toBe('me@x.com');
    expect(out.urls).toEqual(['https://www.example.com']);
  });
});

describe('password save: choose an account', () => {
  const root = owned({ title: 'Root', username: 'ali', urls: ['https://bc.com'] });
  const sub = owned({ title: 'A', username: 'veli', urls: ['https://a.bc.com'] });
  const unrelated = owned({ title: 'X', username: 'ali', urls: ['https://xyz.com'] });

  it('offers every login of the registrable domain, matching account first', () => {
    const r = passwordCandidates([root, sub, unrelated], 'https://b.bc.com/login', 'ALI');
    expect(r.candidates.map((c) => c.id)).toEqual([root.entry.id, sub.entry.id]);
    expect(r.suggestedEntryId).toBe(root.entry.id);
  });

  it('prefers the exact host when no account name matches, but suggests nothing', () => {
    const r = passwordCandidates([root, sub], 'https://a.bc.com', 'new-user');
    expect(r.candidates[0]!.id).toBe(sub.entry.id);
    expect(r.suggestedEntryId).toBeNull();
  });

  it('attaching sets the new password, adds the page and keeps the title', () => {
    const out = attachPassword(sub.entry, 'n3w', 'https://b.bc.com', 'host', { username: 'veli' });
    expect(out.password).toBe('n3w');
    expect(out.title).toBe('A');
    expect(out.urls).toEqual(['https://a.bc.com', 'https://b.bc.com']);
    expect(out.username).toBe('veli');
  });

  it('does not add the page when the entry already applies to the whole domain', () => {
    const out = attachPassword({ ...sub.entry, matchMode: 'domain' }, 'n3w', 'https://b.bc.com', 'host', {});
    expect(out.urls).toEqual(['https://a.bc.com']);
    expect(out.matchMode).toBe('domain');
  });
});

describe('account list: one row per account', () => {
  it('lists an entry once even when its vault is listed twice, and folds exact copies', () => {
    const a = owned({ title: 'github.com', username: 'clqu', password: 'p1', urls: ['https://github.com'] });
    const copy = owned({ title: 'github.com', username: 'clqu', password: 'p1', urls: ['https://github.com/'] });
    const blank = owned({ title: 'github.com', username: '', password: 'x', urls: ['https://github.com'] });
    const { candidates, suggestedEntryId } = passwordCandidates([a, copy, blank, a, blank], 'https://github.com/login', 'clqu');
    expect(candidates.map((c) => c.id)).toEqual([copy.entry.id, blank.entry.id]);
    expect(suggestedEntryId).toBe(copy.entry.id);
    expect(candidates[0]!.updatedAt).toBe(copy.entry.updatedAt);
  });

  it('keeps accounts that differ in password or passkeys', () => {
    const a = owned({ title: 'GitHub', username: 'clqu', password: 'p1', urls: ['https://github.com'] });
    const b = owned({ title: 'GitHub', username: 'clqu', password: 'p2', urls: ['https://github.com'] });
    expect(passwordCandidates([a, b], 'https://github.com', 'clqu').candidates).toHaveLength(2);
  });
});
