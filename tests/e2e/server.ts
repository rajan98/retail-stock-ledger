// E2E server: a fresh embedded Postgres, a seeded super admin, and `next start` on the built app.
// Started by playwright.config.ts after `next build`; run with `tsx --conditions=react-server`.
import { spawn } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runMigrations } from "../../scripts/lib/migrate";
import { runSystemSeed } from "../../scripts/lib/seed";
import { startEmbeddedDb } from "../integration/embedded-db";
import { E2E_DB_URL_FILE, E2E_PORT, E2E_URL, SUPER_ADMIN } from "./env";

const db = await startEmbeddedDb();
await runMigrations(db.migratorUrl);
await runSystemSeed(db.migratorUrl);
writeFileSync(E2E_DB_URL_FILE, db.appUrl);

const env = {
  APP_ENV: "local",
  NEXT_PUBLIC_SITE_URL: E2E_URL,
  BETTER_AUTH_SECRET: "e2e-only-secret-that-is-long-enough-000",
  DATABASE_URL: db.appUrl,
  DIRECT_DATABASE_URL: db.migratorUrl,
};
Object.assign(process.env, env);

const { getAuth } = await import("../../src/core/auth/provider");
const { getDb } = await import("../../src/core/db");
await getAuth().createUser(getDb(), { ...SUPER_ADMIN, platformRole: "super_admin" });

// Existing variables win over .env.local, so the server never sees the developer database.
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const server = spawn(process.execPath, [next, "start", "--port", String(E2E_PORT)], {
  stdio: "inherit",
  env: { ...process.env, ...env },
});

async function shutdown(code: number) {
  server.kill();
  rmSync(E2E_DB_URL_FILE, { force: true });
  await db.stop();
  process.exit(code);
}
server.on("exit", (code) => void shutdown(code ?? 0));
process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));
