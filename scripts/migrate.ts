// pnpm db:migrate: applies pending migrations as rsl_migrator.
import { config } from "dotenv";
import { logger } from "@/core/logger";
import { runMigrations } from "./lib/migrate";

config({ path: ".env.local", quiet: true });

const url = process.env.DATABASE_MIGRATOR_URL;
if (!url) {
  logger.error("DATABASE_MIGRATOR_URL is not set (.env.local or the environment, see .env.example)");
  process.exit(1);
}

try {
  const applied = await runMigrations(url);
  logger.info("Migrations complete", { applied });
} catch (error) {
  logger.error("Migration failed, nothing was applied", { error });
  process.exitCode = 1;
}
