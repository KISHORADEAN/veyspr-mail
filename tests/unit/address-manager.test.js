import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ADDRESSES,
  AddressLimitError,
  DuplicateAddressError,
  addAddress,
  canAddAddress,
  findAddress,
  removeAddress,
} from '../../src/addresses/address-manager.js';

function entry(index) {
  return {
    providerId: 'mailtm',
    address: `User${index}@Example.com`,
    password: 'not-a-real-secret',
    accountId: `account-${index}`,
  };
}

function fill(count) {
  let list = [];
  for (let index = 0; index < count; index += 1) {
    list = addAddress(list, entry(index), { idFactory: () => `id-${index}` });
  }
  return list;
}

test('adds addresses and normalizes the email', () => {
  const list = addAddress([], entry(1), { idFactory: () => 'id-1' });
  assert.equal(list.length, 1);
  assert.equal(list[0].address, 'user1@example.com');
  assert.equal(list[0].id, 'id-1');
  assert.equal(list[0].providerId, 'mailtm');
});

test('enforces the 10-address limit', () => {
  const list = fill(MAX_ADDRESSES);
  assert.equal(list.length, 10);
  assert.equal(canAddAddress(list), false);
  assert.throws(() => addAddress(list, entry(99)), AddressLimitError);
  assert.equal(list.length, 10);
});

test('does not mutate the original list', () => {
  const list = fill(1);
  const next = addAddress(list, entry(2), { idFactory: () => 'id-2' });
  assert.equal(list.length, 1);
  assert.equal(next.length, 2);
});

test('rejects duplicate addresses case-insensitively', () => {
  const list = fill(1);
  assert.throws(
    () => addAddress(list, { ...entry(0), address: 'USER0@example.com' }),
    DuplicateAddressError,
  );
});

test('removes an address and finds entries', () => {
  const list = fill(3);
  const next = removeAddress(list, 'id-2');
  assert.equal(next.length, 2);
  assert.equal(findAddress(next, 'id-2'), null);
  assert.equal(findAddress(next, 'id-1').id, 'id-1');
});

test('rejects entries without a valid address', () => {
  assert.throws(() => addAddress([], { providerId: 'mailtm', address: 'nope' }), TypeError);
  assert.throws(() => addAddress([], { address: 'a@b.co' }), TypeError);
});
