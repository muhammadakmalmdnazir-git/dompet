import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { z } from 'zod'
import { useAuth } from '../auth/useAuth'
import { AmountInput, AvailableBalance, FormError, NeedsPin, PageHeader, PinInput } from '../components/form-bits'
import { Button, Card, Field, Input } from '../components/ui'
import { ApiError, api } from '../lib/api'
import { applyApiError } from '../lib/form-errors'
import { useIdempotencyKey } from '../lib/idempotency'
import { amountField, pinField } from '../lib/money-schema'
import { failedTransaction, isUncertain, useRefreshWallet } from '../lib/mutations'
import { useWallet } from '../lib/queries'
import type { Transaction } from '../lib/types'

// Same list as the API (src/lib/payout-gateway.ts).
const BANKS = {
    MBB: 'Maybank',
    CIMB: 'CIMB Bank',
    PBB: 'Public Bank',
    RHB: 'RHB Bank',
    HLB: 'Hong Leong Bank',
    AMB: 'AmBank',
    BIMB: 'Bank Islam',
    BSN: 'BSN',
} as const
type BankCode = keyof typeof BANKS

const schema = z.object({
    amount: amountField(10, 5000),
    bankAccount: z.object({
        bankCode: z.enum(Object.keys(BANKS) as [BankCode, ...BankCode[]], { error: 'Choose your bank' }),
        accountNumber: z
            .string()
            .transform((v) => v.replace(/[\s-]/g, ''))
            .pipe(z.string().regex(/^\d{8,17}$/, 'Account numbers are 8–17 digits')),
        accountName: z.string().trim().min(2, 'Enter the account holder name'),
    }),
    pin: pinField,
})
type FormInput = z.input<typeof schema> // what the form holds (account number as typed)
type FormValues = z.output<typeof schema> // after Zod cleans it (spaces/dashes removed)

export function WithdrawPage() {
    const { user } = useAuth()
    const wallet = useWallet()
    const navigate = useNavigate()
    const refreshWallet = useRefreshWallet()
    const idempotency = useIdempotencyKey()
    const [formError, setFormError] = useState<{ message: string; reference?: string } | null>(null)

    const { register, handleSubmit, setError, resetField, formState } = useForm<FormInput, unknown, FormValues>({
        resolver: zodResolver(schema),
        defaultValues: { amount: '', bankAccount: { bankCode: 'MBB', accountNumber: '', accountName: user?.name ?? '' }, pin: '' },
    })
    const { errors } = formState

    const withdraw = useMutation({
        mutationFn: ({ pin, ...request }: FormValues) =>
            api<{ transaction: Transaction }>('/wallet/withdraw', {
                method: 'POST',
                body: { ...request, pin },
                idempotencyKey: idempotency.keyFor(request),
            }),
        onSuccess: async ({ transaction }) => {
            idempotency.reset()
            await refreshWallet()
            navigate(`/transactions/${transaction.reference}`, { state: { justCompleted: true } })
        },
        onError: async (err) => {
            const failed = failedTransaction(err)
            if (failed) {
                // Insufficient funds, or the bank rejected it (then a refund was made automatically).
                idempotency.reset()
                await refreshWallet()
                setFormError({ message: err.message, reference: failed.reference })
                return
            }
            if (err instanceof ApiError && err.code === 'PIN_INCORRECT') {
                resetField('pin')
                setError('pin', { message: err.message }, { shouldFocus: true })
                return
            }
            if (isUncertain(err)) {
                setFormError({ message: `${err.message} Press "Withdraw" again — it won't be paid out twice.` })
                return
            }
            setFormError({
                message:
                    applyApiError(err, setError, ['amount', 'bankAccount.bankCode', 'bankAccount.accountNumber', 'bankAccount.accountName', 'pin']) ?? '',
            })
        },
    })

    const onSubmit = handleSubmit((values) => {
        setFormError(null)
        withdraw.mutate(values)
    })

    const selectClass =
        'block h-11 w-full rounded-lg border-0 px-3 ring-1 ring-slate-300 focus:ring-2 focus:ring-brand-600 focus:outline-none'

    return (
        <div className="mx-auto max-w-md space-y-6">
            <PageHeader title="Withdraw" subtitle="Move money from your wallet to a Malaysian bank account (simulated)." />
            {user && !user.hasPin && <NeedsPin />}
            <Card>
                <form onSubmit={onSubmit} noValidate className="space-y-5">
                    {formError?.message && <FormError message={formError.message} reference={formError.reference} />}
                    <Field label="Amount" error={errors.amount?.message} hint="Minimum RM10">
                        <AmountInput aria-invalid={!!errors.amount} {...register('amount')} />
                    </Field>
                    <AvailableBalance balance={wallet.data?.balance} />
                    <Field label="Bank" error={errors.bankAccount?.bankCode?.message}>
                        <select className={selectClass} {...register('bankAccount.bankCode')}>
                            {Object.entries(BANKS).map(([code, name]) => (
                                <option key={code} value={code}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </Field>
                    <Field label="Account number" error={errors.bankAccount?.accountNumber?.message}>
                        <Input inputMode="numeric" autoComplete="off" aria-invalid={!!errors.bankAccount?.accountNumber} {...register('bankAccount.accountNumber')} />
                    </Field>
                    <Field label="Account holder name" error={errors.bankAccount?.accountName?.message}>
                        <Input autoComplete="name" aria-invalid={!!errors.bankAccount?.accountName} {...register('bankAccount.accountName')} />
                    </Field>
                    <Field label="Transaction PIN" error={errors.pin?.message}>
                        <PinInput aria-invalid={!!errors.pin} {...register('pin')} />
                    </Field>
                    <Button type="submit" loading={withdraw.isPending} disabled={!user?.hasPin} className="w-full">
                        Withdraw
                    </Button>
                    <p className="text-center text-xs text-slate-500">Demo: account number 0000000000 is always rejected by the bank.</p>
                </form>
            </Card>
        </div>
    )
}