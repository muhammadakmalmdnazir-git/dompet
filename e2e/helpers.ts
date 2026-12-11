import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import 'dotenv/config'

export const API = 'http://localhost:3100' // see playwright.config.ts
export const SEED_PASSWORD = process.env.SEED_PASSWORD ?? ''
export const SEED_PIN = process.env.SEED_PIN ?? ''

export interface TestUser {
    name: string
    email: string
    phone: string
    password: string
    pin: string
    token: string
}

// A brand-new user for one test (unique email + phone), created through the API — fast, and no
// test depends on what another test did. Optionally with a PIN and some money.
export async function createUser(
    request: APIRequestContext,
    { name = 'Test User', pin = '481920', balance }: { name?: string; pin?: string | null; balance?: string } = {},
): Promise<TestUser> {
    const id = randomUUID().replace(/-/g, '')
    const email = `e2e-${id.slice(0, 12)}@test.dompet`
    const phone = `+6013${String(parseInt(id.slice(0, 8), 16) % 10_000_000).padStart(7, '0')}`
    const password = 'secret123'

    expect((await request.post(`${API}/auth/register`, { data: { name, email, phone, password } })).status()).toBe(201)
    const login = await request.post(`${API}/auth/login`, { data: { email, password } })
    const token: string = (await login.json()).accessToken
    const headers = { Authorization: `Bearer ${token}` }

    if (pin) expect((await request.post(`${API}/auth/pin`, { headers, data: { pin, password } })).status()).toBe(204)
    if (balance) {
        const res = await request.post(`${API}/wallet/topup`, { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data: { amount: balance } })
        expect(res.status()).toBe(201)
    }
    return { name, email, phone, password, pin: pin ?? '', token }
}

// Money operations straight through the API (to prepare data quickly).
export async function apiPost(request: APIRequestContext, user: TestUser, path: string, data: object) {
    return request.post(`${API}${path}`, {
        headers: { Authorization: `Bearer ${user.token}`, 'Idempotency-Key': randomUUID() },
        data,
    })
}

// Log in through the real login page.
export async function login(page: Page, email: string, password: string) {
    await page.goto('/login')
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Log in' }).click()
    await expect(page).toHaveURL('/')
}

// "RM 1,234.50" in the UI uses a non-breaking space after "RM"; compare text with this.
export const rm = (amount: string) => new RegExp(`RM\\s${amount.replace('.', '\\.')}`)