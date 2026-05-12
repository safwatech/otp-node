/**
 * Type declarations for `@safwatech/otp`.
 *
 * The SDK is JavaScript; types are hand-written to mirror the runtime shape.
 * Endpoint responses are typed loosely (`ApiEnvelope<unknown>`) because the
 * platform's `result` payloads are documented per-endpoint at /docs.
 */

export interface ApiEnvelope<T = unknown> {
  status: 'success' | 'error'
  result: T
}

export interface PaginatedResult<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export class OTPClientError extends Error {
  readonly name: 'OTPClientError'
  readonly status: number
  readonly payload: unknown
  /** `Retry-After` header value on 429s, in seconds. */
  readonly retryAfter: number | null
  constructor(status: number, payload: unknown, retryAfter?: number | null)
}

export interface OTPClientOptions {
  apiKey: string
  baseUrl: string
  /** Per-request abort timeout. Default: 15000. */
  timeoutMs?: number
  /** Override the `User-Agent` header. */
  userAgent?: string
  /** Inject a custom `fetch` (e.g. for testing). Defaults to global fetch. */
  fetch?: typeof globalThis.fetch
}

export type DeliveryChannel = 'push' | 'sms' | 'email' | 'whatsapp'

export interface SendOtpArgs {
  phone: string
  channel?: DeliveryChannel
  language?: string
  referenceId?: string
  /** Override the platform-generated code. */
  otpCode?: string
  /** Custom message body (must contain `$otp_code`). */
  message?: string
  email?: string
  expiresIn?: number
}

export interface VerifyOtpArgs {
  phone: string
  code: string
  referenceId?: string
}

export interface ScheduleOtpArgs {
  phone: string
  scheduledAt: string
  channel?: DeliveryChannel
  language?: string
  referenceId?: string
}

export interface ListScheduledArgs {
  status?: string
  page?: number
  pageSize?: number
}

export interface SendMagicLinkArgs {
  email: string
  redirectUrl?: string
  context?: Record<string, unknown>
  ttlSeconds?: number
}

export interface RequestAuthArgs {
  phone: string
  context?: Record<string, unknown>
  allowSilent?: boolean
}

export interface WebauthnCeremonyArgs {
  subjectValue: string
  subjectType?: 'email' | 'phone' | 'username'
  redirectUrl?: string
}

export interface WaitOptions {
  timeoutMs?: number
  pollIntervalMs?: number
}

export class OTPClient {
  readonly apiKey: string
  readonly baseUrl: string
  readonly timeoutMs: number
  constructor(opts: OTPClientOptions)

  // --- OTP ---
  sendOtp(args: SendOtpArgs): Promise<ApiEnvelope>
  verifyOtp(args: VerifyOtpArgs): Promise<ApiEnvelope>
  getStatus(referenceId: string): Promise<ApiEnvelope>
  usage(): Promise<ApiEnvelope>

  // --- Scheduled ---
  scheduleOtp(args: ScheduleOtpArgs): Promise<ApiEnvelope>
  cancelScheduled(entryId: number | string): Promise<ApiEnvelope>
  listScheduled(args?: ListScheduledArgs): Promise<ApiEnvelope<PaginatedResult<unknown>>>

  // --- TOTP ---
  enrollTotp(args: { phone: string }): Promise<ApiEnvelope>
  verifyTotp(args: { phone: string; code: string }): Promise<ApiEnvelope>
  totpStatus(phone: string): Promise<ApiEnvelope>
  unenrollTotp(phone: string): Promise<ApiEnvelope>
  generateBackupCodes(phone: string): Promise<ApiEnvelope>

  // --- Magic links ---
  sendMagicLink(args: SendMagicLinkArgs): Promise<ApiEnvelope>
  getMagicLink(requestId: string): Promise<ApiEnvelope>
  cancelMagicLink(requestId: string): Promise<ApiEnvelope>
  waitForMagicLink(requestId: string, opts?: WaitOptions): Promise<ApiEnvelope>

  // --- Silent push auth ---
  requestAuth(args: RequestAuthArgs): Promise<ApiEnvelope>
  getAuthRequest(requestId: string): Promise<ApiEnvelope>
  cancelAuthRequest(requestId: string): Promise<ApiEnvelope>
  waitForAuth(requestId: string, opts?: WaitOptions): Promise<ApiEnvelope>

  // --- WebAuthn ---
  webauthnRegister(args: WebauthnCeremonyArgs): Promise<ApiEnvelope>
  webauthnAuthenticate(args: WebauthnCeremonyArgs): Promise<ApiEnvelope>
  getWebauthn(requestId: string): Promise<ApiEnvelope>
  cancelWebauthn(requestId: string): Promise<ApiEnvelope>
  waitForWebauthn(requestId: string, opts?: WaitOptions): Promise<ApiEnvelope>
}

export interface VerifyWebhookArgs {
  rawBody: Buffer | string
  secret: string
  signatureHeader: string
  timestampHeader: string
  /** Maximum allowed clock skew, in seconds. Default: 300. */
  toleranceSeconds?: number
}

export function verifyWebhook(args: VerifyWebhookArgs): boolean
