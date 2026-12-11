import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderRoutes } from '../test/render'
import { server } from '../test/server'
import { LoginPage } from './LoginPage'

const routes = [
    { path: '/login', element: <LoginPage /> },
    { path: '/', element: <p>Home page</p> },
    { path: '/history', element: <p>History page</p> },
]

describe('LoginPage', () => {
    it('shows the API error for a wrong password', async () => {
        server.use(http.post('/api/auth/login', () => HttpResponse.json({ error: 'Invalid email or password' }, { status: 401 })))
        const { user } = renderRoutes(routes, { url: '/login' })

        await user.type(screen.getByLabelText('Email'), 'alice@dompet.test')
        await user.type(screen.getByLabelText('Password'), 'wrong-pass1')
        await user.click(screen.getByRole('button', { name: 'Log in' }))

        expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password')
        expect(sessionStorage.getItem('dompet.accessToken')).toBeNull()
    })

    it('on success saves the token and returns to the page you came from', async () => {
        server.use(
            http.post('/api/auth/login', () => HttpResponse.json({ accessToken: 'token-123', tokenType: 'Bearer', expiresIn: 3600 })),
            http.get('/api/auth/me', () =>
                HttpResponse.json({ user: { id: 'u1', name: 'Alice', email: 'a@x.my', phone: null, role: 'USER', status: 'ACTIVE', createdAt: '', hasPin: true } }),
            ),
        )
        const { user } = renderRoutes(routes, { url: '/login', state: { from: '/history' } })

        await user.type(screen.getByLabelText('Email'), 'alice@dompet.test')
        await user.type(screen.getByLabelText('Password'), 'secret123')
        await user.click(screen.getByRole('button', { name: 'Log in' }))

        expect(await screen.findByText('History page')).toBeInTheDocument()
        expect(sessionStorage.getItem('dompet.accessToken')).toBe('token-123')
    })

    it('explains when the session expired', () => {
        renderRoutes(routes, { url: '/login', state: { from: '/history', expired: true } })
        expect(screen.getByText('Your session has expired. Please log in again.')).toBeInTheDocument()
    })

    it('checks the form before calling the API', async () => {
        const { user } = renderRoutes(routes, { url: '/login' }) // no handler: any API call would fail the test
        await user.click(screen.getByRole('button', { name: 'Log in' }))
        expect(await screen.findByText('Enter a valid email')).toBeInTheDocument()
        expect(screen.getByText('Enter your password')).toBeInTheDocument()
    })
})