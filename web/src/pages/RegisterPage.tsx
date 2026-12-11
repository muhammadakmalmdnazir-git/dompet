import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { z } from 'zod'
import { useAuth } from '../auth/useAuth'
import { AuthLayout } from '../components/Layout'
import { Alert, Button, Field, Input } from '../components/ui'
import { api } from '../lib/api'
import { applyApiError } from '../lib/form-errors'

// Mirrors the API's rules so most mistakes are caught before sending. The API has the final say
// (e.g. the exact Malaysian phone check, and "email already registered").
const schema = z.object({
  name: z.string().trim().min(2, 'At least 2 characters'),
  email: z.email('Enter a valid email'),
  phone: z.string().trim().optional(),
  password: z
    .string()
    .min(8, 'At least 8 characters')
    .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Use at least one letter and one number'),
})
type FormValues = z.infer<typeof schema>

export function RegisterPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<FormValues>({ resolver: zodResolver(schema) })
  const { errors } = formState

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      await api('/auth/register', {
        method: 'POST',
        body: { ...values, phone: values.phone || undefined }, // empty phone -> not sent at all
      })
      await login(values.email, values.password) // log straight in after registering
      navigate('/', { replace: true })
    } catch (err) {
      setFormError(applyApiError(err, setError, ['name', 'email', 'phone', 'password']))
    }
  })

  return (
    <AuthLayout title="Create your account">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert>{formError}</Alert>}
        <Field label="Full name" error={errors.name?.message}>
          <Input autoComplete="name" aria-invalid={!!errors.name} {...register('name')} />
        </Field>
        <Field label="Email" error={errors.email?.message}>
          <Input type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} />
        </Field>
        <Field label="Mobile number (optional)" error={errors.phone?.message} hint="e.g. 012-345 6789 — friends can send you money with it">
          <Input type="tel" autoComplete="tel" aria-invalid={!!errors.phone} {...register('phone')} />
        </Field>
        <Field label="Password" error={errors.password?.message} hint="At least 8 characters, with a letter and a number">
          <Input type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register('password')} />
        </Field>
        <Button type="submit" loading={formState.isSubmitting} className="w-full">
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-brand-700 hover:underline">
          Log in
        </Link>
      </p>
    </AuthLayout>
  )
}
