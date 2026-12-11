// Runs before every test file.
import '@testing-library/jest-dom/vitest' // adds matchers like expect(el).toBeInTheDocument()
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { server } from './server'

// MSW: intercept every fetch() and answer with the fake API handlers each test sets up.
// onUnhandledFrame: 'error' -> a test fails loudly if the app calls an endpoint we didn't mock.
// (MSW 3 name; MSW 2 called it onUnhandledRequest.)
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
    cleanup() // unmount whatever the test rendered
    server.resetHandlers() // drop handlers added by that test
    sessionStorage.clear() // no login token leaks into the next test
})
afterAll(() => server.close())