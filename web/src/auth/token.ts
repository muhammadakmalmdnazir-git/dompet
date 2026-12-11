// Where the login token lives: sessionStorage (option A).
// - Survives a page refresh, but is gone when the tab is closed.
// - Readable by JavaScript, so we never render untrusted HTML (React escapes text by default).

const KEY = 'dompet.accessToken'
const listeners = new Set<() => void>()

// WHY the token was last removed. The login flow behaves differently:
//  - "logout":  the user chose to leave -> next login starts on Home
//  - "expired": the API rejected the token -> come back to the same page, with a message
export type SignOutReason = 'logout' | 'expired'
let lastSignOutReason: SignOutReason | null = null

export function getToken(): string | null {
  return sessionStorage.getItem(KEY)
}

export function setToken(token: string): void {
  sessionStorage.setItem(KEY, token)
  lastSignOutReason = null
  listeners.forEach((notify) => notify())
}

export function clearToken(reason: SignOutReason): void {
  sessionStorage.removeItem(KEY)
  lastSignOutReason = reason
  listeners.forEach((notify) => notify())
}

export function getSignOutReason(): SignOutReason | null {
  return lastSignOutReason
}

// Lets React re-render when the token changes (login, logout, or an expired token).
export function subscribeToToken(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
