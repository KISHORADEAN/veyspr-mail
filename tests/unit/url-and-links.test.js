import test from 'node:test';
import assert from 'node:assert/strict';
import { isSuspiciousHost, parseHttpUrl } from '../../src/security/url-validation.js';
import { extractLinks } from '../../src/inbox/link-detector.js';

test('accepts https URLs and reports the hostname', () => {
  const result = parseHttpUrl('https://example.com/verify?token=abc');
  assert.equal(result.ok, true);
  assert.equal(result.hostname, 'example.com');
  assert.equal(result.secure, true);
});

test('marks http URLs as insecure', () => {
  const result = parseHttpUrl('http://example.com/activate');
  assert.equal(result.ok, true);
  assert.equal(result.secure, false);
});

test('rejects non-http schemes and malformed input', () => {
  for (const value of ['javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'not a url', '']) {
    assert.equal(parseHttpUrl(value).ok, false, value);
  }
});

test('flags credentials and unusual hosts', () => {
  const result = parseHttpUrl('https://user:pass@192.168.1.1/login');
  assert.equal(result.hasCredentials, true);
  assert.equal(isSuspiciousHost('192.168.1.1'), true);
  assert.equal(isSuspiciousHost('xn--pple-43d.com'), true);
  assert.equal(isSuspiciousHost('intranet'), true);
  assert.equal(isSuspiciousHost('example.com'), false);
});

test('extracts links and trims trailing punctuation', () => {
  const links = extractLinks('Confirm here: https://example.com/confirm?token=1. Thanks!');
  assert.equal(links.length, 1);
  assert.equal(links[0].url, 'https://example.com/confirm?token=1');
  assert.equal(links[0].likelyVerification, true);
  assert.equal(links[0].suspicious, false);
});

test('flags insecure and IP-based links', () => {
  const links = extractLinks('Go to http://192.168.0.10/reset now');
  assert.equal(links[0].hostname, '192.168.0.10');
  assert.ok(links[0].flags.includes('Not HTTPS'));
  assert.ok(links[0].flags.includes('Unusual hostname'));
  assert.equal(links[0].suspicious, true);
});

test('deduplicates and caps extracted links', () => {
  const text = Array.from({ length: 30 }, (_, index) => `https://example.com/${index}`).join(' ');
  assert.equal(extractLinks(text, { limit: 5 }).length, 5);
  assert.equal(extractLinks('https://example.com/a https://example.com/a').length, 1);
});

test('ignores non-http text', () => {
  assert.deepEqual(extractLinks('Mail me at test@example.com or javascript:alert(1)'), []);
});
