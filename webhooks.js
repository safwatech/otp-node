// Webhook signature verification.
//
// The platform sends three headers per delivery:
//
//   X-Webhook-Timestamp: 1714573200            (Unix seconds, as text)
//   X-Webhook-Signature: v1=<hex hmac_sha256>  (over "{ts}.{body}")
//   X-Webhook-Id: 42                            (stable per delivery)
//
// `verifyWebhook` does the recommended three-step check (timestamp freshness
// → extract the `v1=` segment → recompute & constant-time compare).
//
// The legacy `X-Signature` header (hex hmac over body only, no timestamp) is
// still sent for older receivers; prefer `v1`.

import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Verify a webhook delivery.
 *
 * @param {Object}             args
 * @param {Buffer|string}      args.rawBody          The raw request body (bytes preferred).
 * @param {string}             args.secret           The service's callback secret.
 * @param {string}             args.signatureHeader  `X-Webhook-Signature` value.
 * @param {string}             args.timestampHeader  `X-Webhook-Timestamp` value.
 * @param {number}             [args.toleranceSeconds=300]
 * @returns {boolean}
 */
export function verifyWebhook({
  rawBody,
  secret,
  signatureHeader,
  timestampHeader,
  toleranceSeconds = 300,
}) {
  const ts = Number.parseInt(timestampHeader, 10)
  if (!Number.isFinite(ts)) return false
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > toleranceSeconds) return false

  let sig = null
  for (const part of (signatureHeader || '').split(',')) {
    const p = part.trim()
    if (p.startsWith('v1=')) {
      sig = p.slice(3)
      break
    }
  }
  if (!sig) return false

  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody)
  const signed = Buffer.concat([Buffer.from(`${ts}.`), bodyBuf])
  const expected = createHmac('sha256', secret).update(signed).digest('hex')

  // Constant-time compare; lengths must match for `timingSafeEqual`.
  if (expected.length !== sig.length) return false
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(sig))
  } catch {
    return false
  }
}
