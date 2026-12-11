import { describe, expect, it } from 'vitest'
import { amountField, pinField } from './money-schema'

describe('amountField(1, 5000)', () => {
    const amount = amountField(1, 5000)

    it.each(['1', '50', '50.5', '50.50', '5000', ' 20 '])('accepts %j', (value) => {
        expect(amount.safeParse(value).success).toBe(true)
    })

    it.each([
        ['empty', ''],
        ['3 decimals', '10.123'],
        ['a float artefact', String(0.1 + 0.2)], // "0.30000000000000004"
        ['negative', '-5'],
        ['below the minimum', '0.99'],
        ['above the maximum', '5000.01'],
        ['letters', 'abc'],
        ['scientific notation', '1e3'],
    ])('rejects %s', (_label, value) => {
        expect(amount.safeParse(value).success).toBe(false)
    })

    it('keeps the amount as a string (never a float)', () => {
        expect(amount.parse('50.10')).toBe('50.10')
    })
})

describe('pinField', () => {
    it('needs exactly 6 digits', () => {
        expect(pinField.safeParse('481920').success).toBe(true)
        expect(pinField.safeParse('48192').success).toBe(false)
        expect(pinField.safeParse('48192a').success).toBe(false)
    })
})