import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useIdempotencyKey } from './idempotency'

describe('useIdempotencyKey', () => {
    const request = { amount: '50.00', paymentMethod: 'FPX' }

    it('gives the SAME key for the same request (safe retry)', () => {
        const { result } = renderHook(() => useIdempotencyKey())
        expect(result.current.keyFor(request)).toBe(result.current.keyFor({ ...request }))
    })

    it('gives a NEW key when the request changes', () => {
        const { result } = renderHook(() => useIdempotencyKey())
        const first = result.current.keyFor(request)
        expect(result.current.keyFor({ ...request, amount: '60.00' })).not.toBe(first)
    })

    it('gives a NEW key after reset() (the next payment is a new attempt)', () => {
        const { result } = renderHook(() => useIdempotencyKey())
        const first = result.current.keyFor(request)
        result.current.reset()
        expect(result.current.keyFor(request)).not.toBe(first)
    })

    it('keeps the same functions between renders', () => {
        const { result, rerender } = renderHook(() => useIdempotencyKey())
        const { keyFor, reset } = result.current
        rerender()
        expect(result.current.keyFor).toBe(keyFor)
        expect(result.current.reset).toBe(reset)
    })
})