import type { ReactNode } from 'react'
import { Alert, Card, Spinner } from '../../components/ui'
import { useAdminSummary } from '../../lib/admin'
import { formatMoney } from '../../lib/format'
import { typeLabels } from '../../lib/transaction-display'
import type { TransactionType } from '../../lib/types'

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
    return (
        <Card>
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{value}</p>
            {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
        </Card>
    )
}

export function AdminOverviewPage() {
    const summary = useAdminSummary()

    if (summary.isPending) {
        return (
            <div className="grid place-items-center py-16">
                <Spinner />
            </div>
        )
    }
    if (summary.isError) return <Alert>{summary.error.message}</Alert>

    const { users, balances, transactionsToday: today } = summary.data
    const volume = Object.entries(today.volumeByType) as [TransactionType, string][]

    return (
        <div className="space-y-6">
            {/* The accounting check from the tests, live: user balances + SYSTEM wallet must be 0.00. */}
            {balances.booksBalanced ? (
                <Alert tone="success">✓ Books balanced — user balances and the SYSTEM wallet add up to RM 0.00.</Alert>
            ) : (
                <Alert>✗ Books NOT balanced — investigate immediately.</Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
                <Stat label="Users" value={users.total} sub={`${users.active} active · ${users.frozen} frozen`} />
                <Stat
                    label="Money held for users"
                    value={formatMoney(balances.totalUserBalance)}
                    sub={`SYSTEM wallet: ${formatMoney(balances.systemWalletBalance)}`}
                />
                <Stat label="Transactions today" value={today.total} sub={`${today.successful} successful · ${today.date}`} />
            </div>

            <Card>
                <h2 className="font-semibold">Today's successful volume</h2>
                {volume.length === 0 ? (
                    <p className="mt-3 text-sm text-slate-500">No successful transactions yet today.</p>
                ) : (
                    <dl className="mt-3 divide-y divide-slate-100 text-sm">
                        {volume.map(([type, amount]) => (
                            <div key={type} className="flex justify-between py-2">
                                <dt className="text-slate-600">{typeLabels[type]}</dt>
                                <dd className="font-semibold tabular-nums">{formatMoney(amount)}</dd>
                            </div>
                        ))}
                    </dl>
                )}
            </Card>
        </div>
    )
}