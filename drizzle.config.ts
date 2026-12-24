import { existsSync } from "fs";
import { defineConfig } from "drizzle-kit";

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

// The production database is never picked implicitly: pass it as DATABASE_URL.
const url = process.env.DATABASE_URL || process.env.CLOUD_SQL_DATABASE_URL_DEV;

if (!url) {
  throw new Error("DATABASE_URL or CLOUD_SQL_DATABASE_URL_DEV must be set");
}

export default defineConfig({
  out: "./migrations",
  schema: "./shared/schema.ts",
  dialect: "postgresql",
  dbCredentials: {
    url,
  },
});
