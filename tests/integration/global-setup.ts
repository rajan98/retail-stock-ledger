import { runMigrations } from "../../scripts/lib/migrate";
import { getTestDbConfig } from "./test-db";

/** Runs once before the integration files: guard the test database, then migrate it. */
export default async function setup(): Promise<void> {
  await runMigrations(getTestDbConfig().migratorUrl);
}
