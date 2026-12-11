import type { Transaction } from './types'

// Turn a transaction into the words and symbols a person expects on a statement.

export function transactionTitle(tx: Transaction): string {
  switch (tx.type) {
    case 'TOPUP':
      return 'Top-up'
    case 'TRANSFER':
      return tx.direction === 'DEBIT' ? `To ${tx.counterparty?.name ?? 'someone'}` : `From ${tx.counterparty?.name ?? 'someone'}`
    case 'WITHDRAW':
      return 'Withdrawal'
    case 'REFUND':
      return 'Refund'
  }
}

export const transactionIcon: Record<Transaction['type'], string> = {
  TOPUP: '+',
  TRANSFER: '⇄',
  WITHDRAW: '↗',
  REFUND: '↩',
}

// "+RM 50.00" / "−RM 25.00". Uses a real minus sign (−), which reads better than a hyphen.
export function signedAmount(tx: Transaction, formatted: string): string {
  return `${tx.direction === 'CREDIT' ? '+' : '−'}${formatted}`
}

export const typeLabels: Record<Transaction['type'], string> = {
  TOPUP: 'Top-ups',
  TRANSFER: 'Transfers',
  WITHDRAW: 'Withdrawals',
  REFUND: 'Refunds',
}
