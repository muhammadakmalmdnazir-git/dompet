import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router'

// Filters + page number kept in the URL (?type=TRANSFER&from=2026-12-01&page=2), so Back,
// refresh and bookmarks all work. Used by every list with filters.
//
//   const { values, page, setFilter, setPage, clear, hasFilters } = useUrlFilters(['type', 'from', 'to'])
export function useUrlFilters<K extends string>(keys: readonly K[]) {
    const [params, setParams] = useSearchParams()

    // Quick changes (pick "From", then "To") can happen before the router has finished updating
    // the URL. If each change started from `params`, the second would start from the OLD URL and
    // wipe out the first ("stale closure"). So we keep the latest URL we asked for in a ref, and
    // build every change on top of it.
    const latest = useRef(params)
    const pending = useRef<string | null>(null) // the URL we asked for and the router hasn't reached yet

    useEffect(() => {
        // Take the router's URL once it has caught up with our last request (or when it changed
        // for another reason, e.g. the Back button) — but never an in-between URL.
        if (pending.current === null || pending.current === params.toString()) {
            pending.current = null
            latest.current = params
        }
    }, [params])

    function update(change: (next: URLSearchParams) => void) {
        const next = new URLSearchParams(latest.current)
        change(next)
        latest.current = next
        pending.current = next.toString()
        setParams(next)
    }

    const values = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? ''])) as Record<K, string>
    const page = Math.max(1, Number(params.get('page')) || 1)

    return {
        values, // every filter as a string ('' = not set)
        page,
        hasFilters: keys.some((k) => params.get(k)),
        // Any filter change goes back to page 1 (page 3 of the old results may not exist).
        setFilter(key: K, value: string) {
            update((next) => {
                if (value) next.set(key, value)
                else next.delete(key)
                next.delete('page')
            })
        },
        setPage(n: number) {
            update((next) => {
                if (n === 1) next.delete('page')
                else next.set('page', String(n))
            })
        },
        clear() {
            update((next) => [...keys, 'page'].forEach((k) => next.delete(k)))
        },
    }
}