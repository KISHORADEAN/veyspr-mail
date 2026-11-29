import test from 'node:test';
import assert from 'node:assert/strict';
import { createMailTmProvider } from '../../src/providers/mailtm.js';

/**
 * Live test against api.mail.tm. Disabled by default so the unit suite needs no
 * network or secrets. Run with: npm run test:live
 *
 * It creates one real disposable account, reads its (empty) inbox, then deletes
 * the account. The generated password is never printed.
 */
test(
  'live mail.tm: create address, list inbox, delete address',
  { skip: process.env.VEYSPR_LIVE === '1' ? false : 'set VEYSPR_LIVE=1 to run live tests', timeout: 90_000 },
  async () => {
    const provider = createMailTmProvider({ baseUrl: 'https://api.mail.tm', timeoutMs: 20_000 });
    let created = null;

    try {
      created = await provider.createAddress();
      assert.match(created.address, /^[^@\s]+@[^@\s]+\.[^@\s]+$/);
      assert.equal(created.providerId, 'mailtm');
      assert.ok(created.accountId);

      const messages = await provider.listMessages(created);
      assert.ok(Array.isArray(messages));

      const status = await provider.checkStatus();
      assert.equal(status.ok, true);
      assert.ok(status.activeDomains > 0);
    } finally {
      if (created) await provider.deleteAddress(created);
    }
  },
);
