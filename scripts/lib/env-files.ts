/** Env files whose values OpenNext copies into the Worker bundle: every `.env*` except the committed example. */
export function bundledEnvFiles(fileNames: string[]): string[] {
  return fileNames.filter((name) => (name === ".env" || name.startsWith(".env.")) && name !== ".env.example");
}
