import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Import boundaries from docs/spec/08-testing-and-quality.md §4 and docs/spec/03-architecture.md §2.
const sources = "**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}";
const moduleNames =
  "tenancy|platform-admin|catalog|inventory|parties|purchasing|sales|cash|analytics|media|data-import";

const noSupabase = {
  regex: "^@supabase/",
  message: "Vendor SDKs are not allowed (AGENTS.md golden rule 1). Use an adapter in src/core.",
};
const noBetterAuth = {
  regex: "^(better-auth($|/)|@better-auth/)",
  message: "better-auth may only be imported in src/core/auth/better-auth. Use the AuthProvider.",
};
// Actions ('use server'), validators and types are client-safe entry points besides index.
const PUBLIC_FILES = "index$|types$|([a-z-]+-)?validators$|([a-z-]+-)?actions$";
const noDeepModuleImports = {
  regex: `^(@/|\\.{1,2}/)(.*/)?modules/[^/]+/(?!${PUBLIC_FILES})`,
  message: "Import other modules only from @/modules/<module>, or its client-safe actions/validators/types.",
};
const noRelativeCrossModule = {
  regex: `^(\\.\\./)+(${moduleNames})/(?!${PUBLIC_FILES})`,
  message: "Import other modules only from @/modules/<module>, or its client-safe actions/validators/types.",
};
// Seeds write through module tables.
const seedImports = {
  regex: "^(@/|(\\.\\./)+)modules/[^/]+/(?!schema$|types$)",
  message: "Seeds may import only modules/<module>/schema and types.",
};
const noModulesInCore = {
  regex: "^(@/|\\.{1,2}/)(.*/)?modules($|/)",
  message: "src/core must not import from modules.",
};
const onlyModuleSchemasInBarrel = {
  regex: "^(@/|\\.{1,2}/)(.*/)?modules(?!/[^/]+/schema$)($|/)",
  message: "The schema barrel may import only modules/<module>/schema files.",
};
// Schema files import other modules' schema.ts directly: index.ts pulls in server-only code drizzle-kit cannot load.
const onlyModuleSchemasFromSchema = {
  regex: `^(@/modules/|(\\.\\./)+)(${moduleNames})($|/(?!schema$))`,
  message: "Schema files may import other modules only from @/modules/<module>/schema.",
};
const noNext = {
  regex: "^next($|/)",
  message: "Services and queries must not import next/*. Keep Next.js code in actions.ts or routes.",
};

// A later block replaces (does not merge) `no-restricted-imports`, so each one lists all its patterns.
const restrict = (files, ...patterns) => ({
  files,
  rules: { "no-restricted-imports": ["error", { patterns }] },
});

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    rules: { "@typescript-eslint/no-explicit-any": "error" },
  },
  restrict([sources], noSupabase, noBetterAuth, noDeepModuleImports),
  restrict([`src/modules/${sources}`], noSupabase, noBetterAuth, noDeepModuleImports, noRelativeCrossModule),
  restrict(
    ["src/modules/**/{service,queries}*.{ts,tsx}", "src/modules/**/{service,queries}*/**/*.{ts,tsx}"],
    noSupabase,
    noBetterAuth,
    noDeepModuleImports,
    noRelativeCrossModule,
    noNext,
  ),
  restrict(["db/seeds/**/*.ts"], noSupabase, noBetterAuth, seedImports),
  restrict(["src/modules/*/schema.ts"], noSupabase, noBetterAuth, onlyModuleSchemasFromSchema),
  // Module tests may import anything except vendor SDKs.
  restrict(["**/__tests__/**"], noSupabase, noBetterAuth),
  restrict([`src/core/${sources}`], noSupabase, noBetterAuth, noModulesInCore),
  restrict([`src/core/auth/better-auth/${sources}`], noSupabase, noModulesInCore),
  restrict(["src/core/db/schema.ts"], noSupabase, noBetterAuth, onlyModuleSchemasInBarrel),
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Other build outputs and generated types.
    "dist/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
