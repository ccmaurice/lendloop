import { mutationGeneric, queryGeneric } from "convex/server";
import { v, ConvexError } from "convex/values";
import { requireAdminUser, requireCurrentUser } from "./lib/auth";

/**
 * Public read-only tool catalog: strictly returns tool name and category only.
 * Owner identity, emails, and loan state are intentionally stripped (data minimization).
 */
export const listPublicTools = queryGeneric({
  args: {
    category: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const tools = args.category && args.category !== "all"
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q: any) => q.eq("category", args.category))
          .collect()
      : await ctx.db.query("tools").collect();

    return tools
      .filter((t: any) => t.available)
      .map((t: any) => ({
        _id: t._id,
        name: t.name,
        category: t.category,
      }));
  },
});

/**
 * Authenticated full catalog with category filtering, availability, and lender trust badge.
 */
export const listMemberTools = queryGeneric({
  args: {
    category: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const currentUser = await requireCurrentUser(ctx);
    const tools = args.category && args.category !== "all"
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q: any) => q.eq("category", args.category))
          .collect()
      : await ctx.db.query("tools").collect();

    const ownerCache = new Map<string, any>();
    const results = [];
    for (const tool of tools) {
      let owner = ownerCache.get(tool.ownerId);
      if (!owner) {
        owner = await ctx.db.get(tool.ownerId);
        ownerCache.set(tool.ownerId, owner);
      }
      results.push({
        _id: tool._id,
        ownerId: tool.ownerId,
        ownerName: owner?.name ?? "Neighbor",
        ownerTrusted: Boolean(owner?.trustedLender),
        isMine: tool.ownerId === currentUser._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        shortDescription: tool.shortDescription,
        available: tool.available,
        createdAt: tool.createdAt,
      });
    }
    return results;
  },
});

export const listMyListings = queryGeneric({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);
    return await ctx.db
      .query("tools")
      .withIndex("by_owner", (q: any) => q.eq("ownerId", user._id))
      .collect();
  },
});

export const createTool = mutationGeneric({
  args: {
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    shortDescription: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);
    const name = args.name.trim();
    const shortDescription = args.shortDescription.trim();
    if (!name || !shortDescription) {
      throw new ConvexError("Tool name and description are required.");
    }
    const now = Date.now();
    return await ctx.db.insert("tools", {
      ownerId: user._id,
      name,
      category: args.category,
      condition: args.condition,
      shortDescription,
      available: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateTool = mutationGeneric({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    shortDescription: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);
    const existing = await ctx.db.get(args.toolId);
    if (!existing) {
      throw new ConvexError("Listing not found.");
    }
    if (existing.ownerId !== user._id) {
      throw new ConvexError("Forbidden: you can only edit your own listings.");
    }
    await ctx.db.patch(args.toolId, {
      name: args.name.trim(),
      category: args.category,
      condition: args.condition,
      shortDescription: args.shortDescription.trim(),
      updatedAt: Date.now(),
    });
    return args.toolId;
  },
});

export const deleteTool = mutationGeneric({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);
    const existing = await ctx.db.get(args.toolId);
    if (!existing) {
      throw new ConvexError("Listing not found.");
    }
    if (existing.ownerId !== user._id) {
      throw new ConvexError("Forbidden: you can only delete your own listings.");
    }
    const activeLoan = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q: any) => q.eq("toolId", args.toolId))
      .filter((q: any) => q.eq(q.field("status"), "approved"))
      .first();
    if (activeLoan) {
      throw new ConvexError("Cannot delete a tool while it has an active approved loan.");
    }
    await ctx.db.delete(args.toolId);
    return { deleted: true };
  },
});

export const adminRemoveTool = mutationGeneric({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    await requireAdminUser(ctx);
    const existing = await ctx.db.get(args.toolId);
    if (!existing) {
      throw new ConvexError("Listing not found.");
    }
    await ctx.db.delete(args.toolId);
    return { deletedByAdmin: true };
  },
});
