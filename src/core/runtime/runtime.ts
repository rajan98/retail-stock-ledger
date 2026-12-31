import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export type Runtime = "cloudflare" | "node";

export type PlatformBindings = {
  HYPERDRIVE?: { connectionString: string };
};

export function getRuntime(): Runtime {
  return globalThis.navigator?.userAgent === "Cloudflare-Workers" ? "cloudflare" : "node";
}

/** Platform bindings of the current request. Empty outside Cloudflare Workers. */
export function getPlatformBindings(): PlatformBindings {
  if (getRuntime() !== "cloudflare") return {};
  return getCloudflareContext().env as PlatformBindings;
}

/**
 * Keeps background work alive after the response. `onError` receives rejections.
 * Only Workers is extended today: serverless Node hosts (Vercel) may cut the task off.
 */
export function waitUntil(task: Promise<unknown>, onError: (error: unknown) => void): void {
  const handled = task.catch(onError);
  if (getRuntime() === "cloudflare") getCloudflareContext().ctx.waitUntil(handled);
}
