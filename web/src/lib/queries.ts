// All server data the wallet screens use, as TanStack Query hooks.
// The query KEY is the cache address: same key = same cached data, shared by every component.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from './api'
import type { Page, Transaction, TransactionType, Wallet } from './types'

export const walletKeys = {
  wallet: ['wallet'] as const,
  // Everything starting with ['transactions'] can be refreshed at once after a top-up/transfer (step 3).
  transactions: ['transactions'] as const,
  list: (filters: TransactionFilters) => ['transactions', 'list', filters] as const,
  receipt: (reference: string) => ['transactions', 'receipt', reference] as const,
}

export function useWallet() {
  return useQuery({ queryKey: walletKeys.wallet, queryFn: () => api<Wallet>('/wallet') })
}

export interface TransactionFilters {
  page: number
  limit: number
  type?: TransactionType | undefined
  from?: string | undefined // YYYY-MM-DD
  to?: string | undefined
}

export function useTransactions(filters: TransactionFilters) {
  return useQuery({
    queryKey: walletKeys.list(filters),
    queryFn: () => {
      const params = new URLSearchParams({ page: String(filters.page), limit: String(filters.limit) })
      if (filters.type) params.set('type', filters.type)
      if (filters.from) params.set('from', filters.from)
      if (filters.to) params.set('to', filters.to)
      return api<Page<Transaction>>(`/wallet/transactions?${params}`)
    },
    // While page 2 loads, keep showing page 1 instead of flashing an empty list.
    placeholderData: keepPreviousData,
  })
}

export function useReceipt(reference: string) {
  return useQuery({
    queryKey: walletKeys.receipt(reference),
    queryFn: () => api<{ transaction: Transaction }>(`/wallet/transactions/${encodeURIComponent(reference)}`).then((r) => r.transaction),
  })
}
