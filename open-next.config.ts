import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Tenant pages are dynamic and use no ISR or fetch cache (docs/spec/03-architecture.md §7),
// so no incremental cache, tag cache or queue bindings are configured.
export default defineCloudflareConfig();
