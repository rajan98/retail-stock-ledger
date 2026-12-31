import "server-only";
import { AppError } from "@/core/errors";

/** Maps a unique-constraint violation (a race past the pre-check) to `CONFLICT`; keys are constraint names. */
export async function onUniqueViolation<T>(messages: Record<string, string>, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    for (let e: unknown = error; typeof e === "object" && e !== null; e = (e as { cause?: unknown }).cause) {
      const { code, constraint_name: constraint } = e as { code?: string; constraint_name?: string };
      if (code === "23505" && constraint && messages[constraint]) {
        throw new AppError("CONFLICT", messages[constraint], { cause: error });
      }
    }
    throw error;
  }
}
