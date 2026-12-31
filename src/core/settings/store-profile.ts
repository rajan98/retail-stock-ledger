// Store presentation presets (spec 11 §4). P01-T06 defines the allowed override keys and the resolver.
import { z } from "zod";

export const STORE_PROFILES = ["general", "hardware", "paint", "electronics", "custom"] as const;
export type StoreProfile = (typeof STORE_PROFILES)[number];

export const storeProfileOverridesSchema = z.strictObject({
  hiddenColumns: z.array(z.string()).optional(),
  fieldLabels: z.record(z.string(), z.string().max(40)).optional(),
  dashboardCards: z.array(z.string()).optional(),
});
export type StoreProfileOverrides = z.infer<typeof storeProfileOverridesSchema>;
