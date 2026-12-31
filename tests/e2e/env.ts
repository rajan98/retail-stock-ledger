// Credentials of the throwaway E2E environment (tests/e2e/server.ts). Never used anywhere else.
export const E2E_PORT = 3200;
export const E2E_URL = `http://localhost:${E2E_PORT}`;
export const SUPER_ADMIN = { email: "platform@e2e.test", password: "e2e-platform-password", name: "Platform Admin" };
