import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { StatusBadge } from '../components/TransactionList'
import { Alert, Button, Card, Spinner } from '../components/ui'
import { ApiError } from '../lib/api'
import { formatDateTime, formatMoney } from '../lib/format'
import { useReceipt } from '../lib/queries'
import { signedAmount, transactionTitle } from '../lib/transaction-display'

export function ReceiptPage() {
  const { reference = '' } = useParams()
  const navigate = useNavigate()
  const receipt = useReceipt(reference)
  const [copied, setCopied] = useState(false)
  // Set by the money forms when they navigate here after a successful payment.
  const justCompleted = (useLocation().state as { justCompleted?: boolean } | null)?.justCompleted

  if (receipt.isPending) {
    return (
      <div className="grid place-items-center py-20">
        <Spinner />
      </div>
    )
  }
  if (receipt.isError) {
    // 404 also covers "someone else's transaction": the API doesn't say which, on purpose.
    const notFound = receipt.error instanceof ApiError && (receipt.error.status === 404 || receipt.error.status === 400)
    return (
      <div className="mx-auto max-w-md space-y-4">
        <Alert>{notFound ? 'Transaction not found.' : receipt.error.message}</Alert>
        <Link to="/history" className="font-semibold text-brand-700 hover:underline">
          ← Back to history
        </Link>
      </div>
    )
  }

  const tx = receipt.data
  // The detail rows, in display order. Optional rows are only added when they apply.
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: 'Reference', value: <span className="font-mono">{tx.reference}</span> },
    { label: 'Date', value: formatDateTime(tx.createdAt) },
    { label: 'Type', value: tx.type.charAt(0) + tx.type.slice(1).toLowerCase() },
  ]
  if (tx.counterparty) {
    const { name, phone } = tx.counterparty
    rows.push({ label: tx.direction === 'DEBIT' ? 'To' : 'From', value: phone ? `${name} · ${phone}` : name })
  }
  if (tx.description) rows.push({ label: 'Description', value: tx.description })
  if (tx.balanceAfter) rows.push({ label: 'Balance after', value: formatMoney(tx.balanceAfter) })
  if (tx.relatedReference) {
    rows.push({
      label: tx.type === 'REFUND' ? 'Refund for' : 'Refunded by',
      value: (
        <Link to={`/transactions/${tx.relatedReference}`} className="font-mono text-brand-700 hover:underline">
          {tx.relatedReference}
        </Link>
      ),
    })
  }

  async function copyReference() {
    await navigator.clipboard.writeText(tx.reference)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      {justCompleted ? (
        <>
          <Alert tone="success">Done! Here's your receipt.</Alert>
          <Link to="/" className="text-sm font-semibold text-brand-700 hover:underline">
            ← Back to home
          </Link>
        </>
      ) : (
        <button onClick={() => navigate(-1)} className="text-sm font-semibold text-brand-700 hover:underline">
          ← Back
        </button>
      )}
      <Card className="text-center">
        <p className="text-sm text-slate-500">{transactionTitle(tx)}</p>
        <p
          className={`mt-1 text-4xl font-bold tabular-nums ${tx.status === 'FAILED' ? 'text-slate-400 line-through' : tx.direction === 'CREDIT' ? 'text-brand-700' : ''
            }`}
        >
          {signedAmount(tx, formatMoney(tx.amount))}
        </p>
        <div className="mt-3 flex justify-center">
          {tx.status === 'SUCCESS' ? (
            <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-100">Successful</span>
          ) : (
            <StatusBadge status={tx.status} />
          )}
        </div>

        <dl className="mt-6 divide-y divide-slate-100 text-left text-sm">
          {rows.map(({ label, value }) => (
            <div key={label} className="flex justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{label}</dt>
              <dd className="text-right font-medium break-all">{value}</dd>
            </div>
          ))}
        </dl>

        <Button variant="secondary" className="mt-6 w-full" onClick={copyReference}>
          {copied ? 'Copied ✓' : 'Copy reference'}
        </Button>
      </Card>
    </div>
  )
}