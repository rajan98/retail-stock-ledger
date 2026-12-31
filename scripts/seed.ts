// pnpm db:seed: seeds system data (idempotent).
import { config } from "dotenv";
import { logger } from "@/core/logger";
import { runSystemSeed } from "./lib/seed";

config({ path: ".env.local", quiet: true });

const url = process.env.DIRECT_DATABASE_URL;
if (!url) {
  logger.error("DIRECT_DATABASE_URL is not set (.env.local or the environment, see .env.example)");
  process.exit(1);
}

try {
  await runSystemSeed(url);
  logger.info("System seed complete");
} catch (error) {
  logger.error("Seed failed", { error });
  process.exitCode = 1;
}
