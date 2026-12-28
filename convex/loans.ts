import {
  internalMutationGeneric,
  internalQueryGeneric,
  makeFunctionReference,
  mutationGeneric,
  queryGeneric,
} from "convex/server";
import { v, ConvexError } from "convex/values";
import { requireAdminUser, requireCurrentUser } from "./lib/auth";

const dispatchLoanWebhookRef = makeFunctionReference<"action">(
  "notifications:dispatchLoanNotification"
);

function formatRelativeDayLabel(timestampMs?: number): string | null {
  if (!timestampMs) return null;
  const diffDays = Math.floor((Date.now() - timestampMs) / 86_400_000);
  if (diffDays <= 0) return "Reminder sent today";
  if (diffDays === 1) return "Reminder sent 1 day ago";
  return `Reminder sent ${diffDays} days ago`;
}

async function enrichLoans(ctx: any, loans: any[]) {
  const results = [];
  for (const loan of loans) {
    const tool = await ctx.db.get(loan.toolId);
    const lender = await ctx.db.get(loan.lenderId);
    const borrower = await ctx.db.get(loan.borrowerId);
    const events = await ctx.db
      .query("loanEvents")
      .withIndex("by_loan", (q: any) => q.eq("loanId", loan._id))
      .order("desc")
      .take(3);

    results.push({
      _id: loan._id,
      toolId: loan.toolId,
      toolName: tool?.name ?? "Removed tool",
      toolCategory: tool?.category ?? "unknown",
      lenderName: lender?.name ?? "Neighbor",
      lenderTrusted: Boolean(lender?.trustedLender),
      borrowerName: borrower?.name ?? "Neighbor",
      startDate: loan.startDate,
      endDate: loan.endDate,
      status: loan.status,
      notes: loan.notes ?? "",
      recentAutomationLabel: formatRelativeDayLabel(loan.lastReminderAt),
      recentEvents: events,
      createdAt: loan.createdAt,
    });
  }
  return results;
}

export const requestBorrow = mutationGeneric({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const borrower = await requireCurrentUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ConvexError("Tool not found.");
    }
    if (tool.ownerId === borrower._id) {
      throw new ConvexError("You cannot request to borrow your own tool.");
    }
    if (!args.startDate || !args.endDate || args.startDate > args.endDate) {
      throw new ConvexError("Please select a valid start and end date range.");
    }

    // Reject overlapping active approved loans for the same tool
    const approvedLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q: any) => q.eq("toolId", args.toolId))
      .filter((q: any) => q.eq(q.field("status"), "approved"))
      .collect();

    const conflict = approvedLoans.some(
      (l: any) => !(args.endDate < l.startDate || args.startDate > l.endDate)
    );
    if (conflict) {
      throw new ConvexError("This tool is already booked for part of that date range.");
    }

    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      lenderId: tool.ownerId,
      borrowerId: borrower._id,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      notes: args.notes?.trim(),
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("loanEvents", {
      loanId,
      eventType: "status_change",
      summary: `Borrow request submitted for ${args.startDate} to ${args.endDate}`,
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, dispatchLoanWebhookRef, {
      loanId,
      eventType: "request_created",
    });

    return loanId;
  },
});

export const respondToRequest = mutationGeneric({
  args: {
    loanId: v.id("loans"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError("Loan request not found.");
    }
    if (loan.lenderId !== actor._id) {
      throw new ConvexError("Forbidden: only the tool owner can approve or decline this request.");
    }
    if (loan.status !== "pending") {
      throw new ConvexError("Only pending requests can be updated.");
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, { status: args.decision, updatedAt: now });
    if (args.decision === "approved") {
      await ctx.db.patch(loan.toolId, { available: false, updatedAt: now });
    }

    await ctx.db.insert("loanEvents", {
      loanId: loan._id,
      eventType: "status_change",
      summary: `Request ${args.decision} by lender`,
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, dispatchLoanWebhookRef, {
      loanId: loan._id,
      eventType: `request_${args.decision}`,
    });

    return { loanId: loan._id, status: args.decision };
  },
});

export const markLoanReturned = mutationGeneric({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError("Loan not found.");
    }
    if (loan.lenderId !== actor._id) {
      throw new ConvexError("Forbidden: only the lender can mark this tool as returned.");
    }
    if (loan.status !== "approved") {
      throw new ConvexError("Only active approved loans can be marked as returned.");
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, { status: "returned", updatedAt: now });
    await ctx.db.patch(loan.toolId, { available: true, updatedAt: now });

    await ctx.db.insert("loanEvents", {
      loanId: loan._id,
      eventType: "status_change",
      summary: "Tool marked as returned",
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, dispatchLoanWebhookRef, {
      loanId: loan._id,
      eventType: "loan_returned",
    });

    return { loanId: loan._id, status: "returned" };
  },
});

export const listMyRequests = queryGeneric({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q: any) => q.eq("borrowerId", user._id))
      .order("desc")
      .collect();
    return await enrichLoans(ctx, loans);
  },
});

export const listIncomingRequests = queryGeneric({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q: any) => q.eq("lenderId", user._id))
      .order("desc")
      .collect();
    return await enrichLoans(ctx, loans);
  },
});

export const listAllLoansAdmin = queryGeneric({
  args: {},
  handler: async (ctx) => {
    await requireAdminUser(ctx);
    const loans = await ctx.db.query("loans").order("desc").collect();
    return await enrichLoans(ctx, loans);
  },
});

/**
 * Minimal, data-minimized overdue loan payload exported to the daily n8n reminder workflow.
 */
export const listOverdueForN8n = internalQueryGeneric({
  args: { todayIso: v.string() },
  handler: async (ctx, args) => {
    const approved = await ctx.db
      .query("loans")
      .withIndex("by_status", (q: any) => q.eq("status", "approved"))
      .collect();

    const due = [];
    for (const loan of approved) {
      if (loan.endDate >= args.todayIso) continue;
      // Skip loans already acknowledged today so scheduled retries remain idempotent
      if (loan.lastReminderDate === args.todayIso) continue;

      const tool = await ctx.db.get(loan.toolId);
      const borrower = await ctx.db.get(loan.borrowerId);
      due.push({
        loanId: loan._id,
        toolName: tool?.name ?? "Borrowed Tool",
        endDate: loan.endDate,
        borrowerFirstName: (borrower?.name ?? "Neighbor").split(" ")[0],
        borrowerEmail: borrower?.email ?? "",
        idempotencyKey: `overdue:${loan._id}:${args.todayIso}`,
      });
    }
    return due;
  },
});

export const recordReminderAck = internalMutationGeneric({
  args: {
    loanId: v.id("loans"),
    todayIso: v.string(),
    idempotencyKey: v.string(),
    channel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("loanEvents")
      .withIndex("by_idempotency_key", (q: any) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .first();

    if (existing) {
      return { deduplicated: true, eventId: existing._id };
    }

    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      return { deduplicated: false, skipped: "loan_not_found" };
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      lastReminderAt: now,
      lastReminderDate: args.todayIso,
      updatedAt: now,
    });

    const eventId = await ctx.db.insert("loanEvents", {
      loanId: loan._id,
      eventType: "overdue_reminder",
      summary: `Overdue reminder sent (${args.channel ?? "email"}) for due date ${loan.endDate}`,
      idempotencyKey: args.idempotencyKey,
      createdAt: now,
    });

    return { deduplicated: false, eventId };
  },
});

export const recordNotificationFailure = internalMutationGeneric({
  args: {
    loanId: v.id("loans"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("loanEvents", {
      loanId: args.loanId,
      eventType: "notification_error",
      summary: `Notification delivery error: ${args.reason.slice(0, 180)}`,
      createdAt: Date.now(),
    });
  },
});
