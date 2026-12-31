import { uuidv7 } from "uuidv7";

/** New time-ordered UUID v7 primary key. */
export function newId(): string {
  return uuidv7();
}
