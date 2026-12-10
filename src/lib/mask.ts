// "+60123456789" -> "+6012***6789": enough for the sender to recognise the person,
// not enough to harvest someone's full number from a transaction history.
export function maskPhone(phone: string | null): string | null {
    if (!phone) return null;
    return `${phone.slice(0, 5)}***${phone.slice(-4)}`;
}


// "1234567890" -> "****7890": the usual way banks show an account number.
export function maskAccount(accountNumber: string): string {
    return `****${accountNumber.slice(-4)}`;
}