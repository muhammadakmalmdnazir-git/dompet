import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../auth/useAuth'
import { Alert, Card, Spinner } from '../components/ui'
import { api } from '../lib/api'
import { formatDateTime, formatMoney } from '../lib/format'
import type { Wallet } from '../lib/types'

// Step 1: just the balance. Recent transactions and actions come in step 2.
export function HomePage() {
  const { user } = useAuth()
  // TanStack Query: fetch once, cache under the key ['wallet'], refetch when the window regains focus.
  const wallet = useQuery({ queryKey: ['wallet'], queryFn: () => api<Wallet>('/wallet') })

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Hi, {user?.name.split(' ')[0]} 👋</h1>

      <Card className="bg-gradient-to-br from-brand-600 to-brand-700 text-white ring-0">
        <p className="text-sm text-white/80">Wallet balance</p>
        {wallet.isPending ? (
          <div className="py-3 text-white">
            <Spinner small />
          </div>
        ) : wallet.isError ? (
          <p className="py-2 text-white">Couldn't load your balance.</p>
        ) : (
          <>
            <p className="mt-1 text-4xl font-bold tracking-tight">{formatMoney(wallet.data.balance)}</p>
            <p className="mt-2 text-xs text-white/70">Updated {formatDateTime(wallet.data.updatedAt)}</p>
          </>
        )}
      </Card>

      {user && !user.hasPin && (
        <Alert tone="info">You haven't set a transaction PIN yet. You'll need one to send or withdraw money.</Alert>
      )}
    </div>
  )
}
