# Providers

Veyspr Mail only enables integrations that have been checked against official
documentation and a live API. This page records what was verified, what was not,
and why.

## Verification summary (2026-11-29)

| Provider | Official docs | Auth | Address creation | Inbox/read | Deletion | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| mail.tm | <https://docs.mail.tm> | Address + password → bearer token | Verified live | Verified live | Verified live | **Enabled** |
| mail.gw | <https://docs.mail.gw> | Same model | Documented | Documented | Documented | Candidate — `api.mail.gw:443` refused connections |
| tempmail.lol | <https://tempmail.lol/en/api/> | API key/account required since 2026-11-26 | Documented | Documented | Key-gated | Candidate — not client-safe for MVP |
| temp-mail.io | <https://docs.temp-mail.io> | API key | Documented | Documented | Key-gated | Candidate — key cannot be embedded |
| 1secmail | Historically public API | None | Unreachable | Unreachable | Unreachable | Candidate — API host unreachable |

No unverified provider is registered in the extension. Candidate services are
not shown as working, and no endpoints were invented.

## mail.tm

- Base URL: `https://api.mail.tm`
- Documentation: <https://docs.mail.tm>
- Authentication: create an account with `POST /accounts`, then exchange
  `{ address, password }` at `POST /token` for a bearer token.
- Rate limit: **8 requests/second per IP**.
- Terms: no illegal activity, no reselling, no proxying/mirroring the API under a
  different domain, and visible attribution is required. Veyspr links to mail.tm
  in the popup footer and settings page, and does not proxy or resell the API.

### Endpoints used

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/domains?page=1` | Discover active public domains |
| POST | `/accounts` | Create an address |
| POST | `/token` | Obtain a bearer token |
| GET | `/messages?page=1` | List inbox summaries (follows up to 5 pages) |
| GET | `/messages/{id}` | Read a message |
| PATCH | `/messages/{id}` | Mark seen |
| DELETE | `/messages/{id}` | Delete a message (capability exposed; UI does not use it yet) |
| DELETE | `/accounts/{id}` | Delete the address remotely |

### Capabilities reported by the adapter

```js
{
  createAddress: true,
  listMessages: true,
  getMessage: true,
  markSeen: true,
  deleteMessage: true,
  deleteAddress: true,
  checkStatus: true,
  realtime: false,
  attachments: false
}
```

`realtime: false` is deliberate: this client uses periodic polling, not SSE.
Attachments are not rendered in the MVP.

### Live verification performed

On 2026-11-29 the following were executed against the real API:

1. `GET /domains` returned an active domain.
2. `POST /accounts` created a disposable account.
3. `POST /token` returned a bearer token.
4. `GET /messages` returned an empty inbox collection.
5. `DELETE /accounts/{id}` returned HTTP 204.
6. The automated live test created an address, listed its inbox, checked domain
   status, and deleted the account.

No credentials from this verification are stored in the repository.

### Observed API variation

The API negotiates response shapes on `Accept`:

- `Accept: application/json` can return a **bare array**.
- `Accept: application/ld+json` returns a **Hydra collection** with
  `hydra:member` and pagination links.

The adapter requests `application/ld+json` but accepts both shapes. This was
caught by the live test, which initially failed, and is now covered by a unit
test. Future API changes may still require adapter updates.

### mail.tm limitations

- Third-party availability and retention are outside Veyspr's control.
- One account had a 40 MB quota during verification; this is provider-defined and
  may change.
- The 8 QPS limit applies per IP. Veyspr polls sequentially and no more often than
  once per minute, but other clients on the same IP share the quota.
- Messages and accounts can expire or be deleted by the provider without notice.

## Candidates and why they are not enabled

### mail.gw

Official docs at <https://docs.mail.gw> describe an API compatible with mail.tm
with only the base URL changed. On 2026-11-29, `api.mail.gw` resolved to
`135.181.20.167` but TCP port 443 was refused. Because the service was not
reachable, it is not registered as a working provider. The adapter architecture
can support it once reachability and terms are re-verified.

### tempmail.lol

Historically keyless, but its documentation and API now require an account/API
key to create inboxes (free tier included), effective 2026-11-26. Free inboxes
also expire after one hour, and v2 reads consume messages. Supporting it would
require a user-supplied key stored locally and a distinct adapter. That is a
roadmap item, not an MVP feature.

### temp-mail.io

Official API requires an API key. Embedding a private key in an open-source
client would expose it, and asking every user for a key is not useful for an
instant-address MVP. Not integrated.

### 1secmail

The historical public API endpoints did not resolve during verification. Not
integrated.

### Guerrilla Mail and similar

No verified, official public API documentation was found during this phase.
Scraping undocumented endpoints would violate the project's honesty rule, so it
was not attempted.

## Adding a provider

1. Read the provider's official documentation and terms.
2. Verify every intended capability live with a throwaway account.
3. Determine auth: if it needs a secret that cannot safely live client-side,
   either implement a documented user-supplied-key flow or do not integrate it.
4. Add an adapter factory exporting the same shape as `mailtm.js`. Declare only
   capabilities you verified. Normalize responses and validate shapes.
5. Register it in `src/providers/provider-registry.js` with docs, rate limit, and
   attribution metadata.
6. Add the exact origin to `optional_host_permissions` in `manifest.json`.
7. Add mocked unit tests for success, malformed payloads, timeouts, rate limits,
   and auth failure.
8. Add an opt-in live test, run it, and record the date and results here.
9. Update the popup provider badge/selection and options capability table if the
   UI assumes a single provider.
10. Update README, CHANGELOG, and privacy documentation.

Do not declare a capability the provider does not document, and do not silently
fall back to another provider when one fails.
