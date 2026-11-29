export class ProviderError extends Error {
  constructor(code, message, { status = 0, retryAfterMs = null, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'ProviderError';
    this.code = code;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

const STATUS_CODES = new Map([
  [400, 'invalid_request'],
  [401, 'unauthorized'],
  [403, 'unauthorized'],
  [404, 'not_found'],
  [422, 'invalid_request'],
  [429, 'rate_limited'],
]);

export function statusToCode(status) {
  if (STATUS_CODES.has(status)) return STATUS_CODES.get(status);
  if (status === 408) return 'timeout';
  if (status >= 500) return 'provider_unavailable';
  return 'http_error';
}

const USER_MESSAGES = {
  network: 'Could not reach the provider. Check your connection and try again.',
  timeout: 'The provider took too long to respond. Try again.',
  rate_limited: 'The provider rate limit was reached. Wait a moment before trying again.',
  unauthorized: 'The provider rejected this address. It may have expired or been deleted.',
  not_found: 'The provider could not find that address or message. It may have expired.',
  invalid_request: 'The provider rejected the request.',
  invalid_response: 'The provider returned an unexpected response. Its API may have changed.',
  provider_unavailable: 'The provider is temporarily unavailable. Try again later.',
  no_domains: 'The provider has no active domains right now. Try another time.',
  creation_failed: 'The provider could not create an address right now.',
  permissions: 'Veyspr Mail needs permission to contact the provider.',
  http_error: 'The provider request failed.',
  unknown: 'Something went wrong while talking to the provider.',
};

export function toUserMessage(error) {
  if (error && error.code === 'address_limit') return error.message;
  if (error && error.code === 'duplicate_address') return error.message;
  if (error && error.name === 'ProviderError') {
    return USER_MESSAGES[error.code] || USER_MESSAGES.unknown;
  }
  return USER_MESSAGES.unknown;
}
