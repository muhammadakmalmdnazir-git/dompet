import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { api } from '../lib/api'
import type { LoginResponse, User } from '../lib/types'
import { AuthContext, type AuthState } from './auth-context'
import { clearToken, getToken, setToken, subscribeToToken } from './token'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()

  // Re-render whenever the token changes — including when api() clears an expired one.
  const token = useSyncExternalStore(subscribeToToken, getToken)

  // With a token, ask the API who we are. The query re-runs when the token changes.
  const me = useQuery({
    queryKey: ['me', token],
    queryFn: () => api<{ user: User }>('/auth/me').then((r) => r.user),
    enabled: token !== null,
    retry: false,
    staleTime: 60_000,
  })

  const login = useCallback(async (email: string, password: string) => {
    const res = await api<LoginResponse>('/auth/login', { method: 'POST', body: { email, password } })
    setToken(res.accessToken)
  }, [])

  const logout = useCallback(() => {
    clearToken('logout')
    queryClient.clear() // forget every cached response that belonged to this user
  }, [queryClient])

  const { refetch } = me
  const retry = useCallback(() => void refetch(), [refetch])

  const value = useMemo<AuthState>(() => {
    let status: AuthState['status'] = 'anonymous'
    if (token && me.data) status = 'authenticated'
    else if (token && me.isPending) status = 'loading'
    // A 401 would already have removed the token (see api.ts), so an error here means
    // "couldn't reach the API" — not "logged out".
    else if (token && me.isError) status = 'unavailable'
    return { user: status === 'authenticated' ? me.data! : null, status, login, logout, retry }
  }, [token, me.isPending, me.isError, me.data, login, logout, retry])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
