import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { ApiError } from './api'
import { walletKeys } from './queries'
import type { Transaction } from './types'

// After money moves, everything showing a balance or a list must reload.
// invalidateQueries marks the data as stale. By default it only refetches what's ON SCREEN —
// so going back to Home would briefly flash the OLD balance. For the balance we refetch even
// when it's off screen (refetchType: 'all'); lists can refresh when they're next shown.
export function useRefreshWallet() {
    const queryClient = useQueryClient()
    return useCallback(async () => {
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: walletKeys.wallet, refetchType: 'all' }),
            queryClient.invalidateQueries({ queryKey: walletKeys.transactions }),
        ])
    }, [queryClient])
}

// Some failures still created a transaction (declined top-up, insufficient funds, bank rejection).
// The API sends it in the error body, so we can link to its receipt.
export function failedTransaction(err: unknown): Transaction | null {
    if (!(err instanceof ApiError)) return null
    const body = err.body as { transaction?: Transaction } | null
    return body?.transaction ?? null
}

// A failure where we DON'T know if the server got the request: retrying with the same key is safe.
export function isUncertain(err: unknown): boolean {
    return err instanceof ApiError && (err.status === 0 || err.status >= 500 || err.status === 409)
}