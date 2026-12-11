import { expect, test } from '@playwright/test'
import { createUser, login, rm } from './helpers.js'

test('logged out: any page redirects to login', async ({ page }) => {
    await page.goto('/history')
    await expect(page).toHaveURL('/login')
})

test('register: browser checks, API phone check, then straight into the app', async ({ page }) => {
    const id = Date.now().toString(36)
    await page.goto('/register')

    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page.getByText('Enter a valid email')).toBeVisible() // browser-side validation

    await page.getByLabel('Full name').fill('Erin Yap')
    await page.getByLabel('Email').fill(`erin-${id}@test.dompet`)
    await page.getByLabel('Mobile number (optional)').fill('015-123 4567') // passes the browser, rejected by the API
    await page.getByLabel('Password').fill('secret123')
    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page.getByText('must be a valid Malaysian mobile number')).toBeVisible()

    await page.getByLabel('Mobile number (optional)').fill('')
    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page).toHaveURL('/')
    await expect(page.getByText('Hi, Erin')).toBeVisible()
    await expect(page.getByText(rm('0.00'))).toBeVisible()
    await expect(page.getByText("You haven't set a transaction PIN yet")).toBeVisible()
})

test('wrong password shows the API message', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email').fill('alice@dompet.test')
    await page.getByLabel('Password').fill('wrong-pass1')
    await page.getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password')
})

test('expired session: back to login with a message, then back to the same page', async ({ page, request }) => {
    const user = await createUser(request)
    await login(page, user.email, user.password)
    await page.goto('/history?type=TOPUP')
    await expect(page.getByRole('heading', { name: 'Transaction history' })).toBeVisible() // fully loaded

    await page.evaluate(() => sessionStorage.setItem('dompet.accessToken', 'expired.or.garbage'))
    await page.reload()
    await expect(page).toHaveURL('/login')
    await expect(page.getByText('Your session has expired')).toBeVisible()

    await page.getByLabel('Email').fill(user.email)
    await page.getByLabel('Password').fill(user.password)
    await page.getByRole('button', { name: 'Log in' }).click()
    await expect(page).toHaveURL('/history?type=TOPUP') // filters remembered too
})

test('deliberate log out: the next person starts on Home', async ({ page, request }) => {
    const [first, second] = [await createUser(request), await createUser(request)]
    await login(page, first.email, first.password)
    await page.goto('/history')
    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(page).toHaveURL('/login')
    await expect(page.getByText('Your session has expired')).toHaveCount(0)

    await login(page, second.email, second.password) // login() expects to land on "/"
})

test('normal users cannot open admin pages', async ({ page, request }) => {
    const user = await createUser(request)
    await login(page, user.email, user.password)
    await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0)
    await page.goto('/admin/users')
    await expect(page).toHaveURL('/')
})

test('API outage: "Can\'t reach Dompet" instead of logging out, then recovers', async ({ page, request }) => {
    const user = await createUser(request)
    await login(page, user.email, user.password)

    await page.route('**/api/**', (route) => route.fulfill({ status: 502, body: '' }))
    await page.reload()
    await expect(page.getByText("Can't reach Dompet")).toBeVisible()
    expect(await page.evaluate(() => sessionStorage.getItem('dompet.accessToken'))).not.toBeNull()

    await page.unroute('**/api/**')
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByText('Wallet balance')).toBeVisible()
})