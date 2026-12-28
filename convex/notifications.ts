import {
  internalActionGeneric,
  internalQueryGeneric,
  makeFunctionReference,
} from "convex/server";
import { v } from "convex/values";
import { signWebhookPayload } from "./lib/hmac";

const getLoanContextRef = internalQueryGeneric({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get(args.loanId);
    if (!loan) return null;
    const tool = await ctx.db.get(loan.toolId);
    const lender = await ctx.db.get(loan.lenderId);
    const borrower = await ctx.db.get(loan.borrowerId);
    // Data minimization: forward only fields needed to deliver the notification
    return {
      loanId: loan._id,
      toolName: tool?.name ?? "Tool",
      status: loan.status,
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientName:
        loan.status === "pending"
          ? (lender?.name ?? "Neighbor").split(" ")[0]
          : (borrower?.name ?? "Neighbor").split(" ")[0],
      recipientEmail:
        loan.status === "pending" ? (lender?.email ?? "") : (borrower?.email ?? ""),
    };
  },
});

export const getNotificationContext = getLoanContextRef;

const getContextFunc = makeFunctionReference<"query">(
  "notifications:getNotificationContext"
);
const recordFailureFunc = makeFunctionReference<"mutation">(
  "loans:recordNotificationFailure"
);

export const dispatchLoanNotification = internalActionGeneric({
  args: {
    loanId: v.id("loans"),
    eventType: v.string(),
  },
  handler: async (ctx, args) => {
    const webhookUrl = process.env.N8N_REQUEST_WEBHOOK_URL;
    const secret = process.env.LENDLOOP_WEBHOOK_SECRET;
    if (!webhookUrl || !secret) {
      return { skipped: "Missing N8N_REQUEST_WEBHOOK_URL or LENDLOOP_WEBHOOK_SECRET" };
    }

    const payloadData = await ctx.runQuery(getContextFunc, { loanId: args.loanId });
    if (!payloadData || !payloadData.recipientEmail) {
      return { skipped: "No deliverable recipient found." };
    }

    const body = JSON.stringify({
      eventId: `${args.loanId}:${args.eventType}:${Date.now()}`,
      eventType: args.eventType,
      ...payloadData,
    });

    const maxAttempts = 3;
    let lastErr = "";
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const ts = String(Math.floor(Date.now() / 1000));
      const signature = await signWebhookPayload(secret, ts, body);
      try {
        const res = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-LendLoop-Timestamp": ts,
            "X-LendLoop-Signature": signature,
            "X-LendLoop-Attempt": String(attempt),
          },
          body,
        });
        if (res.ok) {
          return { delivered: true, attempt };
        }
        lastErr = `HTTP ${res.status}`;
      } catch (err: any) {
        lastErr = err?.message ?? String(err);
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }

    await ctx.runMutation(recordFailureFunc, {
      loanId: args.loanId,
      reason: lastErr || "Webhook delivery failed after retries",
    });
    return { delivered: false, error: lastErr };
  },
});
