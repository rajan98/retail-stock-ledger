import { sql } from "drizzle-orm";

import { getDb } from "@/core/db";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";

import packageJson from "../../../../package.json";

export const dynamic = "force-dynamic";

/** Public health check (docs/spec/10-deployment-and-environments.md §5). Error details are only logged. */
export async function GET(): Promise<Response> {
  let env = "unknown";
  let ok = false;
  try {
    env = getEnv().APP_ENV;
    await getDb().execute(sql`select 1`);
    ok = true;
  } catch (error) {
    logger.error("Health check failed", { error });
  }
  return Response.json(
    { ok, version: packageJson.version, env },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
