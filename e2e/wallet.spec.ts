import { expect, test, type APIRequestContext } from '@playwright/test'
import { apiPost, createUser, login, type TestUser } from './helpers.js'

// A user with enough history for 2 pages: 12 top-ups, 1 declined top-up, 1 rejected withdrawal (+ refund).
async function userWithHistory(request: APIRequestContext): Promise<TestUser> {
    const user = await createUser(request, { name: 'Hana Lee' })
    for (let i = 1; i <= 12; i++) expect((await apiPost(request, user, '/wallet/topup', { amount: `${i * 5}.00` })).status()).toBe(201)
    expect((await apiPost(request, user, '/wallet/topup', { amount: '13.13' })).status()).toBe(402)
    const rejected = await apiPost(request, user, '/wallet/withdraw', {
        amount: '30.00',
        pin: user.pin,
        bankAccount: { bankCode: 'CIMB', accountNumber: '0000000000', accountName: user.name },
    })
    expect(rejected.status()).toBe(422)
    return user
}

test('history: pagination lives in the URL and works with Back', async ({ page, request }) => {
    const user = await userWithHistory(request)
    await login(page, user.email, user.password)
    await page.getByRole('link', { name: 'View all' }).click()

    await expect(page.getByText('Page 1 of 2 · 15 transactions')).toBeVisible()
    await page.getByRole('button', { name: 'Next' }).click()
    await expect(page).toHaveURL('/history?page=2')
    await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled()

    await page.goBack()
    await expect(page).toHaveURL('/history')
    await expect(page.getByText('Page 1 of 2')).toBeVisible()
})

test('history: quick filter changes all stick, survive a refresh, and clear', async ({ page, request }) => {
    const user = await userWithHistory(request)
    await login(page, user.email, user.password)
    await page.goto('/history?type=TOPUP&page=2')

    // Three changes as fast as possible — the "stale URL" bug lost the first ones.
    await page.getByLabel('Type', { exact: true }).selectOption('')
    await page.getByLabel('From', { exact: true }).fill('2020-01-01')
    await page.getByLabel('To', { exact: true }).fill('2020-12-31')
    await expect(page).toHaveURL('/history?from=2020-01-01&to=2020-12-31')
    await expect(page.getByText('No transactions yet.')).toBeVisible()

    await page.reload()
    await expect(page.getByLabel('From', { exact: true })).toHaveValue('2020-01-01')

    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page).toHaveURL('/history')
})

test('receipts: a refund and its failed withdrawal link to each other', async ({ page, request }) => {
    const user = await userWithHistory(request)
    await login(page, user.email, user.password)
    await page.goto('/history?type=REFUND')
    await page.getByText('Refund', { exact: true }).click()

    await expect(page.getByText('Refund for')).toBeVisible()
    await page.locator('dd a').click()
    await expect(page.getByText('Refunded by')).toBeVisible()
    await expect(page.getByText('Failed', { exact: true })).toBeVisible()
    await expect(page.getByText('Withdrawal to CIMB Bank ****0000')).toBeVisible()
})

test("receipts: someone else's transaction is 'not found'", async ({ page, request }) => {
    const owner = await userWithHistory(request)
    const ownerTx = await request.get('http://localhost:3100/wallet/transactions?limit=1', { headers: { Authorization: `Bearer ${owner.token}` } })
    const reference = (await ownerTx.json()).data[0].reference

    const stranger = await createUser(request)
    await login(page, stranger.email, stranger.password)
    await page.goto(`/transactions/${reference}`)
    await expect(page.getByText('Transaction not found.')).toBeVisible()
})