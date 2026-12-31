import "server-only";
import { createBetterAuthProvider } from "@/core/auth/better-auth";
import type { Db, Tx } from "@/core/db";

export type AuthSession = {
  sessionId: string;
  userId: string;
  email: string;
  name: string;
  platformRole: "super_admin" | null;
  expiresAt: Date;
};

export type NewAuthUser = { name: string; email: string; password: string; platformRole?: "super_admin" | null };

/** Vendor seam for authentication (ADR-0005). Get the implementation with `getAuth()`. */
export interface AuthProvider {
  /** The signed-in, active user of the request, or null. */
  getSession(headers: Headers): Promise<AuthSession | null>;
  /** Sets the session cookie. Throws `UNAUTHENTICATED` for wrong credentials or a disabled user. */
  signInWithPassword(input: { email: string; password: string }, headers: Headers): Promise<{ userId: string }>;
  signOut(headers: Headers): Promise<void>;
  /** Creates a user with a password inside the caller's transaction. Throws `CONFLICT` if the email exists. */
  createUser(db: Db | Tx, user: NewAuthUser): Promise<{ id: string }>;
  /** Replaces the password and revokes all of the user's sessions. */
  setPassword(db: Db | Tx, userId: string, password: string): Promise<void>;
  /** Checks a password without signing in (fresh reauthentication). */
  verifyPassword(userId: string, password: string): Promise<boolean>;
  /** Changes the signed-in user's password and revokes their other sessions. */
  changePassword(input: { currentPassword: string; newPassword: string }, headers: Headers): Promise<void>;
  revokeSessions(db: Db | Tx, userId: string): Promise<void>;
  /** HTTP handler for `/api/auth/*`. */
  handler(request: Request): Promise<Response>;
}

// One provider per server instance, created on first use.
let provider: AuthProvider | undefined;

export function getAuth(): AuthProvider {
  return (provider ??= createBetterAuthProvider());
}
