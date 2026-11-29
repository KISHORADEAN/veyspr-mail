export const CHARSETS = Object.freeze({
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/',
});

export const MIN_LENGTH = 8;
export const MAX_LENGTH = 64;

function assertCrypto(cryptoImpl) {
  if (!cryptoImpl || typeof cryptoImpl.getRandomValues !== 'function') {
    throw new Error('A Web Crypto implementation is required.');
  }
}

/** Unbiased integer in [0, max), using rejection sampling. */
export function randomInt(max, cryptoImpl = globalThis.crypto) {
  if (!Number.isInteger(max) || max <= 0 || max > 0x100000000) {
    throw new RangeError('max must be an integer between 1 and 2^32.');
  }
  assertCrypto(cryptoImpl);
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  for (;;) {
    cryptoImpl.getRandomValues(buffer);
    if (buffer[0] < limit) return buffer[0] % max;
  }
}

export function generatePassword(options = {}, cryptoImpl = globalThis.crypto) {
  const length = Number(options.length ?? 20);
  if (!Number.isInteger(length) || length < MIN_LENGTH || length > MAX_LENGTH) {
    throw new RangeError(`Password length must be between ${MIN_LENGTH} and ${MAX_LENGTH}.`);
  }

  const selected = Object.keys(CHARSETS).filter((name) => options[name] !== false && (options[name] === true || options[name] === undefined));
  if (selected.length === 0) throw new Error('Select at least one character set.');

  const pool = selected.map((name) => CHARSETS[name]).join('');
  const chars = selected.map((name) => {
    const set = CHARSETS[name];
    return set[randomInt(set.length, cryptoImpl)];
  });

  while (chars.length < length) {
    chars.push(pool[randomInt(pool.length, cryptoImpl)]);
  }

  // Fisher-Yates with unbiased indices, so required characters are not stuck at the front.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1, cryptoImpl);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
