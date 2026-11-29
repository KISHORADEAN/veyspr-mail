# Privacy

Veyspr Mail is designed to collect as little as possible and to keep everything
local. This page describes exactly what is stored, what leaves the browser, and
what the limits are.

## What is stored locally

Stored with `browser.storage.local` under the `veyspr.*` namespace:

| Data | Contents | Retention |
| --- | --- | --- |
| Settings | Theme, refresh interval, notifications toggle, password defaults | Until changed or local data is cleared |
| Addresses | Email address, provider id, provider account id, provider account password | Until you remove the address or clear local data |
| Active address | Local id of the selected address | Until changed |
| Message cache | Sender, subject, preview, timestamp, seen flag, provider/address ids (no bodies) | 24 hours, max 50 per address |
| Notification ledger | `addressId:messageId` keys with timestamps | 7 days, pruned during polling |

Generated passwords are **not** stored. Message bodies are fetched for viewing
and not written to the cache. Attachments are not downloaded.

## What leaves the browser

Only requests to the provider API you use, and only after you grant the optional
host permission:

- `GET /domains` — discover domains.
- `POST /accounts` — create an address.
- `POST /token` — exchange address/password for a short-lived token.
- `GET /messages`, `GET /messages/{id}` — read inbox and messages.
- `PATCH /messages/{id}` — mark seen.
- `DELETE /accounts/{id}` — only when you explicitly delete an address remotely.
- `DELETE /messages/{id}` — exposed by the adapter, not used by the current UI.

The provider can see your IP address, the address you created, request times, and
message metadata as part of normal API operation. Veyspr does not add analytics,
telemetry, ads, tracking pixels, or third-party SDKs. There is no Veyspr server.

Notifications are generic: they say a new message arrived and never include the
sender, subject, address, or body.

## What is not collected

- No browsing history or page contents.
- No tabs metadata beyond the active tab id when you click “Fill on page”.
- No cookies.
- No contact lists, passwords, or credentials from websites.
- No message bodies in notifications or the local cache.
- No usage analytics or crash reporting.

## Local deletion vs provider deletion

- **Remove locally** (options page) deletes the address, its credentials, and its
  cached summaries from this Firefox profile. The provider may still hold the
  account and messages until its own retention policy removes them.
- **Delete at provider** (options page) calls the provider's documented account
  deletion endpoint. This permanently removes the account and messages at the
  provider and cannot be undone. Veyspr then removes the local entry.
- **Remove all local data** clears addresses, credentials, cache, notification
  ledger, and settings. It does not contact any provider.

## Permissions

| Permission | Scope | Justification |
| --- | --- | --- |
| `storage` | Local extension storage | Addresses, settings, cached summaries |
| `alarms` | Extension alarms | Enable opt-in periodic checks |
| `notifications` | Extension notifications | Optional new-message alerts |
| `activeTab` | Current tab, after a click | Fill an email field on request |
| `scripting` | Current tab, after a click | Inject the one-field filler |
| `https://api.mail.tm/*` (optional) | Provider API | Network access, granted at first use |

There are no install-time host permissions and no persistent content scripts.
The registration helper does not run until you click “Fill on page”.

## Security controls

- All provider and email strings are rendered with `textContent`.
- Email HTML is stripped to text; scripts, styles, and tags are removed.
- URLs must parse as `http(s)`; suspicious hosts and insecure links are flagged,
  and links are never opened automatically.
- Provider tokens are cached in memory for 15 minutes and are never logged.
- Errors surface status codes and short provider messages, not request bodies or
  credentials.
- Dependencies: none at runtime, none for tests.
- The extension requests no remote code and has a default MV3 CSP.

## Residual risks and honest limits

1. **Local credential storage.** Provider account passwords are stored in
   `storage.local` so the extension can re-authenticate. They are protected by
   Firefox profile permissions, not by application-level encryption. Anyone with
   access to the profile or a privileged extension could read them. A future
   version could derive a key from a user passphrase, but that adds significant
   complexity and is not implemented.
2. **Provider trust.** Messages and account state live at the provider. Veyspr
   cannot guarantee deletion, retention, confidentiality, or availability.
3. **No end-to-end encryption.** Veyspr does not implement E2E encryption and
   does not claim it. Transport security depends on the provider's HTTPS.
4. **OTP heuristic.** Detection can miss a code or flag a non-code. It never
   submits a code to a website, and every result is labeled as “possible”.
5. **Link inspection is heuristic.** A link can be malicious even if it looks
   ordinary. The hostname is shown and nothing opens without a click.
6. **Plain-text email.** Formatting and attachments are lost. Images and remote
   content are not loaded, which also reduces tracking.
7. **No anonymity guarantee.** Temporary email reduces exposure of your primary
   address; it does not make you anonymous. Your IP and usage patterns are still
   visible to the provider and to sites you sign up with.
8. **Background timing.** Firefox may delay or skip alarms while the browser is
   closed or suspended. Polling is periodic, not real-time.
9. **Shared provider quota.** The 8 requests/second limit is per IP and may be
   shared with other clients.

## Data removal checklist

1. Options → **Remove all local data** to wipe this browser’s Veyspr data.
2. For each temporary account you no longer need, use **Delete at provider**
   before removing it locally, or delete it through the provider’s site.
3. Uninstalling the extension removes its local storage with the extension data,
   but does not delete accounts at the provider.

## Changes

This document describes v0.1.0. Material changes to data handling should be
recorded in `CHANGELOG.md` and reflected here.
