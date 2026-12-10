// Runs before each test file, BEFORE any app code is imported.
// It makes the app use the TEST database instead of the dev database.
import "dotenv/config";

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error("TEST_DATABASE_URL is not set in .env");
if (testUrl === process.env.DATABASE_URL) {
  throw new Error("TEST_DATABASE_URL must be different from DATABASE_URL — tests wipe the database!");
}

process.env.DATABASE_URL = testUrl; // src/config/env.ts reads this
process.env.NODE_ENV = "test";
