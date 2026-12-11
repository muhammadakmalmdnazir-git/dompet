import { expect, test } from '@playwright/test'
import { API, createUser, login, rm } from './helpers.js'

async function topUpCount(request: import('@playwright/test').APIRequestContext, token: string) {
    const res = await request.get(`${API}/wallet/transactions?type=TOPUP&limit=1`, { headers: { Authorization: `Bearer ${token}` } })
    return (await res.json()).pagination.total as number
}

test('top-up: quick amount -> receipt -> new balance on Home', async ({ page, request }) => {
    const user = await createUser(request)
    await login(page, user.email, user.password)

    await page.getByRole('link', { name: 'Top up', exact: true }).click()
    await page.getByRole('button', { name: 'RM50', exact: true }).click()
    await page.getByRole('button', { name: 'Top up' }).click()

    await expect(page.getByText("Done! Here's your receipt.")).toBeVisible()
    await expect(page.getByText('+RM 50.00')).toBeVisible()
    await page.getByRole('link', { name: '← Back to home' }).click()
    await expect(page.getByText(rm('50.00')).first()).toBeVisible()
})

test('top-up: a lost response + retry charges exactly ONCE (same Idempotency-Key)', async ({ page, request }) => {
    const user = await createUser(request)
    await login(page, user.email, user.password)

    const keys: string[] = []
    page.on('request', (r) => {
        if (r.url().endsWith('/api/wallet/topup')) keys.push(r.headers()['idempotency-key'] ?? '')
    })
    // First attempt: the server DOES process it, but the browser never gets the answer.
    let dropped = false
    await page.route('**/api/wallet/topup', async (route) => {
        if (dropped) return route.continue()
        dropped = true
        await route.fetch()
        await route.abort('failed')
    })

    await page.goto('/topup')
    await page.getByLabel('Amount').fill('20')
    await page.getByRole('button', { name: 'Top up' }).click()
    await expect(page.getByText(/won't be charged twice/)).toBeVisible()

    const replay = page.waitForResponse('**/api/wallet/topup')
    await page.getByRole('button', { name: 'Top up' }).click()
    expect((await replay).headers()['idempotent-replayed']).toBe('true')
    await expect(page.getByText("Done! Here's your receipt.")).toBeVisible()

    expect(keys).toHaveLength(2)
    expect(keys[1]).toBe(keys[0])
    expect(await topUpCount(request, user.token)).toBe(1)
})

test('top-up: double-click sends only one request', async ({ page, request }) => {
    const user = await createUser(request)
    await login(page, user.email, user.password)
    let posts = 0
    page.on('request', (r) => {
        if (r.url().endsWith('/api/wallet/topup') && r.method() === 'POST') posts++
    })

    await page.goto('/topup')
    await page.getByLabel('Amount').fill('5')
    await page.getByRole('button', { name: 'Top up' }).dblclick()
    await expect(page.getByText("Done! Here's your receipt.")).toBeVisible()
    expect(posts).toBe(1)
})

test('send: wrong PIN, too much, then success', async ({ page, request }) => {
    const alice = await createUser(request, { name: 'Mira Tan', balance: '100.00' })
    const bob = await createUser(request, { name: 'Nora Kumar' })
    await login(page, alice.email, alice.password)
    await page.goto('/send')

    await page.getByLabel('To').fill('019-999 9999')
    await page.getByLabel('Amount').fill('10')
    await page.getByLabel('Transaction PIN').fill(alice.pin)
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText('No Dompet user found')).toBeVisible()

    await page.getByLabel('To').fill(bob.phone)
    await page.getByLabel('Transaction PIN').fill('111112')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText('Incorrect PIN. 4 attempts left.')).toBeVisible()
    await expect(page.getByLabel('Transaction PIN')).toHaveValue('')

    await page.getByLabel('Amount').fill('500')
    await page.getByLabel('Transaction PIN').fill(alice.pin)
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText('Insufficient balance')).toBeVisible()
    await expect(page.getByRole('link', { name: 'View receipt' })).toBeVisible()

    await page.getByLabel('Amount').fill('12.50') // changed request -> new key, not a 422
    await page.getByLabel("What's it for? (optional)").fill('Teh tarik')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText("Done! Here's your receipt.")).toBeVisible()
    await expect(page.getByText('−RM 12.50')).toBeVisible()
    await expect(page.getByText(/^Nora Kumar · \+6013\*\*\*\d{4}$/)).toBeVisible()
})

test('withdraw: the bank rejects -> the money comes back as a refund', async ({ page, request }) => {
    const user = await createUser(request, { balance: '100.00' })
    await login(page, user.email, user.password)
    await page.goto('/withdraw')

    await page.getByLabel('Amount').fill('30')
    await page.getByLabel('Account number').fill('0000000000')
    await page.getByLabel('Transaction PIN').fill(user.pin)
    await page.getByRole('button', { name: 'Withdraw' }).click()
    await expect(page.getByText(/returned to your wallet/)).toBeVisible()

    await page.getByRole('link', { name: 'View receipt' }).click()
    await expect(page.getByText('Refunded by')).toBeVisible()
    await page.goto('/')
    await expect(page.getByText(/RM\s100\.00/).first()).toBeVisible() // balance back to 100
})

test('PIN: Send asks for a PIN first, then works after setting one', async ({ page, request }) => {
    const user = await createUser(request, { pin: null })
    await login(page, user.email, user.password)
    await page.goto('/send')
    await expect(page.getByText('You need a transaction PIN first')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled()

    await page.getByRole('link', { name: 'Set your PIN' }).click()
    await page.getByLabel('New PIN', { exact: true }).fill('123456')
    await page.getByLabel('Confirm new PIN').fill('123456')
    await page.getByLabel('Account password').fill(user.password)
    await page.getByRole('button', { name: 'Save PIN' }).click()
    await expect(page.getByText('PIN is too easy to guess')).toBeVisible()

    await page.getByLabel('New PIN', { exact: true }).fill('482913')
    await page.getByLabel('Confirm new PIN').fill('482913')
    await page.getByRole('button', { name: 'Save PIN' }).click()
    await expect(page).toHaveURL('/send')
    await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled()
})

test('the books still balance after all of the above', async ({ request }) => {
    // Every money test above went through the real API, so this checks them all.
    const admin = await request.post(`${API}/auth/login`, { data: { email: 'admin@dompet.test', password: process.env.SEED_PASSWORD } })
    const summary = await request.get(`${API}/admin/summary`, { headers: { Authorization: `Bearer ${(await admin.json()).accessToken}` } })
    expect((await summary.json()).balances.booksBalanced).toBe(true)
})