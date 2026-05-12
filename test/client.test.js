import test from 'node:test'
import assert from 'node:assert/strict'

import { OTPClient, OTPClientError } from '../index.js'
import { startMockServer, ok } from './helpers.js'


test('constructor rejects missing credentials', () => {
  assert.throws(() => new OTPClient({ apiKey: '', baseUrl: 'http://x' }), /apiKey is required/)
  assert.throws(() => new OTPClient({ apiKey: 'k', baseUrl: '' }), /baseUrl is required/)
})

test('trailing slash in base url is stripped', () => {
  const c = new OTPClient({ apiKey: 'k', baseUrl: 'http://x/' })
  assert.equal(c.baseUrl, 'http://x')
})


test('sendOtp body and auth headers', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('POST', '/api/v1/otp/send', [ok({ reference_id: 'r' })])
    const c = new OTPClient({ apiKey: 'sk_test_x', baseUrl: srv.baseUrl })
    await c.sendOtp({
      phone: '+218911234567',
      channel: 'sms',
      language: 'ar',
      referenceId: 'r',
      otpCode: '123456',
      message: 'hi $otp_code',
      email: 'x@y.z',
      expiresIn: 300,
    })
    const call = srv.calls[0]
    assert.equal(call.headers['authorization'], 'Bearer sk_test_x')
    assert.match(call.headers['user-agent'], /safwatech-otp-node/)
    assert.deepEqual(JSON.parse(call.body), {
      phone_number: '+218911234567',
      delivery_channel: 'sms',
      language: 'ar',
      reference_id: 'r',
      otp_code: '123456',
      message: 'hi $otp_code',
      email: 'x@y.z',
      expires_in: 300,
    })
  } finally {
    await srv.close()
  }
})

test('sendOtp omits unset optionals', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('POST', '/api/v1/otp/send', [ok({})])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    await c.sendOtp({ phone: '+218911234567' })
    assert.deepEqual(Object.keys(JSON.parse(srv.calls[0].body)).sort(), [
      'delivery_channel',
      'language',
      'phone_number',
    ])
  } finally {
    await srv.close()
  }
})


test('verifyOtp & getStatus & usage', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('POST', '/api/v1/otp/verify', [ok({ verified: true })])
    srv.expect('GET', '/api/v1/otp/status/abc', [ok({ status: 'verified' })])
    srv.expect('GET', '/api/v1/usage', [ok({ month: '2026-05', sent: 12 })])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    assert.equal((await c.verifyOtp({ phone: '+218911234567', code: '123456' })).result.verified, true)
    assert.equal((await c.getStatus('abc')).result.status, 'verified')
    assert.equal((await c.usage()).result.sent, 12)
  } finally {
    await srv.close()
  }
})


test('schedule + listScheduled query string', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('POST', '/api/v1/otp/schedule', [ok({ id: 7 })])
    srv.expect('DELETE', '/api/v1/otp/schedule/7', [ok({ cancelled: true })])
    srv.expect('GET', '/api/v1/otp/schedule', [
      ok({ items: [{ id: 1 }], total: 1, page: 2, page_size: 10 }),
    ])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    assert.equal((await c.scheduleOtp({ phone: '+218911234567', scheduledAt: '2026-06-01T12:00:00Z' })).result.id, 7)
    assert.equal((await c.cancelScheduled(7)).result.cancelled, true)
    const list = await c.listScheduled({ status: 'pending', page: 2, pageSize: 10 })
    assert.equal(list.result.total, 1)
    assert.deepEqual(srv.calls[2].query, { status: 'pending', page: '2', page_size: '10' })
  } finally {
    await srv.close()
  }
})


test('TOTP full surface', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('POST', '/api/v1/totp/enroll', [ok({ secret: 'S' })])
    srv.expect('POST', '/api/v1/totp/verify', [ok({ valid: true })])
    srv.expect('GET', '/api/v1/totp/status/%2B218911234567', [ok({ enrolled: true })])
    srv.expect('DELETE', '/api/v1/totp/enrollment/%2B218911234567', [ok({ removed: true })])
    srv.expect('POST', '/api/v1/totp/backup-codes', [ok({ codes: Array(10).fill('a'), count: 10 })])

    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    assert.equal((await c.enrollTotp({ phone: '+218911234567' })).result.secret, 'S')
    assert.equal((await c.verifyTotp({ phone: '+218911234567', code: '123456' })).result.valid, true)
    assert.equal((await c.totpStatus('+218911234567')).result.enrolled, true)
    assert.equal((await c.unenrollTotp('+218911234567')).result.removed, true)
    assert.equal((await c.generateBackupCodes('+218911234567')).result.count, 10)
  } finally {
    await srv.close()
  }
})


test('waitForMagicLink polls until terminal', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('GET', '/api/v1/magic-link/m1', [
      ok({ status: 'pending' }),
      ok({ status: 'pending' }),
      ok({ status: 'consumed' }),
    ])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    const out = await c.waitForMagicLink('m1', { timeoutMs: 5_000, pollIntervalMs: 10 })
    assert.equal(out.result.status, 'consumed')
    assert.equal(srv.calls.length, 3)
  } finally {
    await srv.close()
  }
})

test('waitForMagicLink times out and returns last response', async () => {
  const srv = await startMockServer()
  try {
    // Always pending
    srv.expect('GET', '/api/v1/magic-link/m1', [
      ok({ status: 'pending' }),
      ok({ status: 'pending' }),
      ok({ status: 'pending' }),
      ok({ status: 'pending' }),
      ok({ status: 'pending' }),
    ])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    const out = await c.waitForMagicLink('m1', { timeoutMs: 30, pollIntervalMs: 20 })
    assert.equal(out.result.status, 'pending')
  } finally {
    await srv.close()
  }
})


test('waitForAuth polls until terminal', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('GET', '/api/v1/auth/request/a1', [
      ok({ status: 'pending' }),
      ok({ status: 'approved' }),
    ])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    const out = await c.waitForAuth('a1', { timeoutMs: 5_000, pollIntervalMs: 10 })
    assert.equal(out.result.status, 'approved')
  } finally {
    await srv.close()
  }
})


test('waitForWebauthn polls until terminal', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('GET', '/api/v1/webauthn/w1', [
      ok({ status: 'pending' }),
      ok({ status: 'completed' }),
    ])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    const out = await c.waitForWebauthn('w1', { timeoutMs: 5_000, pollIntervalMs: 10 })
    assert.equal(out.result.status, 'completed')
  } finally {
    await srv.close()
  }
})


test('webauthn register/authenticate/get/cancel', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('POST', '/api/v1/webauthn/register', [ok({ request_id: 'w1' })])
    srv.expect('POST', '/api/v1/webauthn/authenticate', [ok({ request_id: 'w2' })])
    srv.expect('GET', '/api/v1/webauthn/w1', [ok({ status: 'completed' })])
    srv.expect('DELETE', '/api/v1/webauthn/w1', [ok({ cancelled: true })])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    assert.equal((await c.webauthnRegister({ subjectValue: 'x@y.z' })).result.request_id, 'w1')
    assert.equal((await c.webauthnAuthenticate({ subjectValue: 'x@y.z' })).result.request_id, 'w2')
    assert.equal((await c.getWebauthn('w1')).result.status, 'completed')
    assert.equal((await c.cancelWebauthn('w1')).result.cancelled, true)
  } finally {
    await srv.close()
  }
})


test('error envelope throws OTPClientError', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('POST', '/api/v1/otp/send', [
      { status: 422, body: { detail: 'invalid_phone_number' } },
    ])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    await assert.rejects(
      () => c.sendOtp({ phone: 'bad' }),
      (e) => {
        assert.ok(e instanceof OTPClientError)
        assert.equal(e.status, 422)
        assert.deepEqual(e.payload, { detail: 'invalid_phone_number' })
        assert.equal(e.retryAfter, null)
        return true
      },
    )
  } finally {
    await srv.close()
  }
})


test('429 sets retryAfter from header', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('POST', '/api/v1/otp/send', [
      { status: 429, body: { detail: 'rate_limit_exceeded' }, headers: { 'Retry-After': '42' } },
    ])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    await assert.rejects(
      () => c.sendOtp({ phone: '+218911234567' }),
      (e) => e instanceof OTPClientError && e.status === 429 && e.retryAfter === 42,
    )
  } finally {
    await srv.close()
  }
})


test('non-JSON body falls back to { raw }', async () => {
  const srv = await startMockServer()
  try {
    srv.expect('POST', '/api/v1/otp/send', [
      { status: 500, body: '<html>oops</html>', headers: { 'Content-Type': 'text/html' } },
    ])
    const c = new OTPClient({ apiKey: 'k', baseUrl: srv.baseUrl })
    await assert.rejects(
      () => c.sendOtp({ phone: '+218911234567' }),
      (e) => {
        assert.equal(e.status, 500)
        assert.deepEqual(e.payload, { raw: '<html>oops</html>' })
        return true
      },
    )
  } finally {
    await srv.close()
  }
})
