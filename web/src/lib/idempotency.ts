import { useCallback, useRef } from 'react'

// One Idempotency-Key per ATTEMPT to move money.
//  - Same request sent again (e.g. retry after a network error)  -> SAME key -> the API replays
//    the first result instead of charging twice.
//  - The user changes the amount/recipient, or the request succeeded -> NEW key.
//
// `request` should describe WHAT is being sent (amount, recipient...). Leave out things like the
// PIN: retyping a mistyped PIN is still the same transfer.
export function useIdempotencyKey() {
    const last = useRef<{ fingerprint: string; key: string } | null>(null)

    const keyFor = useCallback((request: unknown): string => {
        const fingerprint = JSON.stringify(request)
        if (last.current?.fingerprint !== fingerprint) {
            last.current = { fingerprint, key: crypto.randomUUID() }
        }
        return last.current.key
    }, [])

    // Call after success, so the next payment (even an identical one) is a new attempt.
    const reset = useCallback(() => {
        last.current = null
    }, [])

    return { keyFor, reset }
}