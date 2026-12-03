import test from 'node:test';
import assert from 'node:assert/strict';
import { createMailTmProvider } from '../../src/providers/mailtm.js';

function response(body, { status = 200, headers = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[String(name).toLowerCase()] ?? null },
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  };
}

function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET', body: options.body, headers: options.headers || {} });
    for (const [pattern, handler] of routes) {
      if (url.includes(pattern)) return handler(url, options, calls.length);
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  return { fetchImpl, calls };
}

const account = {
  id: 'acc-1',
  providerId: 'mailtm',
  address: 'user@example.com',
  password: 'test-password',
  accountId: 'acc-1',
};

test('creates an address through the documented flow', async () => {
  const { fetchImpl, calls } = fakeFetch([
    ['/domains', () => response({ 'hydra:member': [{ domain: 'example.com', isActive: true }] })],
    [
      '/accounts',
      (url, options) =>
        response({
          id: 'acc-1',
          address: JSON.parse(options.body).address,
          createdAt: '2026-11-29T00:00:00+00:00',
        }, { status: 201 }),
    ],
  ]);
  const provider = createMailTmProvider({ baseUrl: 'https://api.example.test', fetchImpl });
  const created = await provider.createAddress();

  assert.equal(created.providerId, 'mailtm');
  assert.equal(created.accountId, 'acc-1');
  assert.match(created.address, /^veyspr[a-z0-9]+@example\.com$/);
  assert.ok(created.password.length >= 20);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].headers.Authorization, undefined);
});

test('lists and normalizes messages with a bearer token', async () => {
  const { fetchImpl, calls } = fakeFetch([
    ['/token', () => response({ token: 'test-token' })],
    [
      '/messages',
      () =>
        response({
          'hydra:member': [
            {
              id: 'm1',
              from: { name: 'Bank', address: 'no-reply@bank.test' },
              subject: 'Your code',
              intro: 'Use 123456',
              seen: false,
              createdAt: '2026-11-29T10:00:00+00:00',
            },
            { notAnId: true },
          ],
        }),
    ],
  ]);
  const provider = createMailTmProvider({ baseUrl: 'https://api.example.test', fetchImpl });
  const messages = await provider.listMessages(account);

  assert.equal(messages.length, 1);
  assert.equal(messages[0].id, 'm1');
  assert.equal(messages[0].providerId, 'mailtm');
  assert.equal(messages[0].address, 'user@example.com');
  assert.equal(messages[0].from.address, 'no-reply@bank.test');
  assert.equal(messages[0].createdAt, '2026-11-29T10:00:00.000Z');
  assert.equal(calls.at(-1).headers.Authorization, 'Bearer test-token');
});

test('converts HTML to plain text when reading a message', async () => {
  const { fetchImpl } = fakeFetch([
    ['/token', () => response({ token: 'test-token' })],
    [
      '/messages/m1',
      () =>
        response({
          id: 'm1',
          from: { name: 'Shop', address: 'shop@example.test' },
          subject: 'Confirm',
          html: ['<p>Hello <b>world</b></p><script>alert(1)</script>'],
          createdAt: '2026-11-29T10:00:00+00:00',
        }),
    ],
  ]);
  const provider = createMailTmProvider({ baseUrl: 'https://api.example.test', fetchImpl });
  const message = await provider.getMessage('m1', account);

  assert.match(message.text, /Hello world/);
  assert.doesNotMatch(message.text, /alert|<script|<b>/);
});

test('maps 429 responses to rate_limited with retry metadata', async () => {
  const { fetchImpl } = fakeFetch([
    ['/domains', () => response({ detail: 'Too many requests' }, { status: 429, headers: { 'retry-after': '2' } })],
  ]);
  const provider = createMailTmProvider({ baseUrl: 'https://api.example.test', fetchImpl });

  await assert.rejects(provider.checkStatus(), (error) => {
    assert.equal(error.code, 'rate_limited');
    assert.equal(error.status, 429);
    assert.equal(error.retryAfterMs, 2000);
    return true;
  });
});

test('maps an expired token to unauthorized', async () => {
  const { fetchImpl } = fakeFetch([
    ['/token', () => response({ detail: 'Invalid credentials' }, { status: 401 })],
  ]);
  const provider = createMailTmProvider({ baseUrl: 'https://api.example.test', fetchImpl });

  await assert.rejects(provider.listMessages(account), (error) => {
    assert.equal(error.code, 'unauthorized');
    assert.doesNotMatch(error.message, /test-password/);
    return true;
  });
});

test('accepts the provider bare-array JSON shape as well as Hydra', async () => {
  const { fetchImpl } = fakeFetch([
    ['/domains', () => response([{ domain: 'example.com', isActive: true }])],
  ]);
  const provider = createMailTmProvider({ baseUrl: 'https://api.example.test', fetchImpl });
  const status = await provider.checkStatus();
  assert.deepEqual(status, { ok: true, activeDomains: 1 });
});

test('rejects malformed provider payloads', async () => {
  const { fetchImpl } = fakeFetch([
    ['/domains', () => response({ 'hydra:member': { domain: 'not-an-array' } })],
  ]);
  const provider = createMailTmProvider({ baseUrl: 'https://api.example.test', fetchImpl });
  await assert.rejects(provider.checkStatus(), (error) => error.code === 'invalid_response');
});

test('times out a response whose body stalls after headers arrive', async () => {
  const fetchImpl = async (url, options) => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: () =>
      new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      }),
  });
  const provider = createMailTmProvider({
    baseUrl: 'https://api.example.test',
    fetchImpl,
    timeoutMs: 20,
  });
  const outcome = await Promise.race([
    provider.checkStatus().then(() => 'resolved', (error) => error.code),
    new Promise((resolve) => setTimeout(() => resolve('still-pending'), 60)),
  ]);

  assert.equal(outcome, 'timeout');
});

test('times out hung requests', async () => {
  const fetchImpl = (url, options) =>
    new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('aborted')));
    });
  const provider = createMailTmProvider({
    baseUrl: 'https://api.example.test',
    fetchImpl,
    timeoutMs: 20,
  });

  await assert.rejects(provider.checkStatus(), (error) => error.code === 'timeout');
});

test('turns network failures into a provider error without leaking details', async () => {
  const provider = createMailTmProvider({
    baseUrl: 'https://api.example.test',
    fetchImpl: async () => {
      throw new TypeError('fetch failed: secret internal detail');
    },
  });
  await assert.rejects(provider.checkStatus(), (error) => {
    assert.equal(error.code, 'network');
    assert.doesNotMatch(error.message, /secret internal detail/);
    return true;
  });
});

test('reports honest capabilities', () => {
  const provider = createMailTmProvider({ baseUrl: 'https://api.example.test', fetchImpl: fetch });
  assert.equal(provider.capabilities.createAddress, true);
  assert.equal(provider.capabilities.deleteAddress, true);
  assert.equal(provider.capabilities.realtime, false);
  assert.equal(provider.capabilities.attachments, false);
});

test('requires a base URL', () => {
  assert.throws(() => createMailTmProvider({}), TypeError);
});
