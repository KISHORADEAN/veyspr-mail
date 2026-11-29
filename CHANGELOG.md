# Changelog

All notable changes to Veyspr Mail are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [0.1.0] — 2026-11-29

### Added

- Manifest V3 Firefox extension with a background event page.
- mail.tm provider adapter, verified against the live API on 2026-11-29:
  domain discovery, account creation, token auth, inbox listing, message
  reading, mark-as-seen, and address deletion.
- Provider registry with explicit, per-provider capability reporting.
- Local address manager with a hard limit of 10 saved addresses and duplicate
  detection.
- Popup with address generation, copy, switching, inbox, message reading,
  manual refresh, search, and password generation.
- OTP detection for labeled numeric and alphanumeric codes, with copy actions.
- Verification-link detection with hostname display, risk flags, and explicit
  user-controlled opening.
- Password generator using Web Crypto with unbiased selection and configurable
  character sets.
- Optional periodic polling via `browser.alarms`, overlap prevention, and
  duplicate-notification prevention.
- Optional generic notifications that never include message contents.
- Registration email field filler injected only on explicit user action.
- Options page: theme, refresh, notifications, password defaults, address
  management (local remove and remote delete), cache cleanup, local data wipe,
  and provider information.
- Plain-text email rendering; no message HTML is rendered or executed.
- Unit tests with mocked providers and a separate opt-in live integration test.
- Documentation for architecture, providers, privacy, and development.

### Known limitations

- Only one provider (mail.tm) is verified and enabled.
- No attachments, no real-time push, no end-to-end encryption.
- Provider passwords are stored unencrypted in local extension storage.
- Firefox for Android is not tested.

[0.1.0]: https://github.com/veyspr/veyspr-mail/releases/tag/v0.1.0
