// A throwaway local Postgres 17 for integration tests (no Docker), bootstrapped like a real one.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import postgres from "postgres";
import type { TestDbConfig } from "./test-db";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("port"))));
    });
  });
}

export async function startEmbeddedDb(): Promise<TestDbConfig & { stop: () => Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), "rsl-test-pg-"));
  const port = await freePort();
  const server = new EmbeddedPostgres({
    databaseDir: dir,
    user: "postgres",
    password: "postgres",
    port,
    persistent: false,
    // Windows would default to WIN1252, which cannot store "₹" or other non-Latin text.
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
  });
  await server.initialise();
  await server.start();

  const owner = postgres(`postgres://postgres:postgres@127.0.0.1:${port}/postgres`, { max: 1, onnotice: () => {} });
  try {
    const bootstrap = readFileSync("db/bootstrap/00_rsl_bootstrap.sql", "utf8")
      .replaceAll("<<MIGRATOR_PASSWORD>>", "rsl_migrator")
      .replaceAll("<<APP_PASSWORD>>", "rsl_app");
    await owner.unsafe(bootstrap);
    await owner.unsafe(readFileSync("db/bootstrap/dev_isolation_fixture.sql", "utf8"));
  } finally {
    await owner.end();
  }

  return {
    appUrl: `postgres://rsl_app:rsl_app@127.0.0.1:${port}/postgres`,
    migratorUrl: `postgres://rsl_migrator:rsl_migrator@127.0.0.1:${port}/postgres`,
    stop: async () => {
      await server.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
