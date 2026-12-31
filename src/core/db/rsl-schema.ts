import { pgSchema } from "drizzle-orm/pg-core";

/** All RSL tables live in this schema. Module schema files import it from here. */
export const rsl = pgSchema("rsl");
