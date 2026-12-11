import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { AuthProvider } from '../auth/AuthProvider'

// Renders some routes the way the real app does (TanStack Query + auth + router),
// but with an in-memory router so the test controls the URL.
export function renderRoutes(routes: RouteObject[], { url = '/', state }: { url?: string; state?: unknown } = {}) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } }, // fail fast in tests
    })
    const router = createMemoryRouter(routes, { initialEntries: [{ pathname: url, state }] })
    render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider>
                <RouterProvider router={router} />
            </AuthProvider>
        </QueryClientProvider>,
    )
    return { router, user: userEvent.setup() }
}