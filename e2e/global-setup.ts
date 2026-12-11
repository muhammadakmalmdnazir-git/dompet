// Runs once before all e2e tests: bring the TEST database to a known state.
//   1. apply migrations   2. empty every table   3. load the seed data (admin, alice, bob, carol)
import { execSync } from 'node:child_process'
import 'dotenv/config'

export default function globalSetup(): void {
    const env = { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL, NODE_ENV: 'test' }
    const run = (command: string) => execSync(command, { env, stdio: 'pipe' })

    run('npx prisma migrate deploy')
    run('npx tsx e2e/reset-db.ts')
    run('npx tsx prisma/seed.ts')
}