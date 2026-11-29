# Development

## Prerequisites

- Firefox 142 or newer (MV3, event pages, Firefox data-collection declarations).
- Node.js 20 or newer for tests and packaging.
- Optional: `web-ext` for linting, building, and signing.

There are no npm dependencies to install.

## Load the extension temporarily

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Choose `manifest.json`.
4. Open the toolbar popup. On first use, Firefox asks for access to
   `https://api.mail.tm/*`; grant it.

To inspect the background event page or popup, use the **Inspect** buttons in
`about:debugging`. Network requests appear in the extension context’s console.

## Run tests

```sh
npm test
```

Runs `tests/unit/*.test.js` with Node’s built-in test runner. No network access or
secrets required. Last run: **63 passed, 0 failed** (2026-11-29).

```sh
npm run test:live
```

Opt-in live test against `api.mail.tm`. It creates one disposable address, lists
its inbox, checks domain status, and deletes the account in a `finally` block.
Last run: **1 passed** (2026-11-29). This test contacts a third-party service and
consumes a small amount of its quota.

## Lint and package

```sh
npx web-ext lint --source-dir .
npx web-ext build --source-dir . --overwrite-dest
```

The built ZIP contains source plus manifest, icons, and docs. `web-ext` excludes
`tests/`, `docs/`, and `node_modules` only if configured; use `--ignore-files`
when you want a minimal archive:

```sh
npx web-ext build \
  --source-dir . \
  --overwrite-dest \
  --ignore-files 'tests/**' 'docs/**' 'package.json' 'CHANGELOG.md' 'README.md' 'LICENSE' 'web-ext-artifacts/**'
```

## Manual test checklist

1. Load as a temporary add-on; confirm no install-time host permission prompt.
2. Generate an address. Confirm the permission prompt, then a real address.
3. Copy the address and confirm the toast.
4. Refresh an empty inbox; confirm “Inbox is empty” (not a fake message).
5. Sign up for a test service that sends an email; refresh.
6. Open the message. Confirm sender, subject, time, and plain-text body.
7. Confirm detected codes copy and links show a hostname before opening.
8. Generate a second address; switch between them; confirm independent inboxes.
9. Add entries until 10; confirm the 11th is blocked with a clear message.
10. Open Options; remove a local entry; confirm the explanation.
11. Enable auto-refresh and notifications; send a test message; confirm one
    notification and no duplicate after the next poll.
12. Toggle dark/light/system themes; navigate by keyboard only.
13. Clear cached messages; confirm the inbox still lists addresses but loses
    cached summaries.
14. Remove all local data; confirm the popup returns to the empty state.
15. Simulate an outage (offline mode); confirm a readable error, not a fake
    success.

## Code conventions

- Vanilla ES modules, `browser.*` APIs, no bundler.
- Pure logic in `src/inbox`, `src/security`, `src/addresses`, `src/storage`;
  DOM and `browser` access stay in popup/options/background.
- Inject `fetchImpl`, `now`, `cryptoImpl`, or a fake storage area in tests.
- Validate provider responses. Throw `ProviderError` with a stable `code`.
- Never `innerHTML` untrusted data. Use `textContent`.
- Never log tokens, passwords, or message bodies.
- Keep adapter capabilities truthful and update docs/providers.md.

## Adding a provider

Follow the checklist in [providers.md](providers.md). In short: verify the live
API and terms, implement the adapter shape with validated responses, declare only
verified capabilities, register it, add its exact origin to
`optional_host_permissions`, add mocked tests, run a live test, and document the
results.

## AMO submission checklist

- [x] Manifest V3 with `browser_specific_settings.gecko.id`.
- [x] `data_collection_permissions.required: ["none"]` (nothing collected).
- [x] Icons: 16, 32, 48, 96, 128 PNG.
- [x] Permission justifications (README and docs/privacy.md).
- [x] Privacy policy content (docs/privacy.md; host it publicly for AMO).
- [x] Source is unminified and self-contained; no remote code.
- [x] No analytics, ads, or telemetry.
- [x] Automated tests documented.
- [ ] Firefox for Android verification.
- [ ] Store screenshots (popup inbox, message view, options).
- [ ] Public repository URL and support contact.
- [ ] Signed XPI via `web-ext sign --api-key … --api-secret …` (AMO credentials;
      never commit them).

### Suggested listing copy

> Veyspr Mail creates temporary email addresses and reads verification messages
> in Firefox. It supports mail.tm today, keeps up to 10 addresses, detects
> possible verification codes, inspects links before opening them, and generates
> passwords locally. No ads, no tracking, no account, no paywall. Open source
> under MIT.
>
> Temporary email reduces exposure; it does not guarantee anonymity. Provider
> availability and retention are outside the extension’s control.

### Permission justification text

- `storage`: save user-created addresses, preferences, and message summaries
  locally.
- `alarms`: run inbox checks at the interval the user selects.
- `notifications`: alert the user to new messages when enabled.
- `activeTab`, `scripting`: fill a single email field on the current page after an
  explicit click.
- Optional `https://api.mail.tm/*`: contact the provider API to create addresses
  and retrieve mail. Requested only when the user first acts.

## Release checklist

1. Update `version` in `manifest.json` and `package.json`; add a CHANGELOG entry.
2. Run `npm test` and, when appropriate, `npm run test:live`.
3. Run `npx web-ext lint --source-dir .`; fix all errors.
4. Run the manual checklist on a clean Firefox profile.
5. Package and sign.
6. Tag the release and attach the signed XPI.
