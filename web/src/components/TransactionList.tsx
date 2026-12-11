import { Link } from 'react-router'
import { formatDateTime, formatMoney } from '../lib/format'
import { signedAmount, transactionIcon, transactionTitle } from '../lib/transaction-display'
import type { Transaction } from '../lib/types'

export function StatusBadge({ status }: { status: Transaction['status'] }) {
  if (status === 'SUCCESS') return null // the normal case needs no badge
  const style = status === 'FAILED' ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-amber-50 text-amber-800 ring-amber-200'
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${style}`}>
      {status === 'FAILED' ? 'Failed' : 'Pending'}
    </span>
  )
}

export function TransactionList({ transactions }: { transactions: Transaction[] }) {
  if (transactions.length === 0) {
    return <p className="py-10 text-center text-sm text-slate-500">No transactions yet.</p>
  }
  return (
    <ul className="divide-y divide-slate-100">
      {transactions.map((tx) => {
        const failed = tx.status === 'FAILED'
        return (
          <li key={tx.reference}>
            <Link
              to={`/transactions/${tx.reference}`}
              className="-mx-3 flex items-center gap-4 rounded-lg px-3 py-3 hover:bg-slate-50"
            >
              <span
                aria-hidden
                className={`grid size-10 shrink-0 place-items-center rounded-full text-lg ${
                  tx.direction === 'CREDIT' ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {transactionIcon[tx.type]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-medium">{transactionTitle(tx)}</span>
                  <StatusBadge status={tx.status} />
                </span>
                <span className="block truncate text-sm text-slate-500">
                  {tx.description ? `${tx.description} · ` : ''}
                  {formatDateTime(tx.createdAt)}
                </span>
              </span>
              <span
                className={`shrink-0 text-right font-semibold tabular-nums ${
                  failed ? 'text-slate-400 line-through' : tx.direction === 'CREDIT' ? 'text-brand-700' : 'text-slate-900'
                }`}
              >
                {signedAmount(tx, formatMoney(tx.amount))}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
