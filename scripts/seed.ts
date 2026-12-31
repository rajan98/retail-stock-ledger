// pnpm db:seed: seeds system data (idempotent).
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { logger } from "@/core/logger";
import { seedSystem } from "../db/seeds/system";

config({ path: ".env.local", quiet: true });

const url = process.env.DATABASE_MIGRATOR_URL;
if (!url) {
  logger.error("DATABASE_MIGRATOR_URL is not set (.env.local or the environment, see .env.example)");
  process.exit(1);
}

const client = postgres(url, { max: 1, prepare: false });
try {
  await drizzle(client).transaction(seedSystem);
  logger.info("System seed complete");
} catch (error) {
  logger.error("Seed failed", { error });
  process.exitCode = 1;
} finally {
  await client.end();
}
