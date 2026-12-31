import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local", quiet: true });

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/core/db/schema.ts",
  out: "./db/migrations",
  schemaFilter: ["rsl"],
  tablesFilter: ["rsl_*"],
  migrations: { schema: "rsl", table: "rsl_drizzle_migrations" },
  dbCredentials: { url: process.env.DATABASE_MIGRATOR_URL ?? "" },
});
