import "server-only";
import { z } from "zod";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

const envSchema = z
  .object({
    APP_ENV: z.enum(["local", "staging", "production"]),
    NEXT_PUBLIC_SITE_URL: z.url(),
    DATABASE_URL: z.string(),
    BETTER_AUTH_SECRET: z.string().min(32),
    AUTH_PROVIDER: z.enum(["better-auth"]).default("better-auth"),
    STORAGE_PROVIDER: z.enum(["none", "supabase", "s3", "memory"]).default("none"),
    STORAGE_PRIVATE_BUCKET: z.string().default("rsl-private"),
    SUPABASE_URL: z.url().optional(),
    SUPABASE_SECRET_KEY: z.string().optional(),
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().optional(),
    AWS_ACCESS_KEY_ID: z.string().optional(),
    AWS_SECRET_ACCESS_KEY: z.string().optional(),
    S3_FORCE_PATH_STYLE: bool.default(true),
    CRON_SECRET: z.string().min(16).optional(),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  })
  .superRefine((env, ctx) => {
    const required: (keyof typeof env)[] = [];
    if (env.APP_ENV === "production") required.push("CRON_SECRET");
    if (env.STORAGE_PROVIDER === "supabase") required.push("SUPABASE_URL", "SUPABASE_SECRET_KEY");
    if (env.STORAGE_PROVIDER === "s3") {
      required.push("S3_ENDPOINT", "S3_REGION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY");
    }
    for (const key of required) {
      if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: "Required" });
    }
  });

export type Env = z.infer<typeof envSchema>;

// Vercel sets VERCEL_ENV, so a deployment needs no APP_ENV of its own.
const VERCEL_APP_ENV: Record<string, string> = { production: "production", preview: "staging" };

/** Validates raw environment variables. Empty strings count as unset. Error messages never include values. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const present = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ""));
  present.APP_ENV ??= VERCEL_APP_ENV[present.VERCEL_ENV ?? ""] ?? "local";
  const result = envSchema.safeParse(present);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${problems}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Validated environment, parsed on first use so that builds do not need runtime variables. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
