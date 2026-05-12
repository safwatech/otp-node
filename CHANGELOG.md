# Changelog

All notable changes to `@safwatech/otp` are documented here. This project
follows [Semantic Versioning](https://semver.org/).

## [0.1.0] — 2026-05-11

Initial public release.

- `OTPClient` — full coverage of `/api/v1/*`:
  - OTP: `sendOtp`, `verifyOtp`, `getStatus`, `usage`
  - Scheduled OTP: `scheduleOtp`, `cancelScheduled`, `listScheduled`
  - TOTP: `enrollTotp`, `verifyTotp`, `totpStatus`, `unenrollTotp`, `generateBackupCodes`
  - Magic links: `sendMagicLink`, `getMagicLink`, `cancelMagicLink`, `waitForMagicLink`
  - Silent push auth: `requestAuth`, `getAuthRequest`, `cancelAuthRequest`, `waitForAuth`
  - WebAuthn / passkeys: `webauthnRegister`, `webauthnAuthenticate`, `getWebauthn`,
    `cancelWebauthn`, `waitForWebauthn`
- `OTPClientError` carries HTTP status, decoded payload, and `retryAfter` for 429s.
- `verifyWebhook({ rawBody, secret, signatureHeader, timestampHeader })`
  helper for the `X-Webhook-Signature: v1=…` HMAC-SHA256 scheme.
- TypeScript declarations shipped under `types/index.d.ts`.
