// Node.js client for the Safwatech OTP / verification HTTP API.
//
// Requires: Node 18+ (uses global fetch).
//
// Usage:
//   import { OTPClient } from '@safwatech/otp'
//   const client = new OTPClient({ apiKey: 'sk_test_…', baseUrl: 'https://otp.safwatech.com.ly' })
//   const resp = await client.sendOtp({ phone: '+218911234567', channel: 'sms' })
//   await client.verifyOtp({ phone: '+218911234567', code: '123456' })

const SDK_VERSION = '0.1.0'
const DEFAULT_USER_AGENT = `safwatech-otp-node/${SDK_VERSION}`

export class OTPClientError extends Error {
  /**
   * @param {number} status        HTTP status code.
   * @param {any}    payload       Decoded JSON body (or `{ raw }` fallback).
   * @param {number|null} retryAfter `Retry-After` header on 429s, in seconds.
   */
  constructor(status, payload, retryAfter = null) {
    super(`OTP API error ${status}: ${JSON.stringify(payload)}`)
    this.name = 'OTPClientError'
    this.status = status
    this.payload = payload
    this.retryAfter = retryAfter
  }
}

export class OTPClient {
  constructor({ apiKey, baseUrl, timeoutMs = 15000, userAgent = DEFAULT_USER_AGENT, fetch: fetchImpl } = {}) {
    if (!apiKey) throw new Error('apiKey is required')
    if (!baseUrl) throw new Error('baseUrl is required')
    this.apiKey = apiKey
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.timeoutMs = timeoutMs
    this.userAgent = userAgent
    this._fetch = fetchImpl ?? globalThis.fetch
    if (typeof this._fetch !== 'function') {
      throw new Error('No fetch implementation available; use Node 18+ or pass { fetch }')
    }
  }

  async _request(method, path, body, { query } = {}) {
    const url = new URL(this.baseUrl + path)
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null) url.searchParams.set(k, String(v))
      }
    }
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const res = await this._fetch(url.toString(), {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          'User-Agent': this.userAgent,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      })
      // `res.body` is a stream and can only be consumed once — read text first,
      // then attempt JSON parse, so the non-JSON fallback path doesn't error.
      const text = await res.text()
      let payload
      try {
        payload = text === '' ? {} : JSON.parse(text)
      } catch {
        payload = { raw: text }
      }
      if (!res.ok) {
        const ra = res.headers.get('retry-after')
        const retryAfter = ra != null && /^\d+$/.test(ra) ? Number(ra) : null
        throw new OTPClientError(res.status, payload, retryAfter)
      }
      return payload
    } finally {
      clearTimeout(timeout)
    }
  }

  sendOtp({
    phone,
    channel = 'push',
    language = 'en',
    referenceId,
    otpCode,
    message,
    email,
    expiresIn,
  }) {
    const body = {
      phone_number: phone,
      delivery_channel: channel,
      language,
    }
    if (referenceId !== undefined) body.reference_id = referenceId
    if (otpCode !== undefined) body.otp_code = otpCode
    if (message !== undefined) body.message = message
    if (email !== undefined) body.email = email
    if (expiresIn !== undefined) body.expires_in = expiresIn
    return this._request('POST', '/api/v1/otp/send', body)
  }

  verifyOtp({ phone, code, referenceId }) {
    const body = { phone_number: phone, otp_code: code }
    if (referenceId !== undefined) body.reference_id = referenceId
    return this._request('POST', '/api/v1/otp/verify', body)
  }

  getStatus(referenceId) {
    return this._request('GET', `/api/v1/otp/status/${encodeURIComponent(referenceId)}`)
  }

  scheduleOtp({ phone, scheduledAt, channel = 'push', language = 'en', referenceId }) {
    const body = {
      phone_number: phone,
      scheduled_at: scheduledAt,
      delivery_channel: channel,
      language,
    }
    if (referenceId !== undefined) body.reference_id = referenceId
    return this._request('POST', '/api/v1/otp/schedule', body)
  }

  cancelScheduled(entryId) {
    return this._request('DELETE', `/api/v1/otp/schedule/${entryId}`)
  }

  /**
   * List scheduled OTPs for this API key.
   * @param {{ status?: string, page?: number, pageSize?: number }} [opts]
   */
  listScheduled({ status, page = 1, pageSize = 25 } = {}) {
    return this._request('GET', '/api/v1/otp/schedule', undefined, {
      query: { status, page, page_size: pageSize },
    })
  }

  usage() {
    return this._request('GET', '/api/v1/usage')
  }

  // --- TOTP (authenticator-as-alternative-to-SMS) ---

  enrollTotp({ phone }) {
    return this._request('POST', '/api/v1/totp/enroll', { phone_number: phone })
  }

  verifyTotp({ phone, code }) {
    return this._request('POST', '/api/v1/totp/verify', { phone_number: phone, code })
  }

  totpStatus(phone) {
    return this._request('GET', `/api/v1/totp/status/${encodeURIComponent(phone)}`)
  }

  unenrollTotp(phone) {
    return this._request('DELETE', `/api/v1/totp/enrollment/${encodeURIComponent(phone)}`)
  }

  generateBackupCodes(phone) {
    return this._request('POST', '/api/v1/totp/backup-codes', { phone_number: phone })
  }

  // --- Magic links ---

  sendMagicLink({ email, redirectUrl, context, ttlSeconds }) {
    const body = { email }
    if (redirectUrl !== undefined) body.redirect_url = redirectUrl
    if (context !== undefined) body.context = context
    if (ttlSeconds !== undefined) body.ttl_seconds = ttlSeconds
    return this._request('POST', '/api/v1/magic-link/send', body)
  }

  getMagicLink(requestId) {
    return this._request('GET', `/api/v1/magic-link/${encodeURIComponent(requestId)}`)
  }

  cancelMagicLink(requestId) {
    return this._request('DELETE', `/api/v1/magic-link/${encodeURIComponent(requestId)}`)
  }

  /**
   * Poll getMagicLink until the request reaches a terminal state
   * (consumed / expired / cancelled) or the timeout elapses.
   */
  async waitForMagicLink(requestId, { timeoutMs = 900_000, pollIntervalMs = 3000 } = {}) {
    const terminal = new Set(['consumed', 'expired', 'cancelled'])
    const deadline = Date.now() + timeoutMs
    let last = await this.getMagicLink(requestId)
    while (!terminal.has(last?.result?.status)) {
      if (Date.now() >= deadline) return last
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs))
      last = await this.getMagicLink(requestId)
    }
    return last
  }

  // --- Silent / push-approval auth ---

  requestAuth({ phone, context, allowSilent = false }) {
    const body = { phone_number: phone, allow_silent: allowSilent }
    if (context !== undefined) body.context = context
    return this._request('POST', '/api/v1/auth/request', body)
  }

  getAuthRequest(requestId) {
    return this._request('GET', `/api/v1/auth/request/${encodeURIComponent(requestId)}`)
  }

  cancelAuthRequest(requestId) {
    return this._request('DELETE', `/api/v1/auth/request/${encodeURIComponent(requestId)}`)
  }

  /**
   * Poll getAuthRequest until the request reaches a terminal state
   * (approved / denied / expired / cancelled) or the timeout elapses.
   * Returns the final poll response.
   */
  async waitForAuth(requestId, { timeoutMs = 120_000, pollIntervalMs = 2000 } = {}) {
    const terminal = new Set(['approved', 'denied', 'expired', 'cancelled'])
    const deadline = Date.now() + timeoutMs
    let last = await this.getAuthRequest(requestId)
    while (!terminal.has(last?.result?.status)) {
      if (Date.now() >= deadline) return last
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs))
      last = await this.getAuthRequest(requestId)
    }
    return last
  }

  // --- WebAuthn / passkeys ---

  webauthnRegister({ subjectValue, subjectType = 'email', redirectUrl }) {
    return this._request('POST', '/api/v1/webauthn/register', {
      subject_type: subjectType,
      subject_value: subjectValue,
      redirect_url: redirectUrl,
    })
  }

  webauthnAuthenticate({ subjectValue, subjectType = 'email', redirectUrl }) {
    return this._request('POST', '/api/v1/webauthn/authenticate', {
      subject_type: subjectType,
      subject_value: subjectValue,
      redirect_url: redirectUrl,
    })
  }

  getWebauthn(requestId) {
    return this._request('GET', `/api/v1/webauthn/${encodeURIComponent(requestId)}`)
  }

  cancelWebauthn(requestId) {
    return this._request('DELETE', `/api/v1/webauthn/${encodeURIComponent(requestId)}`)
  }

  async waitForWebauthn(requestId, { timeoutMs = 300_000, pollIntervalMs = 2000 } = {}) {
    const terminal = new Set(['completed', 'failed', 'expired'])
    const deadline = Date.now() + timeoutMs
    let last = await this.getWebauthn(requestId)
    while (!terminal.has(last?.result?.status)) {
      if (Date.now() >= deadline) return last
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs))
      last = await this.getWebauthn(requestId)
    }
    return last
  }
}
