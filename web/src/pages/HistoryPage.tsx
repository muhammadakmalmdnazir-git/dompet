import { FilterDate, FilterSelect } from '../components/filters'
import { Pagination } from '../components/Pagination'
import { TransactionList } from '../components/TransactionList'
import { Alert, Button, Card, Spinner } from '../components/ui'
import { useTransactions } from '../lib/queries'
import { typeLabels } from '../lib/transaction-display'
import type { TransactionType } from '../lib/types'
import { useUrlFilters } from '../lib/url-filters'

const PAGE_SIZE = 10
const TYPES = Object.keys(typeLabels) as TransactionType[]

export function HistoryPage() {
  // Filters live in the URL: see lib/url-filters.ts.
  const { values, page, setFilter, setPage, clear, hasFilters } = useUrlFilters(['type', 'from', 'to'])
  const type = TYPES.includes(values.type as TransactionType) ? (values.type as TransactionType) : undefined

  const history = useTransactions({
    page,
    limit: PAGE_SIZE,
    type,
    from: values.from || undefined,
    to: values.to || undefined,
  })

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Transaction history</h1>

      <Card className="grid gap-4 sm:grid-cols-4 sm:items-end">
        <FilterSelect
          label="Type"
          allLabel="All types"
          value={type ?? ''}
          onChange={(v) => setFilter('type', v)}
          options={TYPES.map((t) => ({ value: t, label: typeLabels[t] }))}
        />
        <FilterDate label="From" value={values.from} max={values.to} onChange={(v) => setFilter('from', v)} />
        <FilterDate label="To" value={values.to} min={values.from} onChange={(v) => setFilter('to', v)} />
        <Button variant="secondary" disabled={!hasFilters} onClick={clear}>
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
        {history.data && <Pagination info={history.data.pagination} onPage={setPage} noun={['transaction', 'transactions']} />}
      </Card>
    </div>
  )
}