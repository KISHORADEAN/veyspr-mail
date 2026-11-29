export const MAX_ADDRESSES = 10;

export class AddressLimitError extends Error {
  constructor() {
    super(`Veyspr Mail keeps at most ${MAX_ADDRESSES} addresses. Remove one before adding another.`);
    this.name = 'AddressLimitError';
    this.code = 'address_limit';
  }
}

export class DuplicateAddressError extends Error {
  constructor(address) {
    super(`${address} is already in your address list.`);
    this.name = 'DuplicateAddressError';
    this.code = 'duplicate_address';
  }
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function assertEntry(entry) {
  if (!entry || typeof entry !== 'object') throw new TypeError('Address entry is required.');
  if (!entry.providerId) throw new TypeError('Address entry needs a providerId.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizeEmail(entry.address))) {
    throw new TypeError('Address entry needs a valid email address.');
  }
}

/**
 * Returns a new list. The input list is never mutated.
 */
export function addAddress(addresses, entry, { idFactory = () => crypto.randomUUID() } = {}) {
  assertEntry(entry);
  const list = Array.isArray(addresses) ? addresses : [];
  if (list.length >= MAX_ADDRESSES) throw new AddressLimitError();

  const email = normalizeEmail(entry.address);
  if (list.some((item) => normalizeEmail(item.address) === email)) {
    throw new DuplicateAddressError(email);
  }

  const record = {
    ...entry,
    id: entry.id || idFactory(),
    address: email,
    createdAt: entry.createdAt || new Date().toISOString(),
  };
  return [...list, record];
}

export function removeAddress(addresses, addressId) {
  return (Array.isArray(addresses) ? addresses : []).filter((item) => item.id !== addressId);
}

export function findAddress(addresses, addressId) {
  return (Array.isArray(addresses) ? addresses : []).find((item) => item.id === addressId) || null;
}

export function canAddAddress(addresses) {
  return (Array.isArray(addresses) ? addresses.length : 0) < MAX_ADDRESSES;
}
