import { existsSync } from "fs";
import path from "path";

// Load a local .env file when there is one. Variables that are already set
// (Replit Secrets, Cloud Run, CI) win over the file.
// This module must be imported before anything that reads process.env.
const envFile = path.resolve(process.cwd(), ".env");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export const isProduction = process.env.NODE_ENV === "production";

const TEST_ACCOUNT_EMAILS = ["donor@test.com", "ngo@test.com", "agent@test.com"];

/**
 * Test accounts have a publicly known password, and older builds created them
 * in production too. They only work there when a demo site asks for them.
 */
export function isBlockedTestAccount(email: string): boolean {
  return (
    process.env.NODE_ENV === "production" &&
    process.env.VITE_SHOW_DEMO_ACCOUNTS !== "true" &&
    TEST_ACCOUNT_EMAILS.includes(email.trim().toLowerCase())
  );
}

/** Replit Auth is only available when the app runs with a Replit client ID. */
export const isReplitAuthConfigured = !!process.env.REPL_ID;

/**
 * Public origin of the app, used for Stripe redirect URLs.
 * The request's Host header is only trusted outside production.
 */
export function getBaseUrl(req: { protocol: string; get(name: string): string | undefined }): string {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/+$/, "");
  }
  const replitDomain = process.env.REPLIT_DOMAINS?.split(",")[0];
  if (replitDomain) {
    return `https://${replitDomain}`;
  }
  if (isProduction) {
    throw new Error("APP_URL must be set in production");
  }
  return `${req.protocol}://${req.get("host")}`;
}
