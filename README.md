# Veyspr Mail

**Your Inbox. Your Other Identity.**

Veyspr Mail is a free, open-source Firefox extension for creating temporary email
addresses and reading verification messages without leaving the browser. It is
privacy-first, has no ads, no accounts, no paywall, no analytics, and no Veyspr
backend.

> **Status:** MVP (v0.1.0). Tested on Firefox 161 with the mail.tm API. One
> provider is verified and enabled. See [Known limitations](#known-limitations)
> and [docs/providers.md](docs/providers.md).

## Features

- **Instant address generation** through mail.tm, with loading, success, and
  error states. Failures are shown honestly; Veyspr never pretends an address
  was created.
- **Unified inbox** with sender, subject, timestamp, preview, manual refresh, and
  optional periodic checks.
- **Smart OTP detection** for labeled codes (4–10 characters, including
  alphanumeric codes and grouped formats such as `123-456`), with one-click copy.
- **Verification link inspection** that shows the destination hostname, flags
  insecure or unusual links, and only opens a link after you click it.
- **Up to 10 saved addresses**, each labeled with its provider. Switch between
  them, or remove local entries with a clear warning that this does not delete
  the account at the provider.
- **Local password generator** using Web Crypto, with configurable length and
  character sets. Generated passwords are never saved or transmitted.
- **Optional registration helper** that fills one email field on the current
  page after an explicit click. It never submits forms or bypasses CAPTCHAs,
  MFA, or rate limits.
- **Dark, light, and system themes** in a compact, keyboard-accessible popup.
- **Local search** across cached sender, subject, address, and provider metadata.

## Provider support

| Provider | Status | Verified | Capabilities |
| --- | --- | --- | --- |
| [mail.tm](https://mail.tm) | **Enabled** | 2026-11-29, live API | Create address, inbox, read message, delete address/message, mark seen |
| mail.gw | Candidate | API unreachable on 2026-11-29 | Documented as API-compatible with mail.tm, but not enabled |
| tempmail.lol | Candidate | Key/account required since 2026-11-26 | Not suitable for a keyless client-side MVP |
| temp-mail.io | Candidate | API key required | Key cannot be safely embedded |
| 1secmail | Candidate | API host unreachable | Not integrated |

Capabilities are declared per adapter. Optional methods are never assumed to
exist. See [docs/providers.md](docs/providers.md) for endpoints, terms, rate
limits, and verification notes.

mail.tm requires visible attribution; Veyspr links to it in the popup footer and
settings page. Veyspr does not proxy, mirror, or resell provider APIs, and does
not bypass provider limits.

## Install (temporary, for development)

Requires Firefox 142 or newer (Manifest V3 with Firefox data-collection
declarations).

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on…**.
3. Select `manifest.json` from this repository.
4. Click the Veyspr Mail toolbar button. On first use, grant access to
   `api.mail.tm` when prompted.

Temporary add-ons are removed when Firefox restarts. For a persistent install,
package and sign the extension (see [docs/development.md](docs/development.md)).

## Development

```sh
npm test          # unit tests, no network needed
npm run test:live # optional live mail.tm integration test (creates and deletes one address)
```

There are no runtime or test dependencies. Tests use Node's built-in test runner
and `node:assert`.

```text
manifest.json
src/
  background/background.js       event page: alarms, polling, notifications
  providers/mailtm.js            verified adapter (fetch injectable)
  providers/provider-registry.js enabled providers and capabilities
  inbox/                         message parsing, OTP, links, polling, dedupe
  addresses/address-manager.js   10-address limit, add/remove
  security/                      password generator, URL validation
  storage/                       storage schema, cache pruning, cleanup
  content/                       on-demand registration field filler
  popup/                         main UI
  options/                       settings, addresses, privacy, provider info
  ui/theme.css                   shared theme tokens
tests/unit/                      pure logic and adapter tests with mocks
tests/integration/               opt-in live provider test
docs/                            architecture, providers, privacy, development
```

Read [docs/architecture.md](docs/architecture.md) before changing storage,
polling, or provider behavior.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Save addresses, settings, and cached message summaries locally |
| `alarms` | Periodic inbox checks when you enable them |
| `notifications` | Optional new-message notifications without message contents |
| `activeTab` + `scripting` | Fill one email field only after you click “Fill on page” |
| `https://api.mail.tm/*` (optional) | Contact the provider only after you grant access |

No content scripts run by default. No `tabs`, `history`, `cookies`, or
`webRequest` access is requested. There are no host permissions at install time.

## Privacy and security summary

- Data stays in `browser.storage.local`, except requests to the provider you use.
- Provider account passwords are stored locally so Veyspr can re-authenticate.
  They are **not encrypted beyond Firefox profile protections** — documented
  residual risk.
- Email HTML is converted to plain text; nothing from a message is rendered as
  HTML or executed.
- Links are never opened automatically, and only `http(s)` URLs can be opened.
- No end-to-end encryption is implemented or claimed.
- Temporary email reduces exposure; it does not guarantee anonymity.

Full detail: [docs/privacy.md](docs/privacy.md). Report vulnerabilities using
[SECURITY.md](SECURITY.md).

## Known limitations

- Only **one verified provider** is enabled. The adapter architecture supports
  more, but the popup currently displays the enabled provider without a provider
  picker; address switching between saved addresses works.
- mail.tm is a third-party service with an 8 requests/second/IP limit and its own
  retention policy. Veyspr cannot guarantee availability or message retention.
- Polling is periodic, not real-time. Firefox may delay background alarms.
- mail.tm has no documented real-time inbox push for this client; `realtime` is
  reported as unsupported.
- HTML email is shown as plain text. Attachments are not supported in the MVP.
- OTP detection is a heuristic and can miss or misidentify codes.
- The registration helper fills one email field only; it does not fill passwords
  or submit forms.
- Cached summaries are kept for 24 hours (up to 50 messages per address).
- The provider API changed response negotiation during development; the adapter
  accepts both Hydra collections and bare arrays, but future API changes can
  still break it.
- Not yet validated on Firefox for Android. The UI is responsive but not
  touch-tested.

## Roadmap

1. Verify and enable a second independent provider (see candidates in
   [docs/providers.md](docs/providers.md)).
2. Optional provider-specific credential support for user-supplied API keys.
3. Better unread-state reconciliation and provider health reporting.
4. Firefox for Android verification.
5. AMO listing screenshots and signed release.

## Contributing

Issues and pull requests are welcome. Keep adapters honest: only declare
capabilities that are verified, add tests with mocked HTTP, and do not commit
credentials. See [docs/development.md](docs/development.md).

## License

MIT. See [LICENSE](LICENSE).

Veyspr Mail is an independent project and is not affiliated with mail.tm or any
other provider. Provider names and services belong to their operators.
