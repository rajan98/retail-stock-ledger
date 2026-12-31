import { uuidv7 } from "uuidv7";
import { z } from "zod";

/** New time-ordered UUID v7 primary key. */
export function newId(): string {
  return uuidv7();
}

/** True for a well-formed uuid, e.g. to check an id from a URL before querying with it. */
export const isId = (value: unknown): value is string => z.uuid().safeParse(value).success;
