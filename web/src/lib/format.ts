// "1234.5" -> "RM 1,234.50". Intl does the grouping and decimals for the Malaysian locale.
const rm = new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR' })

export function formatMoney(amount: string): string {
  // Number() is fine here: we only DISPLAY the value, we never calculate with it.
  return rm.format(Number(amount))
}

const dateTime = new Intl.DateTimeFormat('en-MY', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kuala_Lumpur',
})

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}
