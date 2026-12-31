import { describe, expect, it } from "vitest";
import { parseEnv } from "@/core/env";

const base = {
  APP_ENV: "local",
  APP_URL: "http://localhost:3000",
  DB_CONNECTION_MODE: "direct",
  DATABASE_URL: "postgres://localhost/test",
  AUTH_SECRET: "a".repeat(32),
  STORAGE_PROVIDER: "none",
  CRON_SECRET: "c".repeat(16),
};

const s3 = {
  S3_ENDPOINT: "https://s3.example.com",
  S3_REGION: "auto",
  S3_ACCESS_KEY_ID: "key",
  S3_SECRET_ACCESS_KEY: "secret",
  S3_BUCKET: "bucket",
};

describe("parseEnv", () => {
  it("applies defaults", () => {
    expect(parseEnv(base)).toMatchObject({
      AUTH_PROVIDER: "better-auth",
      S3_FORCE_PATH_STYLE: true,
      LOG_LEVEL: "info",
    });
  });

  it.each(["direct", "pooled"])("requires DATABASE_URL in %s mode", (mode) => {
    expect(() => parseEnv({ ...base, DB_CONNECTION_MODE: mode, DATABASE_URL: undefined })).toThrow(
      "DATABASE_URL: Required",
    );
  });

  it("does not require DATABASE_URL with hyperdrive", () => {
    expect(() => parseEnv({ ...base, DB_CONNECTION_MODE: "hyperdrive", DATABASE_URL: undefined })).not.toThrow();
  });

  it("requires every S3_* variable when storage is s3", () => {
    expect(() => parseEnv({ ...base, STORAGE_PROVIDER: "s3" })).toThrow(/S3_ENDPOINT.*S3_BUCKET/);
    for (const key of Object.keys(s3)) {
      expect(() => parseEnv({ ...base, ...s3, STORAGE_PROVIDER: "s3", [key]: "" })).toThrow(`${key}: Required`);
    }
    expect(() => parseEnv({ ...base, ...s3, STORAGE_PROVIDER: "s3" })).not.toThrow();
  });

  it("treats empty strings as unset", () => {
    expect(parseEnv({ ...base, LOG_LEVEL: "", S3_ENDPOINT: "" })).toMatchObject({ LOG_LEVEL: "info" });
    expect(() => parseEnv({ ...base, DATABASE_URL: "" })).toThrow("DATABASE_URL");
  });

  it("never includes values in the error message", () => {
    const secrets = {
      APP_ENV: "leak-env",
      APP_URL: "leak-url",
      AUTH_SECRET: "leak-auth",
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
