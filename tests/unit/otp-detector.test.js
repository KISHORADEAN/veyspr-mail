import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCodes } from '../../src/inbox/otp-detector.js';

test('detects a labeled six-digit code', () => {
  const codes = detectCodes({
    subject: 'Verify your email',
    text: 'Your verification code is 483920. It expires in 10 minutes.',
  });
  assert.equal(codes.length, 1);
  assert.equal(codes[0].code, '483920');
  assert.equal(codes[0].confidence, 'high');
});

test('detects grouped codes and normalizes separators', () => {
  const codes = detectCodes({ text: 'Use code 123-456 to finish signing in.' });
  assert.equal(codes[0].code, '123456');
});

test('detects alphanumeric OTPs', () => {
  const codes = detectCodes({ text: 'Your one-time passcode is A1B2C3.' });
  assert.equal(codes[0].code, 'A1B2C3');
});

test('supports codes that are not six digits', () => {
  assert.equal(detectCodes({ text: 'OTP: 84521' })[0].code, '84521');
  assert.equal(detectCodes({ text: 'Your PIN is 90210.' })[0].code, '90210');
});

test('ignores years, prices, phone numbers, and unlabeled numbers', () => {
  assert.deepEqual(detectCodes({ text: 'Order 2024 shipped. Total 1299. Call 555-1234.' }), []);
  assert.deepEqual(detectCodes({ text: 'Team lunch at 12:30 in room 402.' }), []);
});

test('is case-insensitive and deduplicates repeated codes', () => {
  const codes = detectCodes({
    text: 'CODE: 778899\nCode: 778899\nVerification code 778899',
  });
  assert.equal(codes.length, 1);
  assert.equal(codes[0].code, '778899');
});

test('caps results and never claims more than three codes', () => {
  const codes = detectCodes({
    text: 'code 111222 verification code 333444 otp 555666 passcode 777888',
  });
  assert.ok(codes.length <= 3);
});

test('returns nothing for empty input', () => {
  assert.deepEqual(detectCodes({}), []);
});
