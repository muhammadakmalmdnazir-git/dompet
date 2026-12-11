import { createContext } from 'react'
import type { User } from '../lib/types'

export interface AuthState {
  user: User | null
  // "loading"     = we have a token and are asking the API who it belongs to.
  // "unavailable" = we have a token but couldn't reach the API (down / no network).
  //                 That is NOT the same as being logged out, so we keep the token.
  status: 'loading' | 'authenticated' | 'anonymous' | 'unavailable'
  retry: () => void // ask the API again (used by the "Try again" button)
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

export const AuthContext = createContext<AuthState | null>(null)
