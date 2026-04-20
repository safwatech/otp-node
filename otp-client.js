// Thin Node.js client for the OTP Service HTTP API.
//
// Requires: Node 18+ (uses global fetch).
//
// Usage:
//   import { OTPClient } from './otp-client.js'
//   const client = new OTPClient({ apiKey: 'YOUR_API_KEY', baseUrl: 'https://otp.example.com' })
//   const resp = await client.sendOtp({ phone: '+218911234567', channel: 'sms' })
//   await client.verifyOtp({ phone: '+218911234567', code: '123456' })

export class OTPClientError extends Error {
  constructor(status, payload) {
    super(`OTP API error ${status}: ${JSON.stringify(payload)}`)
    this.status = status
    this.payload = payload
  }
}

export class OTPClient {
  constructor({ apiKey, baseUrl, timeoutMs = 15000 }) {
    if (!apiKey) throw new Error('apiKey is required')
    if (!baseUrl) throw new Error('baseUrl is required')
    this.apiKey = apiKey
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.timeoutMs = timeoutMs
  }

  async _request(method, path, body) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      })
      let payload
      try {
        payload = await res.json()
      } catch {
        payload = { raw: await res.text() }
      }
      if (!res.ok) throw new OTPClientError(res.status, payload)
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
