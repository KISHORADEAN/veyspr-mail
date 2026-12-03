import { ProviderError, statusToCode } from './errors.js';
import { generatePassword, randomInt } from '../security/password-generator.js';
import { messageText, normalizeMessage } from '../inbox/message-parser.js';

export const MAILTM_CAPABILITIES = Object.freeze({
  createAddress: true,
  listMessages: true,
  getMessage: true,
  markSeen: true,
  deleteMessage: true,
  deleteAddress: true,
  checkStatus: true,
  realtime: false,
  attachments: false,
});

const TOKEN_TTL_MS = 15 * 60 * 1000;

function invalidResponse() {
  return new ProviderError('invalid_response', 'The provider returned an unexpected response.');
}

function detailMessage(data) {
  const candidate = data?.detail || data?.message || data?.['hydra:description'] || data?.error;
  if (typeof candidate !== 'string') return '';
  return candidate.replace(/\s+/g, ' ').slice(0, 180);
}

function parseRetryAfter(header) {
  if (!header) return null;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}

function randomLocalPart() {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let value = '';
  for (let i = 0; i < 10; i += 1) value += alphabet[randomInt(alphabet.length)];
  return `veyspr${value}`;
}

function collectionMembers(data) {
  if (Array.isArray(data)) return data;
  const members = data?.['hydra:member'];
  return Array.isArray(members) ? members : null;
}

function nextPagePath(data) {
  const next = data?.['hydra:view']?.['hydra:next'];
  if (typeof next !== 'string' || !next) return null;
  try {
    const url = new URL(next, 'https://placeholder.invalid');
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

/**
 * Adapter for the documented mail.tm API (OpenAPI v3).
 * Docs: https://docs.mail.tm — 8 requests/second/IP, attribution required.
 *
 * fetchImpl is injectable so tests never touch the network.
 */
export function createMailTmProvider({
  id = 'mailtm',
  name = 'mail.tm',
  baseUrl,
  fetchImpl = globalThis.fetch,
  timeoutMs = 15000,
  now = Date.now,
} = {}) {
  if (!baseUrl) throw new TypeError('baseUrl is required.');
  if (typeof fetchImpl !== 'function') throw new TypeError('fetch is required.');

  const tokens = new Map();

  async function request(path, { method = 'GET', token, body } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    let raw;

    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers: {
          // Ask for the Hydra collection so pagination stays available; the
          // adapter still accepts a bare array (the API's other JSON shape).
          Accept: 'application/ld+json, application/json;q=0.9',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      raw = await response.text();
    } catch (error) {
      if (controller.signal.aborted) {
        throw new ProviderError('timeout', 'The provider request timed out.', { cause: error });
      }
      throw new ProviderError('network', 'The provider could not be reached.', { cause: error });
    } finally {
      clearTimeout(timer);
    }

    let data = null;
    if (raw) {
      try {
        data = JSON.parse(raw);
      } catch {
        if (response.ok) throw invalidResponse();
      }
    }

    if (!response.ok) {
      const code = statusToCode(response.status);
      const detail = detailMessage(data);
      throw new ProviderError(
        code,
        detail ? `Provider error (${response.status}): ${detail}` : `Provider request failed (${response.status}).`,
        {
          status: response.status,
          retryAfterMs: parseRetryAfter(response.headers.get('retry-after')),
        },
      );
    }

    return data;
  }

  async function tokenFor(address) {
    const cacheKey = address.accountId || address.id;
    const cached = tokens.get(cacheKey);
    if (cached && cached.expiresAt > now()) return cached.value;

    if (!address?.address || !address?.password) {
      throw new ProviderError('unauthorized', 'This saved address has no provider credentials.');
    }

    const data = await request('/token', {
      method: 'POST',
      body: { address: address.address, password: address.password },
    });
    if (!data || typeof data.token !== 'string' || !data.token) throw invalidResponse();

    tokens.set(cacheKey, { value: data.token, expiresAt: now() + TOKEN_TTL_MS });
    return data.token;
  }

  async function authed(address, path, options = {}) {
    return request(path, { ...options, token: await tokenFor(address) });
  }

  async function listDomains() {
    const data = await request('/domains?page=1');
    const members = collectionMembers(data);
    if (!members) throw invalidResponse();

    const domains = members
      .filter((item) => item && typeof item.domain === 'string' && item.isActive !== false && item.isPrivate !== true)
      .map((item) => item.domain);
    if (domains.length === 0) throw new ProviderError('no_domains', 'The provider has no active domains.');
    return domains;
  }

  const capabilities = { ...MAILTM_CAPABILITIES };

  return {
    id,
    name,
    baseUrl,
    docsUrl: 'https://docs.mail.tm',
    capabilities,

    async createAddress(options = {}) {
      const domains = await listDomains();
      let domain = options.domain;
      if (domain) {
        if (!domains.includes(domain)) {
          throw new ProviderError('invalid_request', 'That domain is not currently offered by the provider.');
        }
      } else {
        domain = domains[randomInt(domains.length)];
      }

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const address = `${randomLocalPart()}@${domain}`;
        const password = generatePassword({
          length: 24,
          lowercase: true,
          uppercase: true,
          digits: true,
          symbols: true,
        });

        try {
          const account = await request('/accounts', {
            method: 'POST',
            body: { address, password },
          });
          if (!account || !account.id || typeof account.address !== 'string') throw invalidResponse();

          return {
            providerId: id,
            address: account.address,
            password,
            accountId: String(account.id),
            createdAt: account.createdAt || new Date(now()).toISOString(),
          };
        } catch (error) {
          // The provider returns 422 when a random local part is taken; retry a few times.
          if (error instanceof ProviderError && error.status === 422 && attempt < 2) continue;
          throw error;
        }
      }
      throw new ProviderError('creation_failed', 'The provider could not create an address.');
    },

    async listMessages(address) {
      const messages = [];
      let path = '/messages?page=1';
      for (let page = 0; path && page < 5; page += 1) {
        const data = await authed(address, path);
        const members = collectionMembers(data);
        if (!members) throw invalidResponse();

        for (const raw of members) {
          const message = normalizeMessage(raw, {
            providerId: id,
            addressId: address.id,
            address: address.address,
          });
          if (message) messages.push(message);
        }
        path = nextPagePath(data);
      }
      return messages;
    },

    async getMessage(messageId, address) {
      const raw = await authed(address, `/messages/${encodeURIComponent(messageId)}`);
      const summary = normalizeMessage(raw, {
        providerId: id,
        addressId: address.id,
        address: address.address,
      });
      if (!summary) throw invalidResponse();
      return { ...summary, text: messageText(raw) };
    },

    async markSeen(messageId, address) {
      await authed(address, `/messages/${encodeURIComponent(messageId)}`, {
        method: 'PATCH',
        body: { seen: true },
      });
    },

    async deleteMessage(messageId, address) {
      await authed(address, `/messages/${encodeURIComponent(messageId)}`, { method: 'DELETE' });
    },

    async deleteAddress(address) {
      if (!address?.accountId) throw new ProviderError('invalid_request', 'Missing provider account id.');
      await authed(address, `/accounts/${encodeURIComponent(address.accountId)}`, { method: 'DELETE' });
    },

    async checkStatus() {
      const domains = await listDomains();
      return { ok: true, activeDomains: domains.length };
    },
  };
}
