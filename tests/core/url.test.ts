import { describe, expect, it } from 'vitest';
import { hostInRpScope, matchUrl, publicSuffix, registrableDomain, sameHost, stripWww } from '../../src/core/url';

describe('Public Suffix List matching', () => {
  it('keeps ordinary sites and common country suffixes working', () => {
    expect(registrableDomain('login.mail.example.com')).toBe('example.com');
    expect(registrableDomain('a.b.example.com.tr')).toBe('example.com.tr');
    expect(registrableDomain('www.bbc.co.uk')).toBe('bbc.co.uk');
    expect(registrableDomain('example.com')).toBe('example.com');
    expect(matchUrl('https://accounts.google.com', 'https://mail.google.com', 'domain')).toBe('domain');
    expect(matchUrl('example.com', 'https://evil-example.com', 'domain')).toBe('none');
  });

  it('separates registrants under suffixes the old hand-written list missed', () => {
    expect(registrableDomain('login.mybank.com.sg')).toBe('mybank.com.sg');
    expect(matchUrl('https://mybank.com.sg', 'https://attacker.com.sg', 'domain')).toBe('none');
    expect(matchUrl('https://shop.co.id', 'https://other.co.id', 'domain')).toBe('none');
    expect(matchUrl('https://bank.com.my', 'https://phish.com.my', 'domain')).toBe('none');
  });

  it('treats shared-hosting tenants as different sites', () => {
    expect(matchUrl('https://victim.web.app', 'https://attacker.web.app', 'domain')).toBe('none');
    expect(matchUrl('https://victim.firebaseapp.com', 'https://attacker.firebaseapp.com', 'domain')).toBe('none');
    expect(matchUrl('https://victim.blogspot.com', 'https://attacker.blogspot.com', 'domain')).toBe('none');
    expect(matchUrl('https://victim.s3.amazonaws.com', 'https://attacker.s3.amazonaws.com', 'domain')).toBe('none');
    expect(matchUrl('https://victim.github.io', 'https://attacker.github.io', 'domain')).toBe('none');
    expect(matchUrl('https://app.victim.web.app', 'https://victim.web.app', 'domain')).toBe('domain');
  });

  it('follows wildcard and exception rules', () => {
    // *.ck is a rule and !www.ck an exception
    expect(publicSuffix('foo.ck')).toBe('foo.ck');
    expect(registrableDomain('a.foo.ck')).toBe('a.foo.ck');
    expect(publicSuffix('www.ck')).toBe('ck');
    expect(registrableDomain('www.ck')).toBe('www.ck');
    // *.kawasaki.jp with !city.kawasaki.jp
    expect(registrableDomain('www.city.kawasaki.jp')).toBe('city.kawasaki.jp');
    expect(registrableDomain('a.b.kawasaki.jp')).toBe('a.b.kawasaki.jp');
  });

  it('leaves a bare public suffix, unknown TLDs, IPs and localhost alone', () => {
    expect(registrableDomain('co.uk')).toBe('co.uk');
    expect(registrableDomain('web.app')).toBe('web.app');
    expect(registrableDomain('a.b.unknown-tld-xyz')).toBe('b.unknown-tld-xyz');
    expect(registrableDomain('192.168.1.10')).toBe('192.168.1.10');
    expect(registrableDomain('localhost')).toBe('localhost');
  });

  it('matches internationalised names in their punycode form', () => {
    // 公司.cn is a public suffix
    expect(publicSuffix('example.xn--55qx5d.cn')).toBe('xn--55qx5d.cn');
    expect(matchUrl('https://a.xn--55qx5d.cn', 'https://b.xn--55qx5d.cn', 'domain')).toBe('none');
  });
});

describe('host matching (default)', () => {
  it('matches only the saved host and its www. twin', () => {
    expect(matchUrl('https://a.bc.com/login', 'https://a.bc.com/x')).toBe('exact');
    expect(matchUrl('https://a.bc.com', 'https://b.bc.com')).toBe('none');
    expect(matchUrl('https://bc.com', 'https://a.bc.com')).toBe('none');
    expect(matchUrl('https://a.bc.com', 'https://bc.com')).toBe('none');
    expect(matchUrl('https://www.bc.com', 'https://bc.com')).toBe('exact');
    expect(matchUrl('bc.com', 'https://www.bc.com/login')).toBe('exact');
    expect(matchUrl('https://bc.com', 'https://www.a.bc.com')).toBe('none');
  });

  it('whole-domain matching is opt-in and still follows the Public Suffix List', () => {
    expect(matchUrl('https://a.bc.com', 'https://b.bc.com', 'domain')).toBe('domain');
    expect(matchUrl('https://a.bc.com', 'https://b.bc.com', 'host')).toBe('none');
    expect(matchUrl('https://victim.github.io', 'https://attacker.github.io', 'domain')).toBe('none');
  });

  it('never treats a public suffix as the www. twin of a tenant', () => {
    expect(stripWww('www.example.com')).toBe('example.com');
    expect(stripWww('www.github.io')).toBe('www.github.io');
    expect(stripWww('www.co.uk')).toBe('www.co.uk');
    expect(matchUrl('https://www.github.io', 'https://github.io')).toBe('none');
    expect(sameHost('www.bbc.co.uk', 'bbc.co.uk')).toBe(true);
  });

  it('scopes hosts to a WebAuthn RP ID', () => {
    expect(hostInRpScope('example.com', 'example.com')).toBe(true);
    expect(hostInRpScope('login.example.com', 'example.com')).toBe(true);
    expect(hostInRpScope('evilexample.com', 'example.com')).toBe(false);
    expect(hostInRpScope('example.com', 'login.example.com')).toBe(false);
  });
});

describe('strict match modes', () => {
  const m = (saved: string, page: string, mode: 'origin' | 'prefix' | 'exact') => matchUrl(saved, page, mode) !== 'none';
  it('origin: scheme, host and port must be identical', () => {
    expect(m('https://a.example/x', 'https://a.example/y', 'origin')).toBe(true);
    for (const page of ['https://www.a.example/', 'https://a.example:8443/', 'http://a.example/']) expect(m('https://a.example', page, 'origin')).toBe(false);
  });
  it('prefix: ends at a path segment', () => {
    expect(m('https://a.example/team', 'https://a.example/team', 'prefix')).toBe(true);
    expect(m('https://a.example/team/', 'https://a.example/team/login?x=1', 'prefix')).toBe(true);
    expect(m('https://a.example', 'https://a.example/any', 'prefix')).toBe(true);
    for (const page of ['https://a.example/teammate', 'https://a.example/team/../admin', 'https://b.example/team']) expect(m('https://a.example/team', page, 'prefix')).toBe(false);
  });
  it('exact: path, and the query when one was saved', () => {
    expect(m('https://a.example/in', 'https://a.example/in?next=1#x', 'exact')).toBe(true);
    expect(m('https://a.example/in?org=1', 'https://a.example/in?org=2', 'exact')).toBe(false);
    expect(m('https://a.example/in', 'https://a.example/in/2', 'exact')).toBe(false);
  });
});
