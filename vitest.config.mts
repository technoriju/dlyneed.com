import "dotenv/config";
import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests create, modify and delete rows, so they must never run against the dev database.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error(
    "Set TEST_DATABASE_URL to a separate database, then run `npm run test:db` (see .env.example)."
  );
}
if (testDatabaseUrl === process.env.DATABASE_URL) {
  throw new Error("TEST_DATABASE_URL must point to a different database than DATABASE_URL.");
}

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    env: { DATABASE_URL: testDatabaseUrl },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./"),
      "server-only": path.resolve(import.meta.dirname, "./test/mocks/server-only.ts"),
    },
  },
});
