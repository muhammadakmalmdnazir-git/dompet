import { randomUUID } from "node:crypto";

// A FAKE bank payout service (in real life: DuitNow/IBG transfer via a payment provider).
// Like the payment gateway, it's external: slow, can reject, and lives OUTSIDE our DB transactions.

export const BANKS = {
  MBB: "Maybank",
  CIMB: "CIMB Bank",
  PBB: "Public Bank",
  RHB: "RHB Bank",
  HLB: "Hong Leong Bank",
  AMB: "AmBank",
  BIMB: "Bank Islam",
  BSN: "BSN",
} as const;

export type BankCode = keyof typeof BANKS; // "MBB" | "CIMB" | ...

export interface BankAccount {
  bankCode: BankCode;
  accountNumber: string;
  accountName: string;
}

export type PayoutResult = { paid: true; payoutRef: string } | { paid: false; reason: string };

// Test trigger: account number 0000000000 never exists at any bank.
export const REJECT_TEST_ACCOUNT = "0000000000";

export async function sendPayout(_amount: string, account: BankAccount): Promise<PayoutResult> {
  await new Promise((resolve) => setTimeout(resolve, 300)); // simulate network latency

  if (account.accountNumber === REJECT_TEST_ACCOUNT) {
    return { paid: false, reason: "Bank account not found" };
  }
  return { paid: true, payoutRef: `PO-${randomUUID()}` };
}
