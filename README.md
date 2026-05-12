# @safwatech/otp

Official Node.js SDK for the **Safwatech OTP / verification platform** — OTP
(push / SMS / email / WhatsApp), TOTP authenticator (RFC 6238) with backup
codes, magic links, silent push approval, and WebAuthn / passkeys.

```bash
npm install @safwatech/otp
```

Requires Node ≥ 18 (uses global `fetch`). ESM-only. TypeScript types shipped.

## Quick start

```js
import { OTPClient } from '@safwatech/otp'

const client = new OTPClient({
  apiKey: 'sk_test_…',                       // or sk_live_…
  baseUrl: 'https://otp.safwatech.com.ly',
})

const sent = await client.sendOtp({
  phone: '+218911234567',
  channel: 'sms',
  referenceId: 'order-42',
})

// Sandbox keys echo back `otp_code` so you can round-trip without delivery.
if (sent.result.otp_code) {
  await client.verifyOtp({
    phone: '+218911234567',
    code: sent.result.otp_code,
    referenceId: 'order-42',
  })
}
```

API keys are issued from the client portal. `sk_test_*` keys put the call in
**sandbox** mode — no real delivery, no quota consumption, responses are
stamped with `X-Sandbox: true`.

## Response envelope

Every endpoint returns the platform's JSON envelope verbatim:

```js
{ status: 'success', result: { /* endpoint-specific */ } }
```

Errors throw `OTPClientError`:

```js
import { OTPClientError } from '@safwatech/otp'

try {
  await client.sendOtp({ phone: '+218911234567' })
} catch (err) {
  if (err instanceof OTPClientError && err.status === 429) {
    await sleep((err.retryAfter ?? 1) * 1000)
    // retry…
  }
}
```

## Methods

| Surface | Methods |
| --- | --- |
| **OTP** | `sendOtp` · `verifyOtp` · `getStatus` · `usage` |
| **Scheduled** | `scheduleOtp` · `cancelScheduled` · `listScheduled` |
| **TOTP** | `enrollTotp` · `verifyTotp` · `totpStatus` · `unenrollTotp` · `generateBackupCodes` |
| **Magic links** | `sendMagicLink` · `getMagicLink` · `cancelMagicLink` · `waitForMagicLink` |
| **Silent push auth** | `requestAuth` · `getAuthRequest` · `cancelAuthRequest` · `waitForAuth` |
| **WebAuthn / passkeys** | `webauthnRegister` · `webauthnAuthenticate` · `getWebauthn` · `cancelWebauthn` · `waitForWebauthn` |

The `waitFor*` helpers poll the matching `get*` endpoint until the request
reaches a terminal state (e.g. `consumed | expired | cancelled` for magic
links) or `timeoutMs` elapses; they return the final polled response.

## Verifying webhooks

```js
import { verifyWebhook } from '@safwatech/otp'

app.post('/webhooks/otp', express.raw({ type: '*/*' }), (req, res) => {
  const ok = verifyWebhook({
    rawBody: req.body,                                  // Buffer
    secret: process.env.OTP_WEBHOOK_SECRET,
    signatureHeader: req.get('X-Webhook-Signature') ?? '',
    timestampHeader: req.get('X-Webhook-Timestamp') ?? '',
  })
  if (!ok) return res.status(401).end()
  // …process JSON.parse(req.body.toString())
  res.status(200).end()
})
```

The header format is `X-Webhook-Signature: v1=<hex>` over `"{timestamp}.{body}"`
(HMAC-SHA256). A 300 s tolerance window is enforced by default.

## Examples & docs

- Live API reference: <https://otp.safwatech.com.ly/docs>
- Runnable scripts: `sdks/examples/` in the source repo (`node_example.mjs`,
  `magic_link.mjs`, `silent_auth.mjs`, `totp_enroll.mjs`, `webauthn.mjs`,
  `verify_webhook.mjs`).

## Development

```bash
npm install
npm test
```

## License

MIT. See [LICENSE](LICENSE).
