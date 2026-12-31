// OpenNext copies values from .env files (including development and test ones) into the Worker bundle, so a deploy
// from a folder that has them would upload local secrets (including DATABASE_MIGRATOR_URL). Deploy from CI.
import { readdirSync } from "node:fs";
import { bundledEnvFiles } from "./lib/env-files";

const bundled = bundledEnvFiles(readdirSync(process.cwd()));

if (bundled.length > 0) {
  console.error(`Refusing to deploy: ${bundled.join(", ")} would be bundled into the Worker. Deploy from CI.`);
  process.exit(1);
}
