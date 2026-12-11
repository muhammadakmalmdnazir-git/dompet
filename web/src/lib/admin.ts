// Types + data hooks for the admin pages (all under /api/admin/...).
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import type { Page, Role, TransactionStatus, TransactionType, UserStatus } from './types'

// ─── Shapes the admin API returns ────────────────────────────────────────────

export interface AdminSummary {
    users: { total: number; active: number; frozen: number }
    balances: { totalUserBalance: string; systemWalletBalance: string; booksBalanced: boolean }
    transactionsToday: { date: string; total: number; successful: number; volumeByType: Partial<Record<TransactionType, string>> }
}

export interface AdminUser {
    id: string
    name: string
    email: string
    phone: string | null // admins see the full number
    role: Role
    status: UserStatus
    balance: string | null
    pinLocked: boolean
    createdAt: string
}

export interface Party {
    id?: string
    name: string
    email?: string
}

export interface AdminTransaction {
    reference: string
    type: TransactionType
    status: TransactionStatus
    amount: string
    currency: string
    description: string | null
    from: Party // { name: "SYSTEM" } for top-ups
    to: Party
    initiatedBy: Party
    relatedReference: string | null
    createdAt: string
}

export interface AuditLog {
    id: string
    userId: string | null
    action: string
    details: Record<string, unknown> | null
    ipAddress: string | null
    createdAt: string
    user: { name: string; email: string } | null
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

const adminKeys = {
    all: ['admin'] as const,
    summary: ['admin', 'summary'] as const,
    list: (what: string, filters: Record<string, string | number>) => ['admin', what, filters] as const,
}

// Builds "?a=1&b=2", skipping empty values.
function toQuery(filters: Record<string, string | number>): string {
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(filters)) if (v !== '' && v !== undefined) params.set(k, String(v))
    return params.toString()
}

export function useAdminSummary() {
    return useQuery({ queryKey: adminKeys.summary, queryFn: () => api<AdminSummary>('/admin/summary') })
}

function useAdminList<T>(what: 'users' | 'transactions' | 'audit-logs', filters: Record<string, string | number>) {
    return useQuery({
        queryKey: adminKeys.list(what, filters),
        queryFn: () => api<Page<T>>(`/admin/${what}?${toQuery(filters)}`),
        placeholderData: keepPreviousData,
    })
}

export const useAdminUsers = (f: Record<string, string | number>) => useAdminList<AdminUser>('users', f)
export const useAdminTransactions = (f: Record<string, string | number>) => useAdminList<AdminTransaction>('transactions', f)
export const useAuditLogs = (f: Record<string, string | number>) => useAdminList<AuditLog>('audit-logs', f)

// Freeze or unfreeze. Afterwards every admin list/summary reloads (status counts changed,
// and there's a new audit entry).
export function useSetUserStatus() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: ({ userId, action, reason }: { userId: string; action: 'freeze' | 'unfreeze'; reason: string }) =>
            api<{ user: AdminUser }>(`/admin/users/${userId}/${action}`, { method: 'POST', body: { reason } }),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
    })
}