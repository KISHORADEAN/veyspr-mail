import { createMailTmProvider, MAILTM_CAPABILITIES } from './mailtm.js';

/**
 * Only providers verified against live official APIs belong here.
 * mail.gw and tempmail.lol are documented as candidates in docs/providers.md.
 */
export const PROVIDER_DEFINITIONS = Object.freeze([
  Object.freeze({
    id: 'mailtm',
    name: 'mail.tm',
    baseUrl: 'https://api.mail.tm',
    homepage: 'https://mail.tm',
    docsUrl: 'https://docs.mail.tm',
    status: 'verified',
    verifiedAt: '2026-11-29',
    rateLimit: '8 requests/second per IP',
    attribution: 'Powered by mail.tm',
    capabilities: MAILTM_CAPABILITIES,
  }),
]);

export function listProviders() {
  return PROVIDER_DEFINITIONS.map((provider) => ({ ...provider }));
}

export function getProviderDefinition(providerId) {
  return PROVIDER_DEFINITIONS.find((provider) => provider.id === providerId) || null;
}

export function createProvider(providerId, overrides = {}) {
  const definition = getProviderDefinition(providerId);
  if (!definition) throw new Error(`Unknown provider: ${providerId}`);
  return createMailTmProvider({
    id: definition.id,
    name: definition.name,
    baseUrl: definition.baseUrl,
    ...overrides,
  });
}
