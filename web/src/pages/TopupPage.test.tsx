import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../test/server'
import { renderRoutes } from '../test/render'
import type { Transaction } from '../lib/types'
import { TopUpPage } from './TopUpPage'

const tx = (overrides: Partial<Transaction> = {}): Transaction => ({
    reference: 'DMP-20261211-TESTTEST',
    type: 'TOPUP',
    status: 'SUCCESS',
    direction: 'CREDIT',
    amount: '50.00',
    currency: 'MYR',
    description: 'Top-up via FPX',
    balanceAfter: '50.00',
    counterparty: null,
    relatedReference: null,
    createdAt: '2026-12-11T02:00:00.000Z',
    ...overrides,
})

function renderTopUp() {
    return renderRoutes([
        { path: '/topup', element: <TopUpPage /> },
        { path: '/transactions/:reference', element: <p>Receipt page</p> },
    ], { url: '/topup' })
}

// Records the Idempotency-Key of every top-up request the page sends.
function recordKeys(respond: (call: number) => Response) {
    const keys: (string | null)[] = []
    server.use(
        http.post('/api/wallet/topup', ({ request }) => {
            keys.push(request.headers.get('Idempotency-Key'))
            return respond(keys.length)
        }),
        http.get('/api/wallet', () => HttpResponse.json({ id: 'w1', balance: '50.00', currency: 'MYR', updatedAt: '' })),
    )
    return keys
}

describe('TopUpPage', () => {
    it('validates the amount before calling the API', async () => {
        const keys = recordKeys(() => HttpResponse.json({ transaction: tx() }, { status: 201 }))
        const { user } = renderTopUp()

        await user.type(screen.getByLabelText('Amount'), '10.123')
        await user.click(screen.getByRole('button', { name: 'Top up' }))

        expect(await screen.findByText('Enter an amount like 50 or 50.25')).toBeInTheDocument()
        expect(keys).toHaveLength(0)
    })

    it('after a lost response, retrying sends the SAME Idempotency-Key', async () => {
        // 1st call: the connection drops (we never learn if it worked). 2nd call: success.
        const keys = recordKeys((call) => (call === 1 ? HttpResponse.error() : HttpResponse.json({ transaction: tx() }, { status: 201 })))
        const { user, router } = renderTopUp()

        await user.click(screen.getByRole('button', { name: 'RM50' }))
        await user.click(screen.getByRole('button', { name: 'Top up' }))
        expect(await screen.findByText(/you won't be charged twice/)).toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: 'Top up' }))
        expect(await screen.findByText('Receipt page')).toBeInTheDocument()

        expect(keys).toHaveLength(2)
        expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/) // a UUID
        expect(keys[1]).toBe(keys[0]) // <- the whole point
        expect(router.state.location.pathname).toBe('/transactions/DMP-20261211-TESTTEST')
    })

    it('uses a NEW key when the amount is changed after a failure', async () => {
        const keys = recordKeys((call) => (call === 1 ? HttpResponse.error() : HttpResponse.json({ transaction: tx() }, { status: 201 })))
        const { user } = renderTopUp()

        await user.type(screen.getByLabelText('Amount'), '50')
        await user.click(screen.getByRole('button', { name: 'Top up' }))
        await screen.findByText(/you won't be charged twice/)

        await user.clear(screen.getByLabelText('Amount'))
        await user.type(screen.getByLabelText('Amount'), '60')
        await user.click(screen.getByRole('button', { name: 'Top up' }))
        await screen.findByText('Receipt page')

        expect(keys[1]).not.toBe(keys[0])
    })

    it('a declined payment shows the API message and links to its receipt', async () => {
        recordKeys(() =>
            HttpResponse.json(
                { error: 'Payment was declined', transaction: tx({ status: 'FAILED', amount: '13.13', balanceAfter: null, reference: 'DMP-20261211-DECLINED' }) },
                { status: 402 },
            ),
        )
        const { user } = renderTopUp()

        await user.type(screen.getByLabelText('Amount'), '13.13')
        await user.click(screen.getByRole('button', { name: 'Top up' }))

        expect(await screen.findByText(/Payment was declined/)).toBeInTheDocument()
        expect(screen.getByRole('link', { name: 'View receipt' })).toHaveAttribute('href', '/transactions/DMP-20261211-DECLINED')
    })

    it('the button is disabled while the request is in flight (no double submit)', async () => {
        let release!: () => void
        const keys = recordKeys(() => HttpResponse.json({ transaction: tx() }, { status: 201 }))
        server.use(
            http.post('/api/wallet/topup', async ({ request }) => {
                keys.push(request.headers.get('Idempotency-Key'))
                await new Promise<void>((resolve) => (release = resolve)) // hold the response
                return HttpResponse.json({ transaction: tx() }, { status: 201 })
            }),
        )
        const { user } = renderTopUp()

        await user.type(screen.getByLabelText('Amount'), '20')
        await user.click(screen.getByRole('button', { name: 'Top up' }))
        expect(await screen.findByRole('button', { name: /Top up/ })).toBeDisabled()

        release()
        await screen.findByText('Receipt page')
        expect(keys).toHaveLength(1)
    })
})