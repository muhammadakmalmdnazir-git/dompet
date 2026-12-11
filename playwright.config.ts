// End-to-end tests: a real browser (Chromium) clicking through the real web app,
// which talks to the real API and the TEST database.
//   npm run e2e         run everything (starts the API + web app for you)
//   npm run e2e:ui      the interactive Playwright UI (great for watching / debugging)
import { defineConfig, devices } from '@playwright/test'
import 'dotenv/config'

const testDb = process.env.TEST_DATABASE_URL
if (!testDb) throw new Error('TEST_DATABASE_URL is not set (see .env.example)')
if (testDb === process.env.DATABASE_URL) throw new Error('TEST_DATABASE_URL must differ from DATABASE_URL — e2e wipes the database!')

// Own ports, so e2e can run while `npm run dev:all` (3000 / 5173) is also running.
export const API_PORT = 3100
export const WEB_PORT = 5180
const CI = Boolean(process.env.CI)

export default defineConfig({
    testDir: './e2e',
    // All tests share one database, so run them one at a time, in order.
    fullyParallel: false,
    workers: 1,
    forbidOnly: CI, // a forgotten test.only() fails CI instead of silently skipping everything else
    reporter: CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
    globalSetup: './e2e/global-setup.ts',
    use: {
        baseURL: `http://localhost:${WEB_PORT}`,
        trace: 'retain-on-failure', // a step-by-step recording of any failing test (open with: npx playwright show-trace)
        screenshot: 'only-on-failure',
    },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

    // Playwright starts these before the tests and stops them afterwards.
    webServer: [
        {
            name: 'api',
            command: 'node --import tsx src/server.ts',
            url: `http://localhost:${API_PORT}/health`,
            env: { DATABASE_URL: testDb, PORT: String(API_PORT), NODE_ENV: 'test' },
            reuseExistingServer: !CI,
            timeout: 60_000,
        },
        {
            name: 'web',
            command: `npm --prefix web run dev -- --port ${WEB_PORT} --strictPort`,
            url: `http://localhost:${WEB_PORT}`,
            env: { API_URL: `http://localhost:${API_PORT}` },
            reuseExistingServer: !CI,
            timeout: 60_000,
        },
    ],
})