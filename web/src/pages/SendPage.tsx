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

const schema = z.object({
    to: z.string().trim().min(1, 'Enter a mobile number or email'),
    amount: amountField(1, 5000),
    description: z.string().trim().max(140, 'At most 140 characters').optional(),
    pin: pinField,
})
type FormValues = z.infer<typeof schema>

// API error codes that belong under the "To" field.
const RECIPIENT_ERRORS = ['RECIPIENT_NOT_FOUND', 'RECIPIENT_UNAVAILABLE', 'SELF_TRANSFER', 'INVALID_RECIPIENT']

export function SendPage() {
    const { user } = useAuth()
    const wallet = useWallet()
    const navigate = useNavigate()
    const refreshWallet = useRefreshWallet()
    const idempotency = useIdempotencyKey()
    const [formError, setFormError] = useState<{ message: string; reference?: string } | null>(null)

    const { register, handleSubmit, setError, resetField, formState } = useForm<FormValues>({
        resolver: zodResolver(schema),
        defaultValues: { to: '', amount: '', description: '', pin: '' },
    })
    const { errors } = formState

    const send = useMutation({
        mutationFn: ({ pin, ...request }: FormValues) =>
            api<{ transaction: Transaction }>('/wallet/transfer', {
                method: 'POST',
                body: { ...request, pin, description: request.description || undefined },
                idempotencyKey: idempotency.keyFor(request), // the PIN is not part of "what" is sent
            }),
        onSuccess: async ({ transaction }) => {
            idempotency.reset()
            await refreshWallet()
            navigate(`/transactions/${transaction.reference}`, { state: { justCompleted: true } })
        },
        onError: async (err) => {
            const failed = failedTransaction(err)
            if (failed) {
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
            if (err instanceof ApiError && err.code && RECIPIENT_ERRORS.includes(err.code)) {
                setError('to', { message: err.message }, { shouldFocus: true })
                return
            }
            if (isUncertain(err)) {
                setFormError({ message: `${err.message} Press "Send" again — it won't be sent twice.` })
                return
            }
            setFormError({ message: applyApiError(err, setError, ['to', 'amount', 'description', 'pin']) ?? '' })
        },
    })

    const onSubmit = handleSubmit((values) => {
        setFormError(null)
        send.mutate(values)
    })

    return (
        <div className="mx-auto max-w-md space-y-6">
            <PageHeader title="Send money" subtitle="To any Dompet user, by mobile number or email." />
            {user && !user.hasPin && <NeedsPin />}
            <Card>
                <form onSubmit={onSubmit} noValidate className="space-y-5">
                    {formError?.message && <FormError message={formError.message} reference={formError.reference} />}
                    <Field label="To" error={errors.to?.message} hint="e.g. 012-345 6789 or name@example.com">
                        <Input autoComplete="off" aria-invalid={!!errors.to} {...register('to')} />
                    </Field>
                    <Field label="Amount" error={errors.amount?.message}>
                        <AmountInput aria-invalid={!!errors.amount} {...register('amount')} />
                    </Field>
                    <AvailableBalance balance={wallet.data?.balance} />
                    <Field label="What's it for? (optional)" error={errors.description?.message}>
                        <Input autoComplete="off" maxLength={140} aria-invalid={!!errors.description} {...register('description')} />
                    </Field>
                    <Field label="Transaction PIN" error={errors.pin?.message}>
                        <PinInput aria-invalid={!!errors.pin} {...register('pin')} />
                    </Field>
                    <Button type="submit" loading={send.isPending} disabled={!user?.hasPin} className="w-full">
                        Send
                    </Button>
                </form>
            </Card>
        </div>
    )
}