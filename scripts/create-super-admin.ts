// pnpm rsl:create-super-admin [--email x] [--name y]: creates the platform super admin or resets its password.
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { config } from "dotenv";
import { z } from "zod";
import { emailSchema, passwordSchema } from "@/core/auth/password";
import { logger } from "@/core/logger";
import { DEFAULT_SUPER_ADMIN_NAME, upsertSuperAdmin } from "./lib/super-admin";

config({ path: ".env.local", quiet: true });

async function prompt(question: string): Promise<string> {
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await readline.question(question)).trim();
  } finally {
    readline.close();
  }
}

/** Reads a line without echoing it. */
function promptHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          finish();
          return resolve(value);
        }
        if (char === "\u0003") {
          finish();
          return reject(new Error("Cancelled"));
        }
        if (char === "\b" || char === "\u007f") value = value.slice(0, -1);
        else if (char >= " ") value += char;
      }
    };
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.on("data", onData);
    stdin.resume();
  });
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    options: { email: { type: "string" }, name: { type: "string" } },
  });
  const interactive = Boolean(process.stdin.isTTY);

  let email = values.email || process.env.ADMIN_EMAIL;
  if (!email) {
    if (!interactive) throw new Error("Pass --email or set ADMIN_EMAIL");
    email = await prompt("Email: ");
  }
  email = emailSchema.parse(email);

  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    if (!interactive) throw new Error("Set ADMIN_PASSWORD (there is no terminal to prompt on)");
    password = await promptHidden("Password: ");
  }
  password = passwordSchema.parse(password);

  let name = values.name;
  if (!name && interactive) {
    name = await prompt(`Name (Enter keeps the current one, or "${DEFAULT_SUPER_ADMIN_NAME}" for a new user): `);
  }

  const { created } = await upsertSuperAdmin({ email, password, name });
  logger.info(created ? "Super admin created" : "User is super admin and the password was reset", { email });
}

try {
  await main();
  // The shared database pool stays open otherwise.
  process.exit(0);
} catch (error) {
  if (error instanceof z.ZodError) logger.error(error.issues.map((issue) => issue.message).join("; "));
  else logger.error("Could not create the super admin", { error });
  process.exit(1);
}
