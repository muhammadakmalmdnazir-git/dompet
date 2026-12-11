import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { z } from 'zod'
import { AmountInput, FormError, PageHeader, QuickAmounts } from '../components/form-bits'
import { Button, Card, Field } from '../components/ui'
import { api } from '../lib/api'
import { applyApiError } from '../lib/form-errors'
import { useIdempotencyKey } from '../lib/idempotency'
import { amountField } from '../lib/money-schema'
import { failedTransaction, isUncertain, useRefreshWallet } from '../lib/mutations'
import type { Transaction } from '../lib/types'

const schema = z.object({
    amount: amountField(1, 5000),
    paymentMethod: z.enum(['FPX', 'CARD']),
})
type FormValues = z.infer<typeof schema>

export function TopUpPage() {
    const navigate = useNavigate()
    const refreshWallet = useRefreshWallet()
    const idempotency = useIdempotencyKey()
    const [formError, setFormError] = useState<{ message: string; reference?: string } | null>(null)

    const { register, handleSubmit, setValue, setError, formState } = useForm<FormValues>({
        resolver: zodResolver(schema),
        defaultValues: { amount: '', paymentMethod: 'FPX' },
    })

    const topUp = useMutation({
        mutationFn: (values: FormValues) =>
            api<{ transaction: Transaction }>('/wallet/topup', {
                method: 'POST',
                body: values,
                idempotencyKey: idempotency.keyFor(values), // same values -> same key
            }),
        onSuccess: async ({ transaction }) => {
            idempotency.reset()
            await refreshWallet()
            navigate(`/transactions/${transaction.reference}`, { state: { justCompleted: true } })
        },
        onError: async (err) => {
            const failed = failedTransaction(err)
            if (failed) {
                idempotency.reset() // the server recorded this attempt; trying again is a NEW attempt
                await refreshWallet()
                setFormError({ message: err.message, reference: failed.reference })
            } else if (isUncertain(err)) {
                // We don't know if it went through. Keep the key: pressing the button again is safe.
                setFormError({ message: `${err.message} Press "Top up" again — you won't be charged twice.` })
            } else {
                setFormError({ message: applyApiError(err, setError, ['amount', 'paymentMethod']) ?? '' })
            }
        },
    })

    const onSubmit = handleSubmit((values) => {
        setFormError(null)
        topUp.mutate(values)
    })

    return (
        <div className="mx-auto max-w-md space-y-6">
            <PageHeader title="Top up" subtitle="Add money to your wallet (simulated payment)." />
            <Card>
                <form onSubmit={onSubmit} noValidate className="space-y-5">
                    {formError?.message && <FormError message={formError.message} reference={formError.reference} />}
                    <Field label="Amount" error={formState.errors.amount?.message}>
                        <AmountInput aria-invalid={!!formState.errors.amount} {...register('amount')} />
                    </Field>
                    <QuickAmounts amounts={[20, 50, 100, 200, 500]} onPick={(v) => setValue('amount', v, { shouldValidate: true })} />

                    <fieldset className="space-y-2">
                        <legend className="text-sm font-medium text-slate-700">Pay with</legend>
                        {(
                            [
                                ['FPX', 'Online banking (FPX)'],
                                ['CARD', 'Debit / credit card'],
                            ] as const
                        ).map(([value, label]) => (
                            <label key={value} className="flex items-center gap-3 rounded-lg px-3 py-2.5 ring-1 ring-slate-200 has-checked:ring-2 has-checked:ring-brand-600">
                                <input type="radio" value={value} className="accent-brand-600" {...register('paymentMethod')} />
                                <span className="text-sm">{label}</span>
                            </label>
                        ))}
                    </fieldset>

                    {/* Disabled while sending: a double-click can't send twice (and the key would catch it anyway). */}
                    <Button type="submit" loading={topUp.isPending} className="w-full">
                        Top up
                    </Button>
                    <p className="text-center text-xs text-slate-500">Demo: an amount of exactly RM13.13 is always declined.</p>
                </form>
            </Card>
        </div>
    )
}