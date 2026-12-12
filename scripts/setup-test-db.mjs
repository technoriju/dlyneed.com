// Syncs the test database schema with prisma/schema.prisma and seeds it.
// Non-destructive: `db push` adds tables/columns and the seed upserts rows.
// Usage: npm run test:db  (reads TEST_DATABASE_URL from .env)
import "dotenv/config";
import { execSync } from "node:child_process";

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) {
  console.error("TEST_DATABASE_URL is not set. Add it to .env (see .env.example).");
  process.exit(1);
}
if (testUrl === process.env.DATABASE_URL) {
  console.error("TEST_DATABASE_URL must point to a different database than DATABASE_URL.");
  process.exit(1);
}

const env = { ...process.env, DATABASE_URL: testUrl };
execSync("npx prisma db push", { stdio: "inherit", env });
execSync("npx tsx prisma/seed.ts", { stdio: "inherit", env });
