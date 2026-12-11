import { Badge } from '../../components/Badge'
import { FilterDate, FilterSelect } from '../../components/filters'
import { Pagination } from '../../components/Pagination'
import { Alert, Button, Card, Spinner } from '../../components/ui'
import { useAuditLogs } from '../../lib/admin'
import { formatDateTime } from '../../lib/format'
import { useUrlFilters } from '../../lib/url-filters'

// Every action the API writes to the audit log (src/lib/audit.ts in the API).
const ACTIONS = [
    'auth.register',
    'auth.login',
    'auth.login_failed',
    'auth.pin_set',
    'auth.pin_set_failed',
    'auth.pin_failed',
    'auth.pin_locked',
    'wallet.topup',
    'wallet.topup_failed',
    'wallet.transfer',
    'wallet.transfer_failed',
    'wallet.withdraw',
    'wallet.withdraw_failed',
    'admin.user_frozen',
    'admin.user_unfrozen',
]

// Failures and admin actions stand out; everything else is neutral.
function actionTone(action: string) {
    if (action.startsWith('admin.')) return 'violet' as const
    if (action.endsWith('_failed') || action.endsWith('_locked')) return 'red' as const
    return 'slate' as const
}

// { reason: "Suspicious", targetUserId: "…" } -> "reason: Suspicious · targetUserId: …"
function formatDetails(details: Record<string, unknown> | null): string {
    if (!details) return ''
    return Object.entries(details)
        .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
        .join(' · ')
}

export function AdminAuditPage() {
    const { values, page, setFilter, setPage, clear, hasFilters } = useUrlFilters(['action', 'from', 'to'])
    const logs = useAuditLogs({ ...values, page, limit: 25 })

    return (
        <div className="space-y-6">
            <Card className="grid gap-4 sm:grid-cols-4 sm:items-end">
                <FilterSelect
                    label="Action"
                    allLabel="All actions"
                    value={values.action}
                    onChange={(v) => setFilter('action', v)}
                    options={ACTIONS.map((a) => ({ value: a, label: a }))}
                />
                <FilterDate label="From" value={values.from} max={values.to} onChange={(v) => setFilter('from', v)} />
                <FilterDate label="To" value={values.to} min={values.from} onChange={(v) => setFilter('to', v)} />
                <Button variant="secondary" disabled={!hasFilters} onClick={clear}>
                    Clear filters
                </Button>
            </Card>

            <Card className="overflow-x-auto">
                {logs.isPending ? (
                    <div className="grid place-items-center py-10">
                        <Spinner />
                    </div>
                ) : logs.isError ? (
                    <Alert>{logs.error.message}</Alert>
                ) : logs.data.data.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">No audit entries match these filters.</p>
                ) : (
                    <table className={`w-full text-left text-sm ${logs.isPlaceholderData ? 'opacity-60' : ''}`}>
                        <thead className="text-xs text-slate-500 uppercase">
                            <tr>
                                <th className="py-2 pr-4 font-medium">Time</th>
                                <th className="py-2 pr-4 font-medium">Action</th>
                                <th className="py-2 pr-4 font-medium">Who</th>
                                <th className="py-2 pr-4 font-medium">Details</th>
                                <th className="py-2 font-medium">IP</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {logs.data.data.map((log) => (
                                <tr key={log.id}>
                                    <td className="py-3 pr-4 whitespace-nowrap text-slate-600">{formatDateTime(log.createdAt)}</td>
                                    <td className="py-3 pr-4">
                                        <Badge tone={actionTone(log.action)}>{log.action}</Badge>
                                    </td>
                                    <td className="py-3 pr-4">{log.user ? `${log.user.name} (${log.user.email})` : <span className="text-slate-400">unknown</span>}</td>
                                    <td className="py-3 pr-4 text-slate-600">{formatDetails(log.details)}</td>
                                    <td className="py-3 font-mono text-xs text-slate-500">{log.ipAddress ?? '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                {logs.data && <Pagination info={logs.data.pagination} onPage={setPage} noun={['entry', 'entries']} />}
            </Card>
        </div>
    )
}