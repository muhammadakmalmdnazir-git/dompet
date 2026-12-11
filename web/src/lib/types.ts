// The shapes the API sends back. Money is always a string like "1234.50" — never a number.

export type Role = 'USER' | 'ADMIN'
export type UserStatus = 'ACTIVE' | 'FROZEN'

export interface User {
  id: string
  name: string
  email: string
  phone: string | null
  role: Role
  status: UserStatus
  createdAt: string
  hasPin: boolean
}

export interface Wallet {
  id: string
  balance: string
  currency: string
  updatedAt: string
}

export interface LoginResponse {
  accessToken: string
  tokenType: 'Bearer'
  expiresIn: number
}

export interface ApiErrorBody {
  error: string
  code?: string
  details?: { field: string; message: string }[]
}
