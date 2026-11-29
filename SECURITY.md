# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately to
the maintainers (for example, through the repository's private security advisory
feature) with:

- a description and impact,
- steps to reproduce,
- the Firefox and extension versions,
- any relevant logs with secrets removed.

You should receive an acknowledgement within a few days. Please allow time for a
fix before public disclosure.

## Supported versions

Only the latest release is supported with security fixes.

## Scope

In scope: extension code, manifest permissions, message rendering, URL handling,
storage of credentials, provider response validation, and the registration field
filler.

Out of scope: the availability, retention, or security of third-party providers;
messages or accounts already deleted by a provider; Firefox itself; social
engineering.

## Security properties the project aims to keep

- No remote code, no `eval`, no inline scripts.
- Untrusted message and provider data rendered only with `textContent`.
- Email HTML is converted to text, never rendered.
- Links are restricted to `http(s)` and opened only by explicit user action.
- No automatic form submission, CAPTCHA bypass, or credential collection.
- Optional host permission only for the provider API origin.
- No secrets committed to the repository and no embedded provider API keys.
- Tokens are kept in memory; passwords and message bodies are never logged.

Known residual risks (plaintext local credentials, heuristic detection, provider
trust, no end-to-end encryption) are documented in
[docs/privacy.md](docs/privacy.md).
