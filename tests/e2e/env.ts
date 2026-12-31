// Credentials of the throwaway E2E environment (tests/e2e/server.ts). Never used anywhere else.
import { tmpdir } from "node:os";
import { join } from "node:path";

export const E2E_PORT = 3200;
/** The server writes the app connection URL of its embedded database here, for fixtures no screen can create. */
export const E2E_DB_URL_FILE = join(tmpdir(), `rsl-e2e-db-url-${E2E_PORT}`);
export const E2E_URL = `http://localhost:${E2E_PORT}`;
export const SUPER_ADMIN = { email: "platform@e2e.test", password: "e2e-platform-password", name: "Platform Admin" };
