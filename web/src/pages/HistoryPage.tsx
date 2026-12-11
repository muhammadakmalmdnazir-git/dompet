import { useEffect, useId, useRef } from 'react'
import { useSearchParams } from 'react-router'
import { TransactionList } from '../components/TransactionList'
import { Alert, Button, Card, Spinner } from '../components/ui'
import { useTransactions } from '../lib/queries'
import { typeLabels } from '../lib/transaction-display'
import type { TransactionType } from '../lib/types'

const PAGE_SIZE = 10
const TYPES = Object.keys(typeLabels) as TransactionType[]

// The filters live in the URL (?type=TRANSFER&from=2026-12-01&page=2), not in useState:
//  - the Back button returns to the previous filter/page,
//  - a refresh keeps them,
//  - you can bookmark or share a filtered view.
export function HistoryPage() {
  const [params, setParams] = useSearchParams()
  const id = useId() // unique ids to link each <label> to its input (htmlFor -> id)

  const page = Math.max(1, Number(params.get('page')) || 1)
  const typeParam = params.get('type')
  const type = TYPES.includes(typeParam as TransactionType) ? (typeParam as TransactionType) : undefined
  const from = params.get('from') || undefined
  const to = params.get('to') || undefined

  const history = useTransactions({ page, limit: PAGE_SIZE, type, from, to })

  // Quick changes (pick "From", then "To") can happen before the router has finished updating
  // the URL. If each change started from `params`, the second would start from the OLD URL and
  // wipe out the first ("stale closure"). So we keep the latest URL we asked for in a ref, and
  // build every change on top of it.
  const latest = useRef(params)
  const pending = useRef<string | null>(null) // the URL we asked for and the router hasn't reached yet

  useEffect(() => {
    // Take the router's URL once it has caught up with our last request (or when it changed
    // for another reason, e.g. the Back button) — but never an in-between URL.
    if (pending.current === null || pending.current === params.toString()) {
      pending.current = null
      latest.current = params
    }
  }, [params])

  function updateParams(change: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(latest.current)
    change(next)
    latest.current = next
    pending.current = next.toString()
    setParams(next)
  }

  // Change one filter. Any filter change goes back to page 1 (page 3 of the old results may not exist).
  function setFilter(key: 'type' | 'from' | 'to', value: string) {
    updateParams((next) => {
      if (value) next.set(key, value)
      else next.delete(key)
      next.delete('page')
    })
  }

  function goToPage(n: number) {
    updateParams((next) => {
      if (n === 1) next.delete('page')
      else next.set('page', String(n))
    })
  }

  function clearFilters() {
    updateParams((next) => ['type', 'from', 'to', 'page'].forEach((k) => next.delete(k)))
  }

  const pagination = history.data?.pagination
  const hasFilters = Boolean(type || from || to)
  const selectClass =
    'block h-10 w-full rounded-lg border-0 px-3 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-brand-600 focus:outline-none'

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Transaction history</h1>

      <Card className="grid gap-4 sm:grid-cols-4 sm:items-end">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-type`} className="block text-sm font-medium text-slate-700">
            Type
          </label>
          <select id={`${id}-type`} className={selectClass} value={type ?? ''} onChange={(e) => setFilter('type', e.target.value)}>
            <option value="">All types</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {typeLabels[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${id}-from`} className="block text-sm font-medium text-slate-700">
            From
          </label>
          <input id={`${id}-from`} type="date" className={selectClass} value={from ?? ''} max={to} onChange={(e) => setFilter('from', e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${id}-to`} className="block text-sm font-medium text-slate-700">
            To
          </label>
          <input id={`${id}-to`} type="date" className={selectClass} value={to ?? ''} min={from} onChange={(e) => setFilter('to', e.target.value)} />
        </div>
        <Button variant="secondary" disabled={!hasFilters} onClick={clearFilters}>
          Clear filters
        </Button>
      </Card>

      <Card>
        {history.isPending ? (
          <div className="grid place-items-center py-10">
            <Spinner />
          </div>
        ) : history.isError ? (
          <Alert>{history.error.message}</Alert>
        ) : (
          // Slightly faded while the next page loads (the previous page stays visible meanwhile).
          <div className={history.isPlaceholderData ? 'opacity-60' : ''}>
            <TransactionList transactions={history.data.data} />
          </div>
        )}

        {pagination && pagination.total > 0 && (
          <nav aria-label="Pagination" className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
            <p className="text-sm text-slate-600">
              Page {pagination.page} of {pagination.totalPages} · {pagination.total} transactions
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page <= 1} onClick={() => goToPage(page - 1)}>
                Previous
              </Button>
              <Button variant="secondary" disabled={page >= pagination.totalPages} onClick={() => goToPage(page + 1)}>
                Next
              </Button>
            </div>
          </nav>
        )}
      </Card>
    </div>
  )
}
