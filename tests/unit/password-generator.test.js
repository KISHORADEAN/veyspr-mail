import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARSETS,
  MAX_LENGTH,
  MIN_LENGTH,
  generatePassword,
  randomInt,
} from '../../src/security/password-generator.js';

test('generates a password of the requested length', () => {
  const password = generatePassword({ length: 32 });
  assert.equal(password.length, 32);
});

test('includes every selected character set', () => {
  for (let round = 0; round < 25; round += 1) {
    const password = generatePassword({
      length: 8,
      lowercase: true,
      uppercase: true,
      digits: true,
      symbols: true,
    });
    assert.match(password, /[a-z]/);
    assert.match(password, /[A-Z]/);
    assert.match(password, /[0-9]/);
    assert.ok([...password].some((char) => CHARSETS.symbols.includes(char)));
  }
});

test('only uses selected sets', () => {
  const password = generatePassword({
    length: 40,
    lowercase: false,
    uppercase: false,
    digits: true,
    symbols: false,
  });
  assert.match(password, /^[0-9]+$/);
});

test('rejects invalid lengths and empty character sets', () => {
  assert.throws(() => generatePassword({ length: MIN_LENGTH - 1 }), RangeError);
  assert.throws(() => generatePassword({ length: MAX_LENGTH + 1 }), RangeError);
  assert.throws(() => generatePassword({ length: 12.5 }), RangeError);
  assert.throws(
    () =>
      generatePassword({
        length: 20,
        lowercase: false,
        uppercase: false,
        digits: false,
        symbols: false,
      }),
    /at least one/,
  );
});

test('generates different passwords', () => {
  const values = new Set(Array.from({ length: 30 }, () => generatePassword({ length: 20 })));
  assert.ok(values.size >= 29);
});

test('randomInt stays in range', () => {
  for (let round = 0; round < 500; round += 1) {
    const value = randomInt(7);
    assert.ok(value >= 0 && value < 7);
  }
});
