// OpenNext copies values from these files into the Worker bundle, so a deploy from a folder that has them would
// upload local secrets (including DATABASE_MIGRATOR_URL). Deploy from CI or a clean checkout.
import { existsSync } from "node:fs";

const bundled = [".env", ".env.local", ".env.production", ".env.production.local"].filter((file) => existsSync(file));

if (bundled.length > 0) {
  console.error(`Refusing to deploy: ${bundled.join(", ")} would be bundled into the Worker. Deploy from CI.`);
  process.exit(1);
}
