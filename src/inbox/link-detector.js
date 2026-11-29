import { parseHttpUrl, isSuspiciousHost } from '../security/url-validation.js';

const URL_RE = /\bhttps?:\/\/[^\s<>"'`]+/gi;
const VERIFY_WORDS = /(verify|confirm|activate|validation|validate|token|reset|signin|login|auth|unsubscribe)/i;

function trimTrailing(value) {
  return value.replace(/[.,;:!?)\]}>'"]+$/g, '');
}

/**
 * Extracts http(s) links from untrusted text. Links are never opened here;
 * callers must show the hostname and wait for an explicit user action.
 */
export function extractLinks(text, { limit = 20 } = {}) {
  const source = String(text || '');
  const links = [];
  const seen = new Set();

  URL_RE.lastIndex = 0;
  let match;
  while ((match = URL_RE.exec(source)) !== null) {
    const parsed = parseHttpUrl(trimTrailing(match[0]));
    if (!parsed.ok || seen.has(parsed.url)) continue;

    const flags = [];
    if (!parsed.secure) flags.push('Not HTTPS');
    if (parsed.hasCredentials) flags.push('Contains username/password');
    if (parsed.hasNonStandardPort) flags.push('Non-standard port');
    if (isSuspiciousHost(parsed.hostname)) flags.push('Unusual hostname');
    if (parsed.url.length > 200) flags.push('Very long URL');

    const url = new URL(parsed.url);
    seen.add(parsed.url);
    links.push({
      url: parsed.url,
      hostname: parsed.hostname,
      likelyVerification: VERIFY_WORDS.test(`${url.pathname}${url.search}`),
      suspicious: flags.length > 0,
      flags,
    });
    if (links.length >= limit) break;
  }
  return links;
}
