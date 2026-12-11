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

export type TransactionType = 'TOPUP' | 'TRANSFER' | 'WITHDRAW' | 'REFUND'
export type TransactionStatus = 'PENDING' | 'SUCCESS' | 'FAILED'

// One transaction, as seen by the logged-in user (direction and balanceAfter are from THEIR side).
export interface Transaction {
  reference: string
  type: TransactionType
  status: TransactionStatus
  direction: 'CREDIT' | 'DEBIT'
  amount: string
  currency: string
  description: string | null
  balanceAfter: string | null // null when no money moved (FAILED)
  counterparty: { name: string; phone: string | null } | null // the other person (transfers only)
  relatedReference: string | null // refund <-> failed withdrawal
  createdAt: string
}

export interface Page<T> {
  data: T[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}
