const NAMED_ENTITIES = Object.assign(Object.create(null), {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
});

export function decodeEntities(value) {
  return String(value).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    const key = entity.toLowerCase();
    if (key.startsWith('#x')) {
      const code = Number.parseInt(key.slice(2), 16);
      if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    if (key.startsWith('#')) {
      const code = Number.parseInt(key.slice(1), 10);
      if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key) ? NAMED_ENTITIES[key] : match;
  });
}

/**
 * Converts untrusted email HTML into plain text. The result is only ever
 * inserted with textContent, so scripts and markup cannot execute.
 */
export function htmlToText(html) {
  if (!html) return '';
  let value = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote|section|article|table|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  value = decodeEntities(value)
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return value;
}

export function messageText(raw) {
  if (raw && typeof raw.text === 'string' && raw.text.trim()) return raw.text.trim();
  const html = Array.isArray(raw?.html) ? raw.html.join('\n') : raw?.html;
  return htmlToText(html);
}

function normalizeFrom(from) {
  if (!from) return { name: '', address: '' };
  if (typeof from === 'string') return { name: '', address: from };
  return {
    name: typeof from.name === 'string' ? from.name : '',
    address: typeof from.address === 'string' ? from.address : '',
  };
}

function normalizeDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Validates a provider message summary. Returns null for unusable entries so a
 * single malformed item cannot break the inbox.
 */
export function normalizeMessage(raw, { providerId = '', addressId = '', address = '' } = {}) {
  if (!raw || typeof raw !== 'object' || raw.id === undefined || raw.id === null) return null;
  return {
    id: String(raw.id),
    providerId,
    addressId,
    address,
    from: normalizeFrom(raw.from),
    subject: typeof raw.subject === 'string' && raw.subject ? raw.subject : '(no subject)',
    intro: typeof raw.intro === 'string' ? raw.intro : '',
    seen: Boolean(raw.seen),
    hasAttachments: Boolean(raw.hasAttachments),
    createdAt: normalizeDate(raw.createdAt),
  };
}

function messageTime(message) {
  const time = new Date(message.createdAt || 0).getTime();
  return Number.isNaN(time) ? 0 : time;
}

export function newestFirst(messages) {
  return [...messages].sort((a, b) => messageTime(b) - messageTime(a));
}

export function searchMessages(messages, query, context = {}) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return messages;
  return messages.filter((message) => {
    const fields = [
      message.from?.name,
      message.from?.address,
      message.subject,
      message.intro,
      message.address,
      context.address,
      context.providerName,
    ];
    return fields.some((field) => String(field || '').toLowerCase().includes(needle));
  });
}
