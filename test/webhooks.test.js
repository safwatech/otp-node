import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'

import { verifyWebhook } from '../index.js'

const SECRET = 'topsecret'

const sign = (ts, body) =>
  createHmac('sha256', SECRET).update(Buffer.concat([Buffer.from(`${ts}.`), Buffer.from(body)])).digest('hex')


test('valid signature passes', () => {
  const body = '{"event":"otp.sent"}'
  const ts = Math.floor(Date.now() / 1000)
  assert.equal(
    verifyWebhook({
      rawBody: body,
      secret: SECRET,
      signatureHeader: `v1=${sign(ts, body)}`,
      timestampHeader: String(ts),
    }),
    true,
  )
})


test('buffer body accepted', () => {
  const body = Buffer.from('{"event":"otp.sent"}')
  const ts = Math.floor(Date.now() / 1000)
  assert.equal(
    verifyWebhook({
      rawBody: body,
      secret: SECRET,
      signatureHeader: `v1=${sign(ts, body)}`,
      timestampHeader: String(ts),
    }),
    true,
  )
})


test('stale timestamp rejected', () => {
  const body = '{}'
  const ts = Math.floor(Date.now() / 1000) - 10_000
  assert.equal(
    verifyWebhook({
      rawBody: body,
      secret: SECRET,
      signatureHeader: `v1=${sign(ts, body)}`,
      timestampHeader: String(ts),
    }),
    false,
  )
})


test('tampered body rejected', () => {
  const body = '{"event":"otp.sent"}'
  const ts = Math.floor(Date.now() / 1000)
  assert.equal(
    verifyWebhook({
      rawBody: '{"event":"otp.failed"}',
      secret: SECRET,
      signatureHeader: `v1=${sign(ts, body)}`,
      timestampHeader: String(ts),
    }),
    false,
  )
})


test('missing v1 segment rejected', () => {
  const body = '{}'
  const ts = Math.floor(Date.now() / 1000)
  assert.equal(
    verifyWebhook({
      rawBody: body,
      secret: SECRET,
      signatureHeader: sign(ts, body), // no v1= prefix
      timestampHeader: String(ts),
    }),
    false,
  )
})


test('bad timestamp header rejected', () => {
  assert.equal(
    verifyWebhook({ rawBody: '{}', secret: SECRET, signatureHeader: 'v1=deadbeef', timestampHeader: 'not-a-number' }),
    false,
  )
  assert.equal(
    verifyWebhook({ rawBody: '{}', secret: SECRET, signatureHeader: 'v1=deadbeef', timestampHeader: '' }),
    false,
  )
})


test('extra signature parts tolerated', () => {
  const body = '{}'
  const ts = Math.floor(Date.now() / 1000)
  assert.equal(
    verifyWebhook({
      rawBody: body,
      secret: SECRET,
      signatureHeader: `v0=legacy, v1=${sign(ts, body)}`,
      timestampHeader: String(ts),
    }),
    true,
  )
})
