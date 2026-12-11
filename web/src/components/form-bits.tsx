import type { ComponentProps } from 'react'
import { Link, useLocation } from 'react-router'
import { formatMoney } from '../lib/format'
import { Alert, Input } from './ui'

// Number field with an "RM" prefix. type="text" + inputMode="decimal": mobile shows a number pad,
// and we keep the exact text the user typed (type="number" can turn "50.10" into 50.1).
export function AmountInput(props: ComponentProps<'input'>) {
    return (
        <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">RM</span>
            <Input inputMode="decimal" autoComplete="off" placeholder="0.00" className="pl-11 text-lg font-semibold" {...props} />
        </div>
    )
}

export function PinInput(props: ComponentProps<'input'>) {
    return (
        <Input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            placeholder="••••••"
            className="tracking-[0.5em]"
            {...props}
        />
    )
}

// Quick-pick amounts under the amount field.
export function QuickAmounts({ amounts, onPick }: { amounts: number[]; onPick: (v: string) => void }) {
    return (
        <div className="flex flex-wrap gap-2">
            {amounts.map((a) => (
                <button
                    key={a}
                    type="button"
                    onClick={() => onPick(String(a))}
                    className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700 hover:bg-brand-50 hover:text-brand-700"
                >
                    RM{a}
                </button>
            ))}
        </div>
    )
}

export function AvailableBalance({ balance }: { balance: string | undefined }) {
    if (balance === undefined) return null
    return <p className="text-sm text-slate-500">Available: {formatMoney(balance)}</p>
}

// Shown on Send / Withdraw when the user has no PIN yet.
export function NeedsPin() {
    const { pathname } = useLocation() // come back here after setting the PIN
    return (
        <Alert tone="info">
            You need a transaction PIN first.{' '}
            <Link to="/pin" state={{ from: pathname }} className="font-semibold underline">
                Set your PIN
            </Link>
        </Alert>
    )
}

// Error alert with an optional link to the receipt of the failed transaction.
export function FormError({ message, reference }: { message: string; reference?: string | undefined }) {
    return (
        <Alert>
            {message}
            {reference && (
                <>
                    {' '}
                    <Link to={`/transactions/${reference}`} className="font-semibold underline">
                        View receipt
                    </Link>
                </>
            )}
        </Alert>
    )
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
    return (
        <div>
            <h1 className="text-2xl font-semibold">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
        </div>
    )
}