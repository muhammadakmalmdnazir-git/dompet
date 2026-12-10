// Runs ONCE before the whole test run: bring the test database's schema up to date.
// db_test keeps its data in RAM (tmpfs), so after every `docker compose up` it starts empty.
import { execSync } from "node:child_process";
import "dotenv/config";

export default function globalSetup(): void {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) throw new Error("TEST_DATABASE_URL is not set in .env");

  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: testUrl }, // only for this command
    stdio: "pipe", // keep test output clean; errors are still thrown
  });
}
