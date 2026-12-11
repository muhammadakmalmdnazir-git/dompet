import { createContext } from 'react'
import type { User } from '../lib/types'

export interface AuthState {
  user: User | null
  // "loading" = we have a token and are asking the API who it belongs to.
  status: 'loading' | 'authenticated' | 'anonymous'
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

export const AuthContext = createContext<AuthState | null>(null)
