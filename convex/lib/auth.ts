import { ConvexError } from "convex/values";

export type AppRole = "user" | "admin";

export interface AuthenticatedUser {
  _id: string;
  clerkId: string;
  name: string;
  email: string;
  role: AppRole;
  trustedLender: boolean;
}

/**
 * Resolves the calling Clerk identity against the Convex `users` table.
 * Enforces authentication and role checks inside Convex functions—never trusting client input.
 */
export async function requireCurrentUser(ctx: {
  auth: { getUserIdentity: () => Promise<Record<string, unknown> | null> };
  db: any;
}): Promise<AuthenticatedUser> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity || typeof identity.subject !== "string") {
    throw new ConvexError("Unauthorized: sign in to continue.");
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q: any) => q.eq("clerkId", identity.subject))
    .first();

  if (!user) {
    throw new ConvexError(
      "User profile is not synced yet. Please refresh to complete onboarding."
    );
  }
  return user as AuthenticatedUser;
}

export async function requireAdminUser(ctx: {
  auth: { getUserIdentity: () => Promise<Record<string, unknown> | null> };
  db: any;
}): Promise<AuthenticatedUser> {
  const user = await requireCurrentUser(ctx);
  if (user.role !== "admin") {
    throw new ConvexError("Forbidden: admin role required for this action.");
  }
  return user;
}
