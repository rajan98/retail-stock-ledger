const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 } as const;

export type LogLevel = keyof typeof LEVELS;
export type LogFields = Record<string, unknown>;

// Read on every call instead of getEnv(): logging must work even when the environment is invalid.
function minimumLevel(): number {
  const configured = typeof process === "undefined" ? undefined : process.env.LOG_LEVEL;
  return configured && Object.hasOwn(LEVELS, configured) ? LEVELS[configured as LogLevel] : LEVELS.info;
}

// Drizzle's query errors append the bound values, which can include password hashes or PINs.
function redact(text: string | undefined): string | undefined {
  // Values may span lines, so cut up to the first stack frame or the end.
  return text?.replace(/\nparams:[\s\S]*?(?=\n\s+at |$)/g, "\nparams: [redacted]");
}

/** JSON.stringify that handles Error values, bigint and circular references. */
function stringify(entry: LogFields): string {
  // Path from the root to the current object; `source` is the original value before Error conversion.
  const ancestors: { holder: unknown; source: unknown }[] = [];
  return JSON.stringify(entry, function (this: unknown, _key: string, value: unknown) {
    if (typeof value === "bigint") return value.toString();
    if (typeof value !== "object" || value === null) return value;
    while (ancestors.length > 0 && ancestors[ancestors.length - 1]!.holder !== this) ancestors.pop();
    if (ancestors.some((a) => a.source === value || a.holder === value)) return "[Circular]";
    const holder =
      value instanceof Error
        ? { name: value.name, message: redact(value.message), stack: redact(value.stack), cause: value.cause }
        : value;
    ancestors.push({ holder, source: value });
    return holder;
  });
}

function write(level: LogLevel, msg: string, fields?: LogFields): void {
  try {
    if (LEVELS[level] < minimumLevel()) return;
    let line: string;
    try {
      // level and msg are assigned twice: first for key order, last so that fields cannot overwrite them.
      line = stringify(Object.assign({ level, msg }, fields, { level, msg }));
    } catch {
      line = JSON.stringify({ level, msg, logError: "Fields could not be serialized" });
    }
    console[level](line);
  } catch {
    // Logging must never break the caller.
  }
}

/** Structured logger: one JSON line per call, filtered by `LOG_LEVEL` (default `info`). */
export const logger = {
  debug: (msg: string, fields?: LogFields) => write("debug", msg, fields),
  info: (msg: string, fields?: LogFields) => write("info", msg, fields),
  warn: (msg: string, fields?: LogFields) => write("warn", msg, fields),
  error: (msg: string, fields?: LogFields) => write("error", msg, fields),
};
