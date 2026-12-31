// Points every integration test (including services that call getDb()) at the test database only.
import { inject } from "vitest";

const db = inject("testDb");

Object.assign(process.env, {
  APP_ENV: "local",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "integration-test-secret-not-used-elsewhere",
  DATABASE_URL: db.appUrl,
  DIRECT_DATABASE_URL: db.migratorUrl,
  DATABASE_URL_TEST: db.appUrl,
  DIRECT_DATABASE_URL_TEST: db.migratorUrl,
});
