import { expect, test } from '@playwright/test'
import { createUser, login, SEED_PASSWORD } from './helpers.js'

test.beforeEach(async ({ page }) => {
    await login(page, 'admin@dompet.test', SEED_PASSWORD)
})

test('overview: books balanced and the key numbers', async ({ page }) => {
    await page.getByRole('link', { name: 'Admin', exact: true }).click()
    await expect(page.getByText('✓ Books balanced')).toBeVisible()
    await expect(page.getByText('Money held for users')).toBeVisible()
    await expect(page.getByText("Today's successful volume")).toBeVisible()
})

test('freeze with a reason -> the user is locked out -> audited -> unfreeze', async ({ page, browser, request }) => {
    const target = await createUser(request, { name: 'Ivan Tan' })
    await page.goto('/admin/users')

    await page.getByLabel('Search', { exact: true }).fill(target.email)
    await expect(page).toHaveURL(/search=/) // debounced into the URL
    const row = page.locator('tbody tr', { hasText: target.email })
    await expect(row).toHaveCount(1)

    await row.getByRole('button', { name: 'Freeze' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Freeze account' })).toBeDisabled() // reason required
    await dialog.getByLabel('Reason (saved in the audit log)').fill('Suspicious activity reported')
    await dialog.getByRole('button', { name: 'Freeze account' }).click()
    await expect(dialog).toBeHidden()
    await expect(row.getByText('Frozen')).toBeVisible()

    // The frozen user, in a separate browser session, can't log in.
    const other = await (await browser.newContext()).newPage()
    await other.goto('/login')
    await other.getByLabel('Email').fill(target.email)
    await other.getByLabel('Password').fill(target.password)
    await other.getByRole('button', { name: 'Log in' }).click()
    await expect(other.getByText('Account is frozen')).toBeVisible()

    await page.getByRole('link', { name: 'Audit log' }).click()
    await page.getByLabel('Action', { exact: true }).selectOption('admin.user_frozen')
    await expect(page.locator('tbody tr').first()).toContainText('reason: Suspicious activity reported')

    await page.goto(`/admin/users?search=${encodeURIComponent(target.email)}`)
    await row.getByRole('button', { name: 'Unfreeze' }).click()
    await dialog.getByLabel('Reason (saved in the audit log)').fill('Verified with customer')
    await dialog.getByRole('button', { name: 'Unfreeze account' }).click()
    await expect(row.getByText('Active')).toBeVisible()
})

test('admins and yourself have no Freeze button', async ({ page }) => {
    await page.goto('/admin/users?role=ADMIN')
    const row = page.locator('tbody tr', { hasText: 'admin@dompet.test' })
    await expect(row).toHaveCount(1)
    await expect(row.getByRole('button')).toHaveCount(0)
})

test('transactions: filter by type and find by reference', async ({ page }) => {
    await page.goto('/admin/transactions')
    await page.getByLabel('Type', { exact: true }).selectOption('TRANSFER')
    const seeded = page.locator('tbody tr', { hasText: 'Alice Tan → Bob Kumar' })
    await expect(seeded).toHaveCount(1)
    const reference = (await seeded.locator('td').nth(1).innerText()).split('\n')[0]!.trim()

    // Wait for each URL change before checking the table: right after a click the OLD rows are
    // still on screen for a moment, so counting too early can pass/fail on stale data.
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page).toHaveURL('/admin/transactions')
    await page.getByLabel('Search', { exact: true }).fill(reference.toLowerCase())
    await expect(page).toHaveURL(/search=/)
    const rows = page.locator('tbody tr')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText(reference)
})