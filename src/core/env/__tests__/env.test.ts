import { describe, expect, it } from "vitest";
import { parseEnv } from "@/core/env";

const base = {
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  DATABASE_URL: "postgres://localhost/test",
  BETTER_AUTH_SECRET: "a".repeat(32),
};

const s3 = {
  S3_ENDPOINT: "https://s3.example.com",
  S3_REGION: "auto",
  AWS_ACCESS_KEY_ID: "key",
  AWS_SECRET_ACCESS_KEY: "secret",
};

describe("parseEnv", () => {
  it("needs only the site URL, database URL and auth secret locally", () => {
    expect(parseEnv(base)).toMatchObject({
      APP_ENV: "local",
      AUTH_PROVIDER: "better-auth",
      STORAGE_PROVIDER: "none",
      STORAGE_PRIVATE_BUCKET: "rsl-private",
      LOG_LEVEL: "info",
    });
    expect(() => parseEnv({ ...base, DATABASE_URL: "" })).toThrow("DATABASE_URL");
  });

  it("derives APP_ENV from VERCEL_ENV and requires CRON_SECRET in production", () => {
    expect(parseEnv({ ...base, VERCEL_ENV: "preview" }).APP_ENV).toBe("staging");
    expect(() => parseEnv({ ...base, VERCEL_ENV: "production" })).toThrow("CRON_SECRET: Required");
    expect(parseEnv({ ...base, VERCEL_ENV: "production", CRON_SECRET: "c".repeat(16) }).APP_ENV).toBe("production");
  });

  it("requires the variables of the selected storage provider", () => {
    expect(() => parseEnv({ ...base, STORAGE_PROVIDER: "supabase" })).toThrow(/SUPABASE_URL.*SUPABASE_SECRET_KEY/);
    for (const key of Object.keys(s3)) {
      expect(() => parseEnv({ ...base, ...s3, STORAGE_PROVIDER: "s3", [key]: "" })).toThrow(`${key}: Required`);
    }
    expect(() => parseEnv({ ...base, ...s3, STORAGE_PROVIDER: "s3" })).not.toThrow();
  });

  it("never includes values in the error message", () => {
    const secrets = {
      APP_ENV: "leak-env",
      NEXT_PUBLIC_SITE_URL: "leak-url",
      BETTER_AUTH_SECRET: "leak-auth",
      CRON_SECRET: "leak-cron",
      LOG_LEVEL: "leak-level",
      S3_FORCE_PATH_STYLE: "leak-bool",
    };
    let message = "";
    try {
      parseEnv({ ...base, ...secrets });
    } catch (error) {
      message = (error as Error).message;
    }
    for (const key of Object.keys(secrets)) expect(message).toContain(key);
    expect(message).not.toContain("leak-");
  });
});
