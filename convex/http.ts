import { httpActionGeneric, httpRouter, makeFunctionReference } from "convex/server";
import { verifyWebhookSignature } from "./lib/hmac";

const listOverdueRef = makeFunctionReference<"query">("loans:listOverdueForN8n");
const recordAckRef = makeFunctionReference<"mutation">("loans:recordReminderAck");

const http = httpRouter();

/**
 * Signed GET endpoint invoked by n8n daily overdue schedule.
 * Verifies HMAC-SHA256 over `${timestamp}.${queryPath}` to prevent unauthorized PII/loan access.
 */
http.route({
  path: "/api/n8n/overdue-loans",
  method: "GET",
  handler: httpActionGeneric(async (ctx, request) => {
    const secret = process.env.LENDLOOP_WEBHOOK_SECRET ?? "";
    const ts = request.headers.get("X-LendLoop-Timestamp");
    const sig = request.headers.get("X-LendLoop-Signature");
    const url = new URL(request.url);
    const signedTarget = `${url.pathname}${url.search}`;

    const valid = await verifyWebhookSignature(secret, ts, sig, signedTarget);
    if (!valid) {
      return new Response(JSON.stringify({ error: "Invalid HMAC signature" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const todayIso =
      url.searchParams.get("today") ?? new Date().toISOString().slice(0, 10);
    const loans = await ctx.runQuery(listOverdueRef, { todayIso });

    return new Response(JSON.stringify({ todayIso, count: loans.length, loans }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

/**
 * Signed POST idempotent write-back invoked by n8n after sending an overdue reminder.
 */
http.route({
  path: "/api/n8n/reminder-ack",
  method: "POST",
  handler: httpActionGeneric(async (ctx, request) => {
    const secret = process.env.LENDLOOP_WEBHOOK_SECRET ?? "";
    const ts = request.headers.get("X-LendLoop-Timestamp");
    const sig = request.headers.get("X-LendLoop-Signature");
    const rawBody = await request.text();

    const valid = await verifyWebhookSignature(secret, ts, sig, rawBody);
    if (!valid) {
      return new Response(JSON.stringify({ error: "Invalid HMAC signature" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const payload = JSON.parse(rawBody);
    if (!payload.loanId || !payload.todayIso || !payload.idempotencyKey) {
      return new Response(JSON.stringify({ error: "Missing required fields" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const result = await ctx.runMutation(recordAckRef, {
      loanId: payload.loanId,
      todayIso: payload.todayIso,
      idempotencyKey: payload.idempotencyKey,
      channel: payload.channel ?? "email",
    });

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

export default http;
