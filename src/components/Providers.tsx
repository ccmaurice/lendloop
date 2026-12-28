"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import React, { useMemo } from "react";

export function Providers({ children }: { children: React.ReactNode }) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";

  const convexClient = useMemo(() => {
    if (!convexUrl || convexUrl.includes("your-deployment")) return null;
    return new ConvexReactClient(convexUrl);
  }, [convexUrl]);

  const hasClerk = Boolean(clerkKey && !clerkKey.includes("replace_with_your"));

  if (!hasClerk || !convexClient) {
    return (
      <div className="min-h-screen bg-[#fafaf8] text-zinc-900">
        {children}
      </div>
    );
  }

  return (
    <ClerkProvider publishableKey={clerkKey}>
      <ConvexProviderWithClerk client={convexClient} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
