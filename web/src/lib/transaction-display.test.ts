import { describe, expect, it } from 'vitest'
import { signedAmount, transactionTitle } from './transaction-display'
import type { Transaction } from './types'

const base: Transaction = {
    reference: 'DMP-20261211-AAAAAAAA',
    type: 'TRANSFER',
    status: 'SUCCESS',
    direction: 'DEBIT',
    amount: '25.00',
    currency: 'MYR',
    description: null,
    balanceAfter: '75.00',
    counterparty: { name: 'Bob Kumar', phone: '+6017***0003' },
    relatedReference: null,
    createdAt: '2026-12-11T02:00:00.000Z',
}

describe('transactionTitle', () => {
    it('names the other person from the viewer’s side', () => {
        expect(transactionTitle(base)).toBe('To Bob Kumar')
        expect(transactionTitle({ ...base, direction: 'CREDIT', counterparty: { name: 'Alice Tan', phone: null } })).toBe('From Alice Tan')
    })

    it.each([
        ['TOPUP', 'Top-up'],
        ['WITHDRAW', 'Withdrawal'],
        ['REFUND', 'Refund'],
    ] as const)('%s -> %s', (type, title) => {
        expect(transactionTitle({ ...base, type, counterparty: null })).toBe(title)
    })
})

describe('signedAmount', () => {
    it('uses + for money in and a real minus sign (−) for money out', () => {
        expect(signedAmount({ ...base, direction: 'CREDIT' }, 'RM 25.00')).toBe('+RM 25.00')
        expect(signedAmount(base, 'RM 25.00')).toBe('−RM 25.00')
    })
})