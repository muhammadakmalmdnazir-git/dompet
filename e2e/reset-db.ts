// Empties the TEST database (keeps the SYSTEM wallet from the migration, at 0.00).
// Run by global-setup.ts with DATABASE_URL pointing at the test database.
import { prisma } from '../src/db.js'
import { SYSTEM_WALLET_ID } from '../src/lib/constants.js'

if (process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL) {
    throw new Error('reset-db refuses to run: DATABASE_URL is not the test database')
}

await prisma.$executeRawUnsafe('TRUNCATE ledger_entries, transactions, audit_logs RESTART IDENTITY')
await prisma.wallet.deleteMany({ where: { kind: 'USER' } })
await prisma.user.deleteMany()
await prisma.wallet.update({ where: { id: SYSTEM_WALLET_ID }, data: { balance: 0 } })
await prisma.$disconnect()