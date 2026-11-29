import {
  CACHE_TTL_MS,
  DEFAULT_SETTINGS,
  MAX_CACHED_MESSAGES,
  NOTIFIED_TTL_MS,
  STORAGE_KEYS,
  mergeSettings,
} from './defaults.js';

function timeOf(message) {
  const time = new Date(message?.createdAt || 0).getTime();
  return Number.isNaN(time) ? 0 : time;
}

export function capMessages(messages, limit = MAX_CACHED_MESSAGES) {
  return [...(messages || [])].sort((a, b) => timeOf(b) - timeOf(a)).slice(0, limit);
}

export function pruneCache(cache, now = Date.now(), ttl = CACHE_TTL_MS) {
  const cutoff = now - ttl;
  return Object.fromEntries(
    Object.entries(cache || {}).filter(([, entry]) => Number(entry?.fetchedAt) > cutoff),
  );
}

export function pruneLedger(ledger, now = Date.now(), ttl = NOTIFIED_TTL_MS) {
  const cutoff = now - ttl;
  return Object.fromEntries(
    Object.entries(ledger || {}).filter(([, timestamp]) => Number(timestamp) > cutoff),
  );
}

export function createStorageManager(area) {
  if (!area || typeof area.get !== 'function' || typeof area.set !== 'function') {
    throw new TypeError('A storage area with get/set/remove is required.');
  }

  async function get(key, fallback) {
    const data = await area.get(key);
    return data && data[key] !== undefined ? data[key] : fallback;
  }

  async function set(key, value) {
    await area.set({ [key]: value });
  }

  return {
    async getSettings() {
      return mergeSettings(await get(STORAGE_KEYS.settings, {}));
    },

    async saveSettings(patch) {
      const next = mergeSettings({ ...(await get(STORAGE_KEYS.settings, {})), ...patch });
      await set(STORAGE_KEYS.settings, next);
      return next;
    },

    async getAddresses() {
      const value = await get(STORAGE_KEYS.addresses, []);
      return Array.isArray(value) ? value : [];
    },

    async saveAddresses(addresses) {
      await set(STORAGE_KEYS.addresses, Array.isArray(addresses) ? addresses : []);
    },

    async getActiveAddressId() {
      return get(STORAGE_KEYS.activeAddressId, null);
    },

    async setActiveAddressId(addressId) {
      await set(STORAGE_KEYS.activeAddressId, addressId || null);
    },

    async getCache() {
      const value = await get(STORAGE_KEYS.cache, {});
      return value && typeof value === 'object' ? value : {};
    },

    async getCacheEntry(addressId) {
      const cache = await this.getCache();
      return cache[addressId] || null;
    },

    async saveCacheEntry(addressId, messages, now = Date.now()) {
      const cache = pruneCache(await this.getCache(), now);
      cache[addressId] = { fetchedAt: now, messages: capMessages(messages) };
      await set(STORAGE_KEYS.cache, cache);
      return cache[addressId];
    },

    async removeCacheEntry(addressId) {
      const cache = await this.getCache();
      delete cache[addressId];
      await set(STORAGE_KEYS.cache, cache);
    },

    async clearCache() {
      await area.remove?.(STORAGE_KEYS.cache);
      if (!area.remove) await set(STORAGE_KEYS.cache, {});
    },

    async pruneCache(now = Date.now()) {
      const pruned = pruneCache(await this.getCache(), now);
      await set(STORAGE_KEYS.cache, pruned);
      return pruned;
    },

    async getLedger() {
      const value = await get(STORAGE_KEYS.notified, {});
      return value && typeof value === 'object' ? value : {};
    },

    async saveLedger(ledger) {
      await set(STORAGE_KEYS.notified, ledger);
    },

    async pruneLedger(now = Date.now()) {
      const pruned = pruneLedger(await this.getLedger(), now);
      await set(STORAGE_KEYS.notified, pruned);
      return pruned;
    },

    async getSnapshot() {
      const [settings, addresses, activeAddressId, cache] = await Promise.all([
        this.getSettings(),
        this.getAddresses(),
        this.getActiveAddressId(),
        this.getCache(),
      ]);
      return { settings, addresses, activeAddressId, cache };
    },

    async clearLocalData() {
      await Promise.all(Object.values(STORAGE_KEYS).map((key) => area.remove(key)));
      await set(STORAGE_KEYS.settings, { ...DEFAULT_SETTINGS });
    },
  };
}
