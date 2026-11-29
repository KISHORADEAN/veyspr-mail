const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export function isIpHost(hostname) {
  return IPV4.test(hostname) || hostname.startsWith('[') || hostname.includes(':');
}

export function isSuspiciousHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return isIpHost(host) || host.startsWith('xn--') || !host.includes('.') || host === 'localhost';
}

/**
 * Parses an untrusted URL and only allows http(s).
 * Returns { ok: true, url, hostname, secure } or { ok: false, reason }.
 */
export function parseHttpUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return { ok: false, reason: 'empty' };
  if (/\s/.test(value)) return { ok: false, reason: 'whitespace' };

  let url;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, reason: 'unsupported_scheme' };
  }
  if (!url.hostname) return { ok: false, reason: 'missing_host' };

  return {
    ok: true,
    url: url.href,
    hostname: url.hostname,
    secure: url.protocol === 'https:',
    hasCredentials: Boolean(url.username || url.password),
    hasNonStandardPort: Boolean(url.port) && url.port !== '80' && url.port !== '443',
  };
}
