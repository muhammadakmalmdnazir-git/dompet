import { randomUUID } from "node:crypto";

// A FAKE payment gateway (in real life: FPX via Billplz/iPay88, or Stripe for cards).
// It's an external system: slow, can decline, and lives OUTSIDE our database transaction.

export type PaymentMethod = "FPX" | "CARD";

export type GatewayResult =
    | { approved: true; gatewayRef: string }
    | { approved: false; declineReason: string };

// Test trigger (like Stripe's test card numbers): an amount of exactly RM13.13 is always declined.
export const DECLINE_TEST_AMOUNT = "13.13";

export async function chargePayment(amount: string, _method: PaymentMethod): Promise<GatewayResult> {
    await new Promise((resolve) => setTimeout(resolve, 300)); // simulate network latency

    if (amount === DECLINE_TEST_AMOUNT) {
        return { approved: false, declineReason: "Payment declined by bank" };
    }
    return { approved: true, gatewayRef: `GW-${randomUUID()}` };
}