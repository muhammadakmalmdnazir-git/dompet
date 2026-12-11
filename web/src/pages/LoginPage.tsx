import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router'
import { z } from 'zod'
import { useAuth } from '../auth/useAuth'
import { AuthLayout } from '../components/Layout'
import { Alert, Button, Field, Input } from '../components/ui'
import { applyApiError } from '../lib/form-errors'

// Light checks in the browser for quick feedback. The API still validates everything.
const schema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
})
type FormValues = z.infer<typeof schema>

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<FormValues>({ resolver: zodResolver(schema) })
  // Set by <RequireAuth>: where to go after login, and whether the session had expired.
  const redirect = location.state as { from?: string; expired?: boolean } | null

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFormError(null)
    try {
      await login(email, password)
      // Go back to the page they originally asked for, or home.
      navigate(redirect?.from ?? '/', { replace: true })
    } catch (err) {
      setFormError(applyApiError(err, setError, ['email', 'password']))
    }
  })

  return (
    <AuthLayout title="Log in">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert>{formError}</Alert>}
        {!formError && redirect?.expired && <Alert tone="info">Your session has expired. Please log in again.</Alert>}
        <Field label="Email" error={formState.errors.email?.message}>
          <Input type="email" autoComplete="email" aria-invalid={!!formState.errors.email} {...register('email')} />
        </Field>
        <Field label="Password" error={formState.errors.password?.message}>
          <Input type="password" autoComplete="current-password" aria-invalid={!!formState.errors.password} {...register('password')} />
        </Field>
        <Button type="submit" loading={formState.isSubmitting} className="w-full">
          Log in
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        New to Dompet?{' '}
        <Link to="/register" className="font-semibold text-brand-700 hover:underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  )
}
