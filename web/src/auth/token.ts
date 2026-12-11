// Where the login token lives: sessionStorage (option A).
// - Survives a page refresh, but is gone when the tab is closed.
// - Readable by JavaScript, so we never render untrusted HTML (React escapes text by default).

const KEY = 'dompet.accessToken'
const listeners = new Set<() => void>()

export function getToken(): string | null {
  return sessionStorage.getItem(KEY)
}

export function setToken(token: string): void {
  sessionStorage.setItem(KEY, token)
  listeners.forEach((notify) => notify())
}

export function clearToken(): void {
  sessionStorage.removeItem(KEY)
  listeners.forEach((notify) => notify())
}

// Lets React re-render when the token changes (login, logout, or an expired token).
export function subscribeToToken(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
