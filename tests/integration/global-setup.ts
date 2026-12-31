import { config } from "dotenv";
import type { TestProject } from "vitest/node";
import { runMigrations } from "../../scripts/lib/migrate";
import { runSystemSeed } from "../../scripts/lib/seed";
import { startEmbeddedDb } from "./embedded-db";
import { readExternalTestDb, type TestDbConfig } from "./test-db";

declare module "vitest" {
  export interface ProvidedContext {
    testDb: TestDbConfig;
  }
}

/** Runs once before the integration files: pick the test database and migrate it. */
export default async function setup(project: TestProject) {
  const fileEnv: Record<string, string> = {};
  config({ path: ".env.local", quiet: true, processEnv: fileEnv });
  const external = readExternalTestDb({ ...fileEnv, ...process.env });
  const db = external ?? (await startEmbeddedDb());
  const stop = "stop" in db ? (db.stop as () => Promise<void>) : undefined;

  try {
    await runMigrations(db.migratorUrl);
    await runSystemSeed(db.migratorUrl);
  } catch (error) {
    await stop?.();
    throw error;
  }
  project.provide("testDb", { appUrl: db.appUrl, migratorUrl: db.migratorUrl });
  return stop;
}
