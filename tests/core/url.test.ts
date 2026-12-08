import { describe, expect, it } from 'vitest';
import { matchUrl, publicSuffix, registrableDomain } from '../../src/core/url';

describe('Public Suffix List matching', () => {
  it('keeps ordinary sites and common country suffixes working', () => {
    expect(registrableDomain('login.mail.example.com')).toBe('example.com');
    expect(registrableDomain('a.b.example.com.tr')).toBe('example.com.tr');
    expect(registrableDomain('www.bbc.co.uk')).toBe('bbc.co.uk');
    expect(registrableDomain('example.com')).toBe('example.com');
    expect(matchUrl('https://accounts.google.com', 'https://mail.google.com')).toBe('domain');
    expect(matchUrl('example.com', 'https://evil-example.com')).toBe('none');
  });

  it('separates registrants under suffixes the old hand-written list missed', () => {
    expect(registrableDomain('login.mybank.com.sg')).toBe('mybank.com.sg');
    expect(matchUrl('https://mybank.com.sg', 'https://attacker.com.sg')).toBe('none');
    expect(matchUrl('https://shop.co.id', 'https://other.co.id')).toBe('none');
    expect(matchUrl('https://bank.com.my', 'https://phish.com.my')).toBe('none');
  });

  it('treats shared-hosting tenants as different sites', () => {
    expect(matchUrl('https://victim.web.app', 'https://attacker.web.app')).toBe('none');
    expect(matchUrl('https://victim.firebaseapp.com', 'https://attacker.firebaseapp.com')).toBe('none');
    expect(matchUrl('https://victim.blogspot.com', 'https://attacker.blogspot.com')).toBe('none');
    expect(matchUrl('https://victim.s3.amazonaws.com', 'https://attacker.s3.amazonaws.com')).toBe('none');
    expect(matchUrl('https://victim.github.io', 'https://attacker.github.io')).toBe('none');
    expect(matchUrl('https://app.victim.web.app', 'https://victim.web.app')).toBe('domain');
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
    expect(matchUrl('https://a.xn--55qx5d.cn', 'https://b.xn--55qx5d.cn')).toBe('none');
  });
});
