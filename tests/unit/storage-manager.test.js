import test from 'node:test';
import assert from 'node:assert/strict';
import {
  capMessages,
  createStorageManager,
  pruneCache,
  pruneLedger,
} from '../../src/storage/storage-manager.js';
import { DEFAULT_SETTINGS, STORAGE_KEYS } from '../../src/storage/defaults.js';

function fakeArea(initial = {}) {
  const data = structuredClone(initial);
  return {
    data,
    async get(key) {
      if (key === null || key === undefined) return structuredClone(data);
      return { [key]: structuredClone(data[key]) };
    },
    async set(values) {
      Object.assign(data, structuredClone(values));
    },
    async remove(key) {
      delete data[key];
    },
  };
}

function message(index, createdAt) {
  return { id: `m-${index}`, subject: `Subject ${index}`, createdAt };
}

test('prunes cached summaries past their TTL', () => {
  const now = Date.now();
  const cache = {
    fresh: { fetchedAt: now - 1000, messages: [] },
    stale: { fetchedAt: now - 25 * 60 * 60 * 1000, messages: [] },
  };
  const pruned = pruneCache(cache, now);
  assert.deepEqual(Object.keys(pruned), ['fresh']);
});

test('prunes old notification ledger entries', () => {
  const now = Date.now();
  const pruned = pruneLedger({ recent: now - 10, old: now - 8 * 24 * 60 * 60 * 1000 }, now);
  assert.deepEqual(Object.keys(pruned), ['recent']);
});

test('caps cached messages to the newest 50', () => {
  const now = Date.now();
  const messages = Array.from({ length: 60 }, (_, index) =>
    message(index, new Date(now - (60 - index) * 1000).toISOString()),
  );
  const capped = capMessages(messages);
  assert.equal(capped.length, 50);
  assert.equal(capped[0].id, 'm-59');
});

test('saves and reads cache entries, settings, and addresses', async () => {
  const area = fakeArea();
  const store = createStorageManager(area);
  const now = Date.now();

  await store.saveAddresses([{ id: 'a1', address: 'a@example.com' }]);
  await store.setActiveAddressId('a1');
  const settings = await store.saveSettings({ theme: 'dark' });
  const entry = await store.saveCacheEntry('a1', [message(1, new Date(now).toISOString())], now);

  assert.equal(settings.theme, 'dark');
  assert.equal(settings.password.length, DEFAULT_SETTINGS.password.length);
  assert.equal((await store.getAddresses()).length, 1);
  assert.equal(await store.getActiveAddressId(), 'a1');
  assert.equal(entry.messages.length, 1);
  assert.equal((await store.getCacheEntry('a1')).messages[0].id, 'm-1');

  await store.removeCacheEntry('a1');
  assert.equal(await store.getCacheEntry('a1'), null);
  assert.equal(area.data[STORAGE_KEYS.cache].a1, undefined);
});

test('clearing the cache keeps addresses', async () => {
  const store = createStorageManager(fakeArea());
  await store.saveAddresses([{ id: 'a1', address: 'a@example.com' }]);
  await store.saveCacheEntry('a1', [message(1, new Date().toISOString())]);
  await store.clearCache();

  assert.deepEqual(await store.getCache(), {});
  assert.equal((await store.getAddresses()).length, 1);
});

test('clearLocalData removes addresses, cache, ledger, and resets settings', async () => {
  const area = fakeArea();
  const store = createStorageManager(area);
  await store.saveAddresses([{ id: 'a1', address: 'a@example.com' }]);
  await store.saveCacheEntry('a1', [message(1, new Date().toISOString())]);
  await store.saveLedger({ 'a1:m-1': Date.now() });
  await store.saveSettings({ theme: 'light' });

  await store.clearLocalData();

  assert.deepEqual(await store.getAddresses(), []);
  assert.deepEqual(await store.getCache(), {});
  assert.deepEqual(await store.getLedger(), {});
  assert.equal((await store.getSettings()).theme, 'system');
});

test('rejects a storage area without get/set', () => {
  assert.throws(() => createStorageManager({}), TypeError);
});
