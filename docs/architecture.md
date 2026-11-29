# Architecture

## Goals

Veyspr Mail is a small, auditable Firefox extension that keeps temporary email
workflow local. The design prioritizes:

1. **Honest integrations** — adapters expose only verified capabilities, and
   failures surface as errors instead of simulated success.
2. **Least privilege** — one optional provider origin, no persistent content
   scripts, no browsing-history access.
3. **Testable core** — parsing, detection, limits, storage cleanup, and adapters
   are pure ES modules with injected HTTP/clock/randomness where needed.
4. **No backend** — the extension talks directly to documented provider APIs.

## Runtime topology

```text
┌──────────────── popup (extension page) ────────────────┐
│ creates addresses, fetches inbox, reads messages,      │
│ searches cache, generates passwords, copies values     │
└───────────────┬─────────────────────────────┬──────────┘
                │ browser.* APIs              │ fetch (host permission)
                ▼                             ▼
┌──── background event page ────┐      ┌───────────────┐
│ alarms, periodic polling,     │─────▶│  mail.tm API  │
│ notification dedupe           │      └───────────────┘
└───────────────┬───────────────┘
                │
                ▼
      browser.storage.local

Options page: settings, address management, remote deletion, privacy notes.
Injected function: fills one email field, only after a popup click.
```

Firefox MV3 does not support background service workers; Veyspr uses
`background.scripts` with `"type": "module"`, which Firefox runs as a
non-persistent event page. Listeners are registered at the top level so the event
page can wake for alarms and storage changes.

## Module map

| Path | Responsibility |
| --- | --- |
| `src/background/background.js` | Alarm scheduling, polling orchestration, notifications |
| `src/providers/mailtm.js` | mail.tm adapter: HTTP, auth token cache, normalization |
| `src/providers/provider-registry.js` | Enabled provider definitions and factory |
| `src/providers/errors.js` | Typed provider errors and safe user messages |
| `src/inbox/message-parser.js` | Summary normalization, HTML→text, search |
| `src/inbox/otp-detector.js` | Local verification-code heuristic |
| `src/inbox/link-detector.js` | Link extraction and risk flags |
| `src/inbox/poller.js` | Sequential polling and overlap prevention |
| `src/inbox/notification-ledger.js` | Notification de-duplication keys |
| `src/addresses/address-manager.js` | 10-address limit, add/remove, duplicates |
| `src/security/password-generator.js` | Web Crypto password generation |
| `src/security/url-validation.js` | `http(s)`-only URL parsing, host checks |
| `src/storage/defaults.js` | Storage keys, TTLs, default settings |
| `src/storage/storage-manager.js` | Typed access, cache/ledger pruning, wipe |
| `src/content/registration-assistant.js` | On-demand one-field form fill |
| `src/popup/*` | Main UI |
| `src/options/*` | Settings and data management |
| `src/ui/theme.css` | Shared design tokens and accessibility defaults |

## Provider contract

Adapters are factory objects rather than classes, to keep injection simple:

```js
const provider = createProvider('mailtm');

provider.capabilities;
// { createAddress, listMessages, getMessage, markSeen,
//   deleteMessage, deleteAddress, checkStatus, realtime, attachments }

await provider.createAddress();          // -> { providerId, address, password, accountId }
await provider.listMessages(address);    // -> normalized summaries
await provider.getMessage(id, address);  // -> summary + plain `text`
await provider.markSeen(id, address);    // optional in UI, declared in capabilities
await provider.deleteAddress(address);
await provider.checkStatus();
```

Optional methods are only called when the matching capability is true. Unknown
providers fail loudly in the registry instead of silently falling back.

## Data flows

### Create address

1. Popup click requests the optional host permission (user gesture).
2. Adapter `GET /domains`, chooses an active public domain.
3. Generates a random local part and a 24-character password via Web Crypto.
4. `POST /accounts`; retries up to 3 times only on HTTP 422 (local part taken).
5. `address-manager.addAddress` enforces the limit and duplicate rule.
6. Address, provider id, account id, and password are saved locally.
7. No success message is shown unless the provider returned a valid account.

### Refresh inbox

1. Adapter `POST /token` with the saved address/password (cached 15 minutes in
   memory), then `GET /messages?page=1`.
2. Accepts both Hydra collections (`hydra:member`) and bare arrays, since the API
   negotiates shapes by `Accept`.
3. Validates each message; malformed entries are skipped rather than breaking
   the inbox.
4. Saves at most 50 summaries, sorted newest first, with a 24-hour TTL.
5. Popup renders from cache; provider failures show an error and keep the cached
   view.

### Read message

1. `GET /messages/{id}` with token.
2. HTML is converted to text; raw HTML never reaches the DOM.
3. OTP and link detection run locally on the returned text.
4. `PATCH /messages/{id}` marks the message seen; failure is non-fatal.
5. Link opening re-validates `http(s)` and requires a click.

### Background polling

Enabled only when **auto-refresh** and **notifications** are both on. A single
`veyspr-poll` alarm runs no more often than once per minute. Polling is
sequential across addresses; `createPoller` returns the in-flight promise for
concurrent calls. New message ids are recorded in a 7-day ledger so the same
message is notified once. Notifications contain no sender, subject, address, or
body.

## Storage schema

All data lives in `browser.storage.local` under namespaced keys:

```js
{
  "veyspr.settings": {
    "theme": "system" | "dark" | "light",
    "autoRefresh": false,
    "refreshMinutes": 5,
    "notifications": false,
    "password": { "length": 20, "lowercase": true, "uppercase": true,
                  "digits": true, "symbols": true }
  },
  "veyspr.addresses": [{
    "id": "uuid",
    "providerId": "mailtm",
    "address": "user@domain",
    "password": "provider account password",
    "accountId": "provider account id",
    "createdAt": "ISO date"
  }],
  "veyspr.activeAddressId": "uuid",
  "veyspr.messageCache": {
    "uuid": { "fetchedAt": 0, "messages": [/* summaries only */] }
  },
  "veyspr.notified": { "uuid:messageId": 0 /* timestamp */ }
}
```

There is a deliberate separation between configuration/credentials
(`settings`, `addresses`) and untrusted cached metadata (`messageCache`).
`clearLocalData` removes every namespace key and reinstalls defaults.

## Security boundaries

- **Untrusted input:** provider JSON, email text/HTML, links, sender fields.
- **Trusted:** extension code and `browser.storage.local` values written by it.
- All untrusted strings are inserted with `textContent`.
- URLs are parsed with `URL` and restricted to `http(s)`; suspicious hosts are
  flagged, never auto-opened.
- No `innerHTML` is used for message data.
- Provider errors include only status codes and short server details; tokens,
  passwords, and message bodies are never logged.
- The registration helper runs only on explicit user action with `activeTab` +
  `scripting`, fills one email input, and never submits.

## Testing strategy

- Pure modules are tested directly with Node's test runner.
- The adapter is tested with a fake `fetch` for success, 4xx/5xx mapping, invalid
  JSON, malformed collections, and timeouts.
- Polling tests assert overlap prevention, error isolation, and one-time
  notification behavior.
- Storage tests use a fake storage area for TTL pruning and full cleanup.
- The live test is opt-in (`npm run test:live`) so the default suite never needs
  network access or credentials.

## Deliberate trade-offs

| Decision | Reason |
| --- | --- |
| Popup calls provider directly | Avoids duplicate request logic; host permission applies to extension pages |
| Background event page, not service worker | Firefox MV3 support and reliable alarm wake-ups |
| No HTML email rendering | Removes most injection risk; costs formatting |
| Optional host permission | Nothing external is contacted until the user acts |
| One alarm for all addresses | Simple, rate-limit friendly, no overlapping timers |
| Backend-free storage | No server, but credentials rely on Firefox profile security |

## Next steps

- Add a second provider after verifying its API, terms, and auth model.
- Add provider health checks to the options UI.
- Consider an optional, user-supplied API key flow for key-based providers.
- Test on Firefox for Android.
