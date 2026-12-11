import { useState } from 'react'
import { useAuth } from '../../auth/useAuth'
import { Badge } from '../../components/Badge'
import { FilterSelect, SearchInput } from '../../components/filters'
import { Pagination } from '../../components/Pagination'
import { Alert, Button, Card, Spinner } from '../../components/ui'
import { useAdminUsers, type AdminUser } from '../../lib/admin'
import { formatDateTime, formatMoney } from '../../lib/format'
import { useUrlFilters } from '../../lib/url-filters'
import { FreezeDialog } from './FreezeDialog'

export function AdminUsersPage() {
    const { user: me } = useAuth()
    const { values, page, setFilter, setPage, clear, hasFilters } = useUrlFilters(['search', 'status', 'role'])
    const users = useAdminUsers({ ...values, page, limit: 20 })
    const [selected, setSelected] = useState<AdminUser | null>(null) // the user in the freeze dialog

    return (
        <div className="space-y-6">
            <Card className="grid gap-4 sm:grid-cols-4 sm:items-end">
                <SearchInput label="Search" placeholder="Name, email or phone" value={values.search} onChange={(v) => setFilter('search', v)} />
                <FilterSelect
                    label="Status"
                    allLabel="Any status"
                    value={values.status}
                    onChange={(v) => setFilter('status', v)}
                    options={[
                        { value: 'ACTIVE', label: 'Active' },
                        { value: 'FROZEN', label: 'Frozen' },
                    ]}
                />
                <FilterSelect
                    label="Role"
                    allLabel="Any role"
                    value={values.role}
                    onChange={(v) => setFilter('role', v)}
                    options={[
                        { value: 'USER', label: 'User' },
                        { value: 'ADMIN', label: 'Admin' },
                    ]}
                />
                <Button variant="secondary" disabled={!hasFilters} onClick={clear}>
                    Clear filters
                </Button>
            </Card>

            <Card className="overflow-x-auto">
                {users.isPending ? (
                    <div className="grid place-items-center py-10">
                        <Spinner />
                    </div>
                ) : users.isError ? (
                    <Alert>{users.error.message}</Alert>
                ) : users.data.data.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">No users match these filters.</p>
                ) : (
                    <table className={`w-full text-left text-sm ${users.isPlaceholderData ? 'opacity-60' : ''}`}>
                        <thead className="text-xs text-slate-500 uppercase">
                            <tr>
                                <th className="py-2 pr-4 font-medium">User</th>
                                <th className="py-2 pr-4 font-medium">Phone</th>
                                <th className="py-2 pr-4 font-medium">Status</th>
                                <th className="py-2 pr-4 text-right font-medium">Balance</th>
                                <th className="py-2 pr-4 font-medium">Joined</th>
                                <th className="py-2 font-medium">
                                    <span className="sr-only">Actions</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {users.data.data.map((u) => {
                                // Admins can't be frozen, and you can't freeze yourself (the API enforces both too).
                                const canChange = u.role !== 'ADMIN' && u.id !== me?.id
                                return (
                                    <tr key={u.id}>
                                        <td className="py-3 pr-4">
                                            <p className="font-medium">
                                                {u.name} {u.role === 'ADMIN' && <Badge tone="violet">Admin</Badge>}
                                            </p>
                                            <p className="text-slate-500">{u.email}</p>
                                        </td>
                                        <td className="py-3 pr-4 whitespace-nowrap text-slate-600">{u.phone ?? '—'}</td>
                                        <td className="space-x-1 py-3 pr-4">
                                            {u.status === 'FROZEN' ? <Badge tone="red">Frozen</Badge> : <Badge tone="green">Active</Badge>}
                                            {u.pinLocked && <Badge tone="amber">PIN locked</Badge>}
                                        </td>
                                        <td className="py-3 pr-4 text-right font-medium tabular-nums">{u.balance ? formatMoney(u.balance) : '—'}</td>
                                        <td className="py-3 pr-4 whitespace-nowrap text-slate-600">{formatDateTime(u.createdAt)}</td>
                                        <td className="py-3 text-right">
                                            {canChange && (
                                                <Button variant={u.status === 'FROZEN' ? 'secondary' : 'danger'} className="px-3 py-1.5" onClick={() => setSelected(u)}>
                                                    {u.status === 'FROZEN' ? 'Unfreeze' : 'Freeze'}
                                                </Button>
                                            )}
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                )}
                {users.data && <Pagination info={users.data.pagination} onPage={setPage} noun={['user', 'users']} />}
            </Card>

            <FreezeDialog user={selected} onClose={() => setSelected(null)} />
        </div>
    )
}