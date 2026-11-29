/**
 * Heuristic verification-code detection. It reads only message text returned by
 * the provider and never contacts the sender or submits anything.
 *
 * A "detected code" is a suggestion, not a guarantee. Codes are only reported
 * when a verification word introduces them or they are grouped like 123-456.
 */

const LABEL_RE = /\b(?:verification|security|confirmation|one[\s-]?time|otp|passcode|pin|code|token)\b/gi;
const STRONG_LABELS = /verification|security|confirmation|one[\s-]?time|otp|passcode|token/i;
const CODE_TOKEN_RE = /\b(?:[A-Za-z0-9]{3,5}[-\s][A-Za-z0-9]{3,5}|[A-Za-z0-9]{4,10})\b/g;
const CODE_WINDOW = 60;

function plausible(code) {
  if (code.length < 4 || code.length > 10) return false;
  if (!/\d/.test(code)) return false;
  if (/^\d{4}$/.test(code)) {
    const year = Number(code);
    if (year >= 1900 && year <= 2099) return false;
  }
  return true;
}

function contextAround(text, index, length) {
  const start = Math.max(0, index - 42);
  const end = Math.min(text.length, index + length + 42);
  return text.slice(start, end).replace(/\s+/g, ' ').trim();
}

export function detectCodes({ subject = '', text = '' } = {}) {
  const source = `${subject}\n${text}`;
  const found = new Map();

  LABEL_RE.lastIndex = 0;
  let label;
  while ((label = LABEL_RE.exec(source)) !== null) {
    const rest = source.slice(label.index + label[0].length, label.index + label[0].length + CODE_WINDOW);
    const tokens = [...rest.matchAll(CODE_TOKEN_RE)];

    for (const token of tokens) {
      const rawCode = token[0];
      const code = rawCode.replace(/[\s-]/g, '');
      if (!plausible(code) || found.has(code)) continue;

      const confidence = STRONG_LABELS.test(label[0]) ? 'high' : 'medium';
      found.set(code, {
        code,
        confidence,
        context: contextAround(source, label.index, label[0].length + token.index + rawCode.length),
      });
      break;
    }
    if (found.size >= 3) break;
  }

  return [...found.values()];
}
