import { Badge } from '../../components/Badge'
import { FilterDate, FilterSelect, SearchInput } from '../../components/filters'
import { Pagination } from '../../components/Pagination'
import { Alert, Button, Card, Spinner } from '../../components/ui'
import { useAdminTransactions } from '../../lib/admin'
import { formatDateTime, formatMoney } from '../../lib/format'
import { typeLabels } from '../../lib/transaction-display'
import type { TransactionType } from '../../lib/types'
import { useUrlFilters } from '../../lib/url-filters'

// Singular names for the table ("Top-ups" in the filter, "Top-up" on a row).
const TYPE_NAME: Record<TransactionType, string> = {
    TOPUP: 'Top-up',
    TRANSFER: 'Transfer',
    WITHDRAW: 'Withdrawal',
    REFUND: 'Refund',
}

export function AdminTransactionsPage() {
    const { values, page, setFilter, setPage, clear, hasFilters } = useUrlFilters(['search', 'type', 'status', 'from', 'to'])
    const txs = useAdminTransactions({ ...values, page, limit: 20 })

    return (
        <div className="space-y-6">
            <Card className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6 lg:items-end">
                <SearchInput label="Search" placeholder="Reference or email" value={values.search} onChange={(v) => setFilter('search', v)} />
                <FilterSelect
                    label="Type"
                    allLabel="All types"
                    value={values.type}
                    onChange={(v) => setFilter('type', v)}
                    options={Object.entries(typeLabels).map(([value, label]) => ({ value, label }))}
                />
                <FilterSelect
                    label="Status"
                    allLabel="Any status"
                    value={values.status}
                    onChange={(v) => setFilter('status', v)}
                    options={[
                        { value: 'SUCCESS', label: 'Successful' },
                        { value: 'FAILED', label: 'Failed' },
                        { value: 'PENDING', label: 'Pending' },
                    ]}
                />
                <FilterDate label="From" value={values.from} max={values.to} onChange={(v) => setFilter('from', v)} />
                <FilterDate label="To" value={values.to} min={values.from} onChange={(v) => setFilter('to', v)} />
                <Button variant="secondary" disabled={!hasFilters} onClick={clear}>
                    Clear filters
                </Button>
            </Card>

            <Card className="overflow-x-auto">
                {txs.isPending ? (
                    <div className="grid place-items-center py-10">
                        <Spinner />
                    </div>
                ) : txs.isError ? (
                    <Alert>{txs.error.message}</Alert>
                ) : txs.data.data.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">No transactions match these filters.</p>
                ) : (
                    <table className={`w-full text-left text-sm ${txs.isPlaceholderData ? 'opacity-60' : ''}`}>
                        <thead className="text-xs text-slate-500 uppercase">
                            <tr>
                                <th className="py-2 pr-4 font-medium">Date</th>
                                <th className="py-2 pr-4 font-medium">Reference</th>
                                <th className="py-2 pr-4 font-medium">Type</th>
                                <th className="py-2 pr-4 font-medium">From → To</th>
                                <th className="py-2 pr-4 text-right font-medium">Amount</th>
                                <th className="py-2 font-medium">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {txs.data.data.map((t) => (
                                <tr key={t.reference}>
                                    <td className="py-3 pr-4 whitespace-nowrap text-slate-600">{formatDateTime(t.createdAt)}</td>
                                    <td className="py-3 pr-4 font-mono text-xs">
                                        {t.reference}
                                        {t.relatedReference && <p className="text-slate-400">↔ {t.relatedReference}</p>}
                                    </td>
                                    <td className="py-3 pr-4">{TYPE_NAME[t.type]}</td>
                                    <td className="py-3 pr-4">
                                        {t.from.name} → {t.to.name}
                                        {t.description && <p className="text-slate-500">{t.description}</p>}
                                    </td>
                                    <td className="py-3 pr-4 text-right font-medium whitespace-nowrap tabular-nums">{formatMoney(t.amount)}</td>
                                    <td className="py-3">
                                        {t.status === 'SUCCESS' ? (
                                            <Badge tone="green">Successful</Badge>
                                        ) : t.status === 'FAILED' ? (
                                            <Badge tone="red">Failed</Badge>
                                        ) : (
                                            <Badge tone="amber">Pending</Badge>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                {txs.data && <Pagination info={txs.data.pagination} onPage={setPage} noun={['transaction', 'transactions']} />}
            </Card>
        </div>
    )
}