import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router'
import { z } from 'zod'
import { useAuth } from '../auth/useAuth'
import { PageHeader, PinInput } from '../components/form-bits'
import { Alert, Button, Card, Field, Input } from '../components/ui'
import { ApiError, api } from '../lib/api'
import { applyApiError } from '../lib/form-errors'
import { pinField } from '../lib/money-schema'

const schema = z
    .object({
        pin: pinField,
        confirmPin: z.string(),
        password: z.string().min(1, 'Enter your account password'),
    })
    .refine((v) => v.pin === v.confirmPin, { message: "PINs don't match", path: ['confirmPin'] })
type FormValues = z.infer<typeof schema>

export function PinPage() {
    const { user } = useAuth()
    const navigate = useNavigate()
    const location = useLocation()
    const queryClient = useQueryClient()
    const [formError, setFormError] = useState<string | null>(null)
    const { register, handleSubmit, setError, formState } = useForm<FormValues>({ resolver: zodResolver(schema) })
    const { errors } = formState

    const setPin = useMutation({
        mutationFn: ({ pin, password }: FormValues) => api('/auth/pin', { method: 'POST', body: { pin, password } }),
        onSuccess: async () => {
            // /auth/me now says hasPin: true — refetch it so the "set a PIN" notices disappear.
            await queryClient.invalidateQueries({ queryKey: ['me'] })
            const from = (location.state as { from?: string } | null)?.from
            navigate(from ?? '/', { replace: true, state: { pinSaved: true } })
        },
        onError: (err) => {
            if (err instanceof ApiError && err.code === 'PASSWORD_INCORRECT') {
                setError('password', { message: 'Password is incorrect' }, { shouldFocus: true })
                return
            }
            setFormError(applyApiError(err, setError, ['pin', 'password']))
        },
    })

    return (
        <div className="mx-auto max-w-md space-y-6">
            <PageHeader
                title={user?.hasPin ? 'Change your PIN' : 'Set your transaction PIN'}
                subtitle="You'll enter this 6-digit PIN every time you send or withdraw money."
            />
            <Card>
                <form onSubmit={handleSubmit((v) => setPin.mutate(v))} noValidate className="space-y-5">
                    {formError && <Alert>{formError}</Alert>}
                    <Field label="New PIN" error={errors.pin?.message} hint="Avoid easy PINs like 123456 or 000000">
                        <PinInput aria-invalid={!!errors.pin} {...register('pin')} />
                    </Field>
                    <Field label="Confirm new PIN" error={errors.confirmPin?.message}>
                        <PinInput aria-invalid={!!errors.confirmPin} {...register('confirmPin')} />
                    </Field>
                    <Field label="Account password" error={errors.password?.message} hint="To confirm it's really you">
                        <Input type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register('password')} />
                    </Field>
                    <Button type="submit" loading={setPin.isPending} className="w-full">
                        Save PIN
                    </Button>
                </form>
            </Card>
        </div>
    )
}