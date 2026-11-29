import { NOTIFIED_TTL_MS } from '../storage/defaults.js';

export function notificationKey(addressId, messageId) {
  return `${addressId}:${messageId}`;
}

export function isNotified(ledger, key) {
  return Boolean(ledger && ledger[key]);
}

export function markNotified(ledger, key, now = Date.now()) {
  return { ...(ledger || {}), [key]: now };
}

export function pruneLedger(ledger, now = Date.now(), ttl = NOTIFIED_TTL_MS) {
  const cutoff = now - ttl;
  return Object.fromEntries(
    Object.entries(ledger || {}).filter(([, timestamp]) => Number(timestamp) > cutoff),
  );
}
