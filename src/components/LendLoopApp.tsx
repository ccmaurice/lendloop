"use client";

import React, { useEffect, useState } from "react";
import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import {
  Bell,
  Calendar,
  CheckCircle2,
  Hammer,
  PackageCheck,
  Plus,
  ShieldCheck,
  Trash2,
  Wrench,
  XCircle,
} from "lucide-react";
import {
  apiRefs,
  CATEGORY_LABELS,
  CONDITION_LABELS,
} from "@/lib/convexRefs";

type TabKey = "browse" | "my_listings" | "my_requests" | "incoming" | "admin";

function StatusBadge({ status }: { status: string }) {
  const palette: Record<string, string> = {
    pending: "bg-amber-50 text-amber-800 border-amber-200",
    approved: "bg-emerald-50 text-emerald-800 border-emerald-200",
    declined: "bg-rose-50 text-rose-800 border-rose-200",
    returned: "bg-zinc-100 text-zinc-700 border-zinc-200",
    cancelled: "bg-zinc-100 text-zinc-500 border-zinc-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
        palette[status] ?? "bg-zinc-100 text-zinc-700 border-zinc-200"
      }`}
    >
      {status}
    </span>
  );
}

function AuthenticatedWorkspace() {
  const syncUser = useMutation(apiRefs.users.syncCurrentUser);
  const currentUser = useQuery(apiRefs.users.getCurrentUser);

  const [tab, setTab] = useState<TabKey>("browse");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [feedback, setFeedback] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  // Create listing state
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("power_tools");
  const [newCondition, setNewCondition] = useState("good");
  const [newDesc, setNewDesc] = useState("");

  // Borrow modal state
  const [borrowToolId, setBorrowToolId] = useState<string | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [borrowNotes, setBorrowNotes] = useState("");

  useEffect(() => {
    void syncUser({}).catch(() => {
      // User sync retries on next focus if initial JWT handshake settles late
    });
  }, [syncUser]);

  const tools = useQuery(apiRefs.tools.listMemberTools, {
    category: categoryFilter,
  });
  const myListings = useQuery(apiRefs.tools.listMyListings);
  const myRequests = useQuery(apiRefs.loans.listMyRequests);
  const incomingRequests = useQuery(apiRefs.loans.listIncomingRequests);

  const isAdmin = currentUser?.role === "admin";
  const allLoansAdmin = useQuery(
    apiRefs.loans.listAllLoansAdmin,
    isAdmin ? {} : "skip"
  );
  const adminUsers = useQuery(
    apiRefs.users.listUsersForAdmin,
    isAdmin ? {} : "skip"
  );

  const createTool = useMutation(apiRefs.tools.createTool);
  const deleteTool = useMutation(apiRefs.tools.deleteTool);
  const adminRemoveTool = useMutation(apiRefs.tools.adminRemoveTool);
  const setTrustedLender = useMutation(apiRefs.users.setTrustedLender);
  const requestBorrow = useMutation(apiRefs.loans.requestBorrow);
  const respondToRequest = useMutation(apiRefs.loans.respondToRequest);
  const markLoanReturned = useMutation(apiRefs.loans.markLoanReturned);

  const clearBanners = () => {
    setFeedback("");
    setErrorMsg("");
  };

  const handleCreateTool = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    try {
      await createTool({
        name: newName,
        category: newCategory,
        condition: newCondition,
        shortDescription: newDesc,
      });
      setNewName("");
      setNewDesc("");
      setFeedback("Listing added to neighborhood board.");
      setTab("my_listings");
    } catch (err: any) {
      setErrorMsg(err?.message ?? "Failed to add listing.");
    }
  };

  const handleBorrowSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!borrowToolId) return;
    clearBanners();
    try {
      await requestBorrow({
        toolId: borrowToolId,
        startDate,
        endDate,
        notes: borrowNotes || undefined,
      });
      setBorrowToolId(null);
      setStartDate("");
      setEndDate("");
      setBorrowNotes("");
      setFeedback("Borrow request sent. The lender will be notified.");
      setTab("my_requests");
    } catch (err: any) {
      setErrorMsg(err?.message ?? "Unable to submit borrow request.");
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {/* Top Bar */}
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white">
            <Hammer className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900">
              LendLoop
            </h1>
            <p className="text-xs text-zinc-500">
              Borrow what you need. Lend what you don&apos;t.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {currentUser?.role === "admin" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white">
              <ShieldCheck className="h-3.5 w-3.5" /> Admin
            </span>
          )}
          <UserButton />
        </div>
      </header>

      {/* Navigation */}
      <nav className="mb-6 flex flex-wrap gap-2">
        {[
          ["browse", "All Tools"],
          ["my_listings", "My Listings"],
          ["my_requests", "My Requests"],
          ["incoming", "Incoming Requests"],
          ...(isAdmin ? [["admin", "Admin Console"]] : []),
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              clearBanners();
              setTab(key as TabKey);
            }}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              tab === key
                ? "bg-zinc-900 text-white"
                : "bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-50"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {feedback && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* TAB: Browse Tools */}
      {tab === "browse" && (
        <section>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              className={`rounded-full px-3 py-1 text-xs font-medium border ${
                categoryFilter === "all"
                  ? "bg-emerald-700 text-white border-emerald-700"
                  : "bg-white text-zinc-700 border-zinc-200"
              }`}
            >
              All Categories
            </button>
            {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCategoryFilter(k)}
                className={`rounded-full px-3 py-1 text-xs font-medium border ${
                  categoryFilter === k
                    ? "bg-emerald-700 text-white border-emerald-700"
                    : "bg-white text-zinc-700 border-zinc-200"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(tools ?? []).map((t: any) => (
              <div
                key={t._id}
                className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-emerald-700">
                      {CATEGORY_LABELS[t.category] ?? t.category}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        t.available
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {t.available ? "Available" : "On Loan"}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-zinc-900">
                    {t.name}
                  </h2>
                  <p className="mt-1 text-sm text-zinc-600">
                    {t.shortDescription}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <span>
                      Condition: {CONDITION_LABELS[t.condition] ?? t.condition}
                    </span>
                    <span>•</span>
                    <span>Lender: {t.ownerName}</span>
                    {t.ownerTrusted && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-amber-800 font-medium">
                        <ShieldCheck className="h-3 w-3" /> Trusted Lender
                      </span>
                    )}
                  </div>
                </div>

                {!t.isMine && (
                  <button
                    type="button"
                    disabled={!t.available}
                    onClick={() => {
                      clearBanners();
                      setBorrowToolId(t._id);
                    }}
                    className="mt-4 w-full rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-500"
                  >
                    {t.available ? "Request to Borrow" : "Currently Checked Out"}
                  </button>
                )}
              </div>
            ))}
          </div>

          {tools && tools.length === 0 && (
            <p className="rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
              No tools listed in this category yet. Share one under &quot;My Listings&quot;!
            </p>
          )}
        </section>
      )}

      {/* TAB: My Listings */}
      {tab === "my_listings" && (
        <div className="grid gap-6 md:grid-cols-5">
          <form
            onSubmit={handleCreateTool}
            className="md:col-span-2 rounded-xl border border-zinc-200 bg-white p-5 space-y-3 h-fit"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
              <Plus className="h-4 w-4 text-emerald-700" /> List a Tool
            </h2>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Tool Name
              </label>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. DeWalt 20V Cordless Drill"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Category
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-2.5 py-2 text-sm"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Condition
                </label>
                <select
                  value={newCondition}
                  onChange={(e) => setNewCondition(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-2.5 py-2 text-sm"
                >
                  {Object.entries(CONDITION_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Short Description
              </label>
              <textarea
                required
                rows={3}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Includes battery pack & charger, ideal for light woodwork."
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-700 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Publish Listing
            </button>
          </form>

          <div className="md:col-span-3 space-y-3">
            {(myListings ?? []).map((item: any) => (
              <div
                key={item._id}
                className="flex items-start justify-between rounded-xl border border-zinc-200 bg-white p-4"
              >
                <div>
                  <h3 className="font-medium text-zinc-900">{item.name}</h3>
                  <p className="text-xs text-zinc-500">
                    {CATEGORY_LABELS[item.category] ?? item.category} •{" "}
                    {CONDITION_LABELS[item.condition] ?? item.condition} •{" "}
                    {item.available ? "Available" : "Checked Out"}
                  </p>
                  <p className="mt-1 text-sm text-zinc-600">
                    {item.shortDescription}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteTool({ toolId: item._id }).catch((e) => setErrorMsg(e.message))}
                  className="rounded-lg p-2 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                  title="Delete own listing"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: My Requests */}
      {tab === "my_requests" && (
        <div className="space-y-3">
          {(myRequests ?? []).map((loan: any) => (
            <div
              key={loan._id}
              className="rounded-xl border border-zinc-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-medium text-zinc-900">{loan.toolName}</h3>
                  <StatusBadge status={loan.status} />
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
                  <Calendar className="h-3.5 w-3.5" />
                  {loan.startDate} → {loan.endDate} • Lender: {loan.lenderName}
                </p>
                {loan.recentAutomationLabel && (
                  <p className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                    <Bell className="h-3 w-3" /> {loan.recentAutomationLabel}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB: Incoming Requests */}
      {tab === "incoming" && (
        <div className="space-y-3">
          {(incomingRequests ?? []).map((loan: any) => (
            <div
              key={loan._id}
              className="rounded-xl border border-zinc-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-medium text-zinc-900">{loan.toolName}</h3>
                  <StatusBadge status={loan.status} />
                </div>
                <p className="mt-1 text-xs text-zinc-500">
                  Requested by {loan.borrowerName} ({loan.startDate} to{" "}
                  {loan.endDate})
                </p>
                {loan.recentAutomationLabel && (
                  <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs text-blue-700">
                    <Bell className="h-3 w-3" /> {loan.recentAutomationLabel}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {loan.status === "pending" && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        respondToRequest({ loanId: loan._id, decision: "approved" })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        respondToRequest({ loanId: loan._id, decision: "declined" })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Decline
                    </button>
                  </>
                )}
                {loan.status === "approved" && (
                  <button
                    type="button"
                    onClick={() => markLoanReturned({ loanId: loan._id })}
                    className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
                  >
                    <PackageCheck className="h-3.5 w-3.5" /> Mark Returned
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB: Admin Console */}
      {tab === "admin" && isAdmin && (
        <div className="space-y-6">
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-zinc-900">
              Neighbors &amp; Trusted Lender Badges
            </h2>
            <div className="divide-y divide-zinc-100">
              {(adminUsers ?? []).map((u: any) => (
                <div
                  key={u._id}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div>
                    <span className="font-medium">{u.name}</span>{" "}
                    <span className="text-xs text-zinc-500">({u.role})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setTrustedLender({
                        userId: u._id,
                        trusted: !u.trustedLender,
                      })
                    }
                    className={`rounded-lg px-3 py-1 text-xs font-medium ${
                      u.trustedLender
                        ? "bg-amber-100 text-amber-800"
                        : "border border-zinc-200 text-zinc-700"
                    }`}
                  >
                    {u.trustedLender ? "Trusted Lender" : "Grant Trusted Badge"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-zinc-900">
              Moderation &amp; All Neighborhood Loans ({(allLoansAdmin ?? []).length})
            </h2>
            <div className="space-y-2">
              {(tools ?? []).map((t: any) => (
                <div
                  key={t._id}
                  className="flex items-center justify-between rounded-lg border border-zinc-100 px-3 py-2 text-xs"
                >
                  <span>
                    <strong>{t.name}</strong> ({t.ownerName})
                  </span>
                  <button
                    type="button"
                    onClick={() => adminRemoveTool({ toolId: t._id })}
                    className="text-rose-600 hover:underline"
                  >
                    Remove Listing
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Borrow Request Modal */}
      {borrowToolId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleBorrowSubmit}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <h2 className="text-base font-semibold text-zinc-900">
              Request Tool Loan
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Start Date
                </label>
                <input
                  required
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Return Date
                </label>
                <input
                  required
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-2.5 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Note to neighbor (optional)
              </label>
              <input
                value={borrowNotes}
                onChange={(e) => setBorrowNotes(e.target.value)}
                placeholder="Weekend deck repair, can pick up Saturday 9am."
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBorrowToolId(null)}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
              >
                Send Request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function PublicLanding() {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  const isConfigured = Boolean(
    convexUrl &&
      !convexUrl.includes("your-deployment") &&
      clerkKey &&
      !clerkKey.includes("replace_with_your")
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <header className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-700 text-white">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
              LendLoop
            </h1>
            <p className="text-sm text-zinc-600">
              Borrow what you need. Lend what you don&apos;t.
            </p>
          </div>
        </div>

        {isConfigured ? (
          <SignInButton mode="modal">
            <button
              type="button"
              className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Sign in to lend or borrow
            </button>
          </SignInButton>
        ) : (
          <span className="rounded-lg bg-zinc-200 px-3 py-2 text-xs font-medium text-zinc-700">
            Configure Clerk + Convex in .env to enable sign-in
          </span>
        )}
      </header>

      {isConfigured ? (
        <PublicCatalogGrid />
      ) : (
        <div className="rounded-xl border border-zinc-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-zinc-900">
            Neighborhood Available Tools (Public Privacy-Minimized View)
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Connect Convex and Clerk environment variables to load live neighborhood listings. Only tool name and category are exposed publicly—never owner details.
          </p>
        </div>
      )}
    </div>
  );
}

function PublicCatalogGrid() {
  const publicTools = useQuery(apiRefs.tools.listPublicTools, {});

  return (
    <section>
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-zinc-500">
        Available Tools in Your Neighborhood
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
        {(publicTools ?? []).map((t: any) => (
          <div
            key={t._id}
            className="rounded-xl border border-zinc-200 bg-white p-4"
          >
            <p className="text-xs font-medium text-emerald-700">
              {CATEGORY_LABELS[t.category] ?? t.category}
            </p>
            <h3 className="mt-1 font-medium text-zinc-900">{t.name}</h3>
          </div>
        ))}
      </div>
      {publicTools && publicTools.length === 0 && (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
          No tools are currently available. Sign in to list the first tool!
        </p>
      )}
    </section>
  );
}

export function LendLoopApp() {
  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  const isConfigured = Boolean(
    convexUrl &&
      !convexUrl.includes("your-deployment") &&
      clerkKey &&
      !clerkKey.includes("replace_with_your")
  );

  if (!isConfigured) {
    return <PublicLanding />;
  }

  return <ConfiguredGate />;
}

function ConfiguredGate() {
  const { isSignedIn } = useAuth();
  return isSignedIn ? <AuthenticatedWorkspace /> : <PublicLanding />;
}
