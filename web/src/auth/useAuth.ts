import { useContext } from 'react'
import { AuthContext, type AuthState } from './auth-context'

// Any component can call useAuth() to get the user, the status, login() and logout().
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
