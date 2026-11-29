import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeEntities,
  htmlToText,
  messageText,
  newestFirst,
  normalizeMessage,
  searchMessages,
} from '../../src/inbox/message-parser.js';

test('converts HTML to readable text and removes executable content', () => {
  const html =
    '<html><head><style>body{color:red}</style></head><body><script>alert(1)</script>' +
    '<p>Hello&nbsp;<b>world</b></p><p>Code: 123456</p></body></html>';
  const text = htmlToText(html);

  assert.match(text, /Hello world/);
  assert.match(text, /Code: 123456/);
  assert.doesNotMatch(text, /alert|script|style|color:red/i);
});

test('decodes named and numeric entities', () => {
  assert.equal(decodeEntities('Fish &amp; Chips &lt;3 &#65;&#x42;'), 'Fish & Chips <3 AB');
});

test('leaves invalid or unsafe entities as text', () => {
  assert.equal(decodeEntities('&#x110000; &constructor; &#999999999999;'), '&#x110000; &constructor; &#999999999999;');
  assert.equal(decodeEntities('&#x1F600;'), '😀');
});

test('prefers plain text over HTML', () => {
  assert.equal(messageText({ text: 'plain', html: ['<p>html</p>'] }), 'plain');
});

test('normalizes message summaries and tolerates bad dates', () => {
  const message = normalizeMessage(
    {
      id: 42,
      from: { name: 'Bank', address: 'bank@example.test' },
      subject: '',
      seen: 1,
      createdAt: 'not-a-date',
    },
    { providerId: 'mailtm', addressId: 'a1', address: 'me@example.test' },
  );

  assert.equal(message.id, '42');
  assert.equal(message.subject, '(no subject)');
  assert.equal(message.seen, true);
  assert.equal(message.createdAt, null);
  assert.equal(message.providerId, 'mailtm');
});

test('rejects messages without an id', () => {
  assert.equal(normalizeMessage({ subject: 'No id' }), null);
  assert.equal(normalizeMessage(null), null);
});

test('searches sender, subject, address, and provider metadata', () => {
  const messages = [
    normalizeMessage({ id: '1', from: { name: 'GitHub', address: 'noreply@github.com' }, subject: 'Verify email' }),
    normalizeMessage({ id: '2', from: { name: 'Shop', address: 'sales@shop.test' }, subject: 'Receipt' }),
  ];

  assert.equal(searchMessages(messages, 'github').length, 1);
  assert.equal(searchMessages(messages, 'receipt').length, 1);
  assert.equal(searchMessages(messages, 'shop.test').length, 1);
  assert.equal(searchMessages(messages, 'mailtm', { providerName: 'mail.tm' }).length, 0);
  assert.equal(searchMessages(messages, 'mail.tm', { providerName: 'mail.tm' }).length, 2);
  assert.equal(searchMessages(messages, '').length, 2);
});

test('sorts newest first without mutating the input', () => {
  const older = { id: 'old', createdAt: '2026-01-01T00:00:00.000Z' };
  const newer = { id: 'new', createdAt: '2026-06-01T00:00:00.000Z' };
  const input = [older, newer];
  const sorted = newestFirst(input);

  assert.equal(sorted[0].id, 'new');
  assert.equal(input[0].id, 'old');
});
