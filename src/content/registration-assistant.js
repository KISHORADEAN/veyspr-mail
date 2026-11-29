/**
 * Injected on demand with browser.scripting.executeScript after an explicit
 * user click. It fills one email field and never submits a form, reads other
 * fields, touches passwords, or bypasses any anti-abuse control.
 */
export function fillRegistrationEmail(email) {
  if (typeof document === 'undefined') return { ok: false, reason: 'no_document' };

  const selector =
    'input[type="email"], input[autocomplete="email"], input[name*="email" i], input[id*="email" i]';

  const usable = (element) =>
    element instanceof HTMLInputElement &&
    !element.disabled &&
    !element.readOnly &&
    element.offsetParent !== null;

  const active = document.activeElement;
  const activeIsEmail =
    active instanceof HTMLInputElement &&
    (active.type === 'email' ||
      /email/i.test(`${active.name} ${active.id} ${active.autocomplete}`));

  const fields = [...document.querySelectorAll(selector)].filter(usable);
  const target =
    (activeIsEmail && usable(active) ? active : null) ||
    fields.find((field) => !field.value.trim()) ||
    fields[0];

  if (!target) return { ok: false, reason: 'no_email_field' };

  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(target, email);
  target.dispatchEvent(new Event('input', { bubbles: true }));
  target.dispatchEvent(new Event('change', { bubbles: true }));
  target.focus();

  return { ok: true, field: target.name || target.id || target.type || 'email' };
}
