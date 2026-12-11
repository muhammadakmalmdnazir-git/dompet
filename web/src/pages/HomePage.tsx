import { Link, useLocation } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { TransactionList } from '../components/TransactionList'
import { Alert, Card, Spinner } from '../components/ui'
import { formatDateTime, formatMoney } from '../lib/format'
import { useTransactions, useWallet } from '../lib/queries'

export function HomePage() {
  const { user } = useAuth()
  const wallet = useWallet()
  const recent = useTransactions({ page: 1, limit: 5 })
  const pinSaved = (useLocation().state as { pinSaved?: boolean } | null)?.pinSaved

  const actions = [
    { to: '/topup', label: 'Top up', icon: '+' },
    { to: '/send', label: 'Send', icon: '⇄' },
    { to: '/withdraw', label: 'Withdraw', icon: '↗' },
  ]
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
          <p className="py-2 text-white">{wallet.error.message}</p>
        ) : (
          <>
            <p className="mt-1 text-4xl font-bold tracking-tight">{formatMoney(wallet.data.balance)}</p>
            <p className="mt-2 text-xs text-white/70">Updated {formatDateTime(wallet.data.updatedAt)}</p>
          </>
        )}
        <div className="mt-6 grid grid-cols-3 gap-3">
          {actions.map((a) => (
            <Link
              key={a.to}
              to={a.to}
              className="flex flex-col items-center gap-1 rounded-xl bg-white/15 py-3 text-sm font-semibold hover:bg-white/25"
            >
              <span aria-hidden className="text-lg">
                {a.icon}
              </span>
              {a.label}
            </Link>
          ))}
        </div>
      </Card>

      {pinSaved && <Alert tone="success">Your PIN has been saved.</Alert>}

      {user && !user.hasPin && (
        <Alert tone="info">
          You haven't set a transaction PIN yet. You'll need one to send or withdraw money.{' '}
          <Link to="/pin" className="font-semibold underline">
            Set your PIN
          </Link>
        </Alert>
      )}

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Recent activity</h2>
          <Link to="/history" className="text-sm font-semibold text-brand-700 hover:underline">
            View all
          </Link>
        </div>
        {recent.isPending ? (
          <div className="grid place-items-center py-10">
            <Spinner />
          </div>
        ) : recent.isError ? (
          <Alert>{recent.error.message}</Alert>
        ) : (
          <TransactionList transactions={recent.data.data} />
        )}
      </Card>
    </div>
  )
}
