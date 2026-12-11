import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { useUrlFilters } from './url-filters'

// Run the hook inside a real (in-memory) router, and expose the router to read the URL.
function setup(url = '/history') {
    let router!: ReturnType<typeof createMemoryRouter>
    const wrapper = ({ children }: { children: ReactNode }) => {
        router ??= createMemoryRouter([{ path: '*', element: children }], { initialEntries: [url] })
        return <RouterProvider router={router} />
    }
    const hook = renderHook(() => useUrlFilters(['type', 'from', 'to']), { wrapper })
    return { hook, search: () => router.state.location.search }
}

describe('useUrlFilters', () => {
    it('reads filters and page from the URL', () => {
        const { hook } = setup('/history?type=TRANSFER&page=3')
        expect(hook.result.current.values).toEqual({ type: 'TRANSFER', from: '', to: '' })
        expect(hook.result.current.page).toBe(3)
        expect(hook.result.current.hasFilters).toBe(true)
    })

    it('changing a filter goes back to page 1', async () => {
        const { hook, search } = setup('/history?page=3')
        await act(async () => hook.result.current.setFilter('type', 'TOPUP'))
        expect(search()).toBe('?type=TOPUP')
    })

    // Regression test for the "stale closure" bug: two changes before React re-renders.
    it('two quick changes in a row BOTH stick', async () => {
        const { hook, search } = setup('/history?type=TRANSFER')
        await act(async () => {
            const filters = hook.result.current // the same (soon stale) object for all three calls
            filters.setFilter('type', '')
            filters.setFilter('from', '2020-01-01')
            filters.setFilter('to', '2020-12-31')
        })
        expect(search()).toBe('?from=2020-01-01&to=2020-12-31')
    })

    it('clear() removes every filter and the page', async () => {
        const { hook, search } = setup('/history?type=TOPUP&from=2026-01-01&page=2')
        await act(async () => hook.result.current.clear())
        expect(search()).toBe('')
    })
})