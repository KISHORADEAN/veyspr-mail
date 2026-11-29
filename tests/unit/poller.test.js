import test from 'node:test';
import assert from 'node:assert/strict';
import { createPoller } from '../../src/inbox/poller.js';

const address = { id: 'addr-1', providerId: 'mailtm', address: 'a@example.com' };
const otherAddress = { id: 'addr-2', providerId: 'mailtm', address: 'b@example.com' };
const message = { id: 'msg-1', subject: 'Hi' };

test('prevents overlapping polls', async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let fetches = 0;

  const poller = createPoller({
    getAddresses: async () => [address],
    createProvider: () => ({
      capabilities: { listMessages: true },
      listMessages: async () => {
        fetches += 1;
        await gate;
        return [message];
      },
    }),
    onNewMessages: async () => {},
    seen: new Set(),
  });

  const first = poller.poll();
  const second = poller.poll();
  assert.equal(first, second);
  release();
  await first;

  assert.equal(fetches, 1);
  assert.equal(poller.isRunning(), false);
});

test('notifies only once for the same message', async () => {
  const seen = new Set();
  let notifications = 0;

  const buildPoller = () =>
    createPoller({
      getAddresses: async () => [address],
      createProvider: () => ({
        capabilities: { listMessages: true },
        listMessages: async () => [message],
      }),
      onNewMessages: async () => {
        notifications += 1;
      },
      seen,
    });

  const first = buildPoller();
  const result = await first.poll();
  assert.equal(result.newMessages, 1);
  assert.equal(notifications, 1);

  await buildPoller().poll();
  assert.equal(notifications, 1);
});

test('persists newly seen keys', async () => {
  let persisted = [];
  const poller = createPoller({
    getAddresses: async () => [address],
    createProvider: () => ({
      capabilities: { listMessages: true },
      listMessages: async () => [message],
    }),
    onNewMessages: async () => {},
    seen: new Set(),
    persistSeen: async (keys) => {
      persisted = keys;
    },
  });

  await poller.poll();
  assert.deepEqual(persisted, ['addr-1:msg-1']);
});

test('one failing address does not block the others', async () => {
  const notified = [];
  const errors = [];

  const poller = createPoller({
    getAddresses: async () => [address, otherAddress],
    createProvider: () => ({
      capabilities: { listMessages: true },
      listMessages: async (target) => {
        if (target.id === 'addr-1') throw Object.assign(new Error('nope'), { code: 'provider_unavailable' });
        return [message];
      },
    }),
    onNewMessages: async (target) => notified.push(target.id),
    onError: (error, target) => errors.push({ code: error.code, id: target.id }),
    seen: new Set(),
  });

  const result = await poller.poll();
  assert.equal(result.checked, 1);
  assert.equal(result.newMessages, 1);
  assert.deepEqual(notified, ['addr-2']);
  assert.deepEqual(errors, [{ code: 'provider_unavailable', id: 'addr-1' }]);
});

test('skips providers without inbox capability', async () => {
  let fetches = 0;
  const poller = createPoller({
    getAddresses: async () => [address],
    createProvider: () => ({
      capabilities: { listMessages: false },
      listMessages: async () => {
        fetches += 1;
        return [];
      },
    }),
    onNewMessages: async () => {},
    seen: new Set(),
  });

  const result = await poller.poll();
  assert.equal(fetches, 0);
  assert.equal(result.checked, 0);
});
