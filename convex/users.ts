import { mutationGeneric, queryGeneric } from "convex/server";
import { v, ConvexError } from "convex/values";
import { requireAdminUser, requireCurrentUser } from "./lib/auth";

export const syncCurrentUser = mutationGeneric({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity || typeof identity.subject !== "string") {
      throw new ConvexError("Unauthorized: missing Clerk session.");
    }

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q: any) => q.eq("clerkId", identity.subject))
      .first();

    const name =
      (typeof identity.name === "string" && identity.name) ||
      (typeof identity.nickname === "string" && identity.nickname) ||
      "Neighbor";
    const email = typeof identity.email === "string" ? identity.email : "";

    if (existing) {
      await ctx.db.patch(existing._id, { name, email });
      return existing._id;
    }

    // First user in an empty workspace becomes initial admin; Clerk publicMetadata role can also grant admin.
    const anyUser = await ctx.db.query("users").first();
    const tokenRole =
      typeof identity.role === "string" && identity.role === "admin"
        ? "admin"
        : "user";
    const role = !anyUser || tokenRole === "admin" ? "admin" : "user";

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      name,
      email,
      role,
      trustedLender: false,
      createdAt: Date.now(),
    });
  },
});

export const getCurrentUser = queryGeneric({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity || typeof identity.subject !== "string") {
      return null;
    }
    return await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q: any) => q.eq("clerkId", identity.subject))
      .first();
  },
});

export const listUsersForAdmin = queryGeneric({
  args: {},
  handler: async (ctx) => {
    await requireAdminUser(ctx);
    const all = await ctx.db.query("users").collect();
    return all.map((u: any) => ({
      _id: u._id,
      name: u.name,
      role: u.role,
      trustedLender: u.trustedLender,
      createdAt: u.createdAt,
    }));
  },
});

export const setTrustedLender = mutationGeneric({
  args: {
    userId: v.id("users"),
    trusted: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireAdminUser(ctx);
    const target = await ctx.db.get(args.userId);
    if (!target) {
      throw new ConvexError("User not found.");
    }
    await ctx.db.patch(args.userId, { trustedLender: args.trusted });
    return { userId: args.userId, trustedLender: args.trusted };
  },
});
