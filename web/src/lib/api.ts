import { clearToken, getToken } from '../auth/token'
import type { ApiErrorBody } from './types'

// An error from the API, with everything the UI might need to show it well.
export class ApiError extends Error {
  readonly status: number
  readonly code: string | undefined
  readonly details: ApiErrorBody['details']
  readonly body: unknown

  constructor(status: number, body: ApiErrorBody | null) {
    super(body?.error ?? `Request failed (${status})`)
    this.name = 'ApiError'
    this.status = status
    this.code = body?.code
    this.details = body?.details
    this.body = body
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST'
  body?: unknown
  idempotencyKey?: string
}

// The ONE place the app talks to the backend.
//   api<Wallet>('/wallet')
//   api<LoginResponse>('/auth/login', { method: 'POST', body: { email, password } })
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey

  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, { error: 'Cannot reach the server. Is the API running?' })
  }

  // 502/503/504 come from the Vite proxy (or a real gateway) when the API itself is down.
  if (res.status === 502 || res.status === 503 || res.status === 504) {
    throw new ApiError(res.status, { error: 'Cannot reach the server. Is the API running?' })
  }

  // 204 No Content (e.g. setting a PIN) has no body to parse.
  const data: unknown = res.status === 204 ? null : await res.json().catch(() => null)

  if (!res.ok) {
    // Our token was rejected (expired after 1 hour, or invalid): forget it so the app
    // sends the user back to the login page. Not for /auth/login itself: there a 401
    // just means "wrong email or password".
    if (res.status === 401 && token && !path.startsWith('/auth/login')) clearToken('expired')
    throw new ApiError(res.status, data as ApiErrorBody | null)
  }
  return data as T
}
