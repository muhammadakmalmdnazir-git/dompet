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
    clearToken()
    queryClient.clear() // forget every cached response that belonged to this user
  }, [queryClient])

  const value = useMemo<AuthState>(() => {
    let status: AuthState['status'] = 'anonymous'
    if (token && me.isPending) status = 'loading'
    else if (token && me.data) status = 'authenticated'
    return { user: status === 'authenticated' ? me.data! : null, status, login, logout }
  }, [token, me.isPending, me.data, login, logout])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
