import { makeFunctionReference } from "convex/server";

export const apiRefs = {
  users: {
    syncCurrentUser: makeFunctionReference<"mutation">("users:syncCurrentUser"),
    getCurrentUser: makeFunctionReference<"query">("users:getCurrentUser"),
    listUsersForAdmin: makeFunctionReference<"query">("users:listUsersForAdmin"),
    setTrustedLender: makeFunctionReference<"mutation">("users:setTrustedLender"),
  },
  tools: {
    listPublicTools: makeFunctionReference<"query">("tools:listPublicTools"),
    listMemberTools: makeFunctionReference<"query">("tools:listMemberTools"),
    listMyListings: makeFunctionReference<"query">("tools:listMyListings"),
    createTool: makeFunctionReference<"mutation">("tools:createTool"),
    updateTool: makeFunctionReference<"mutation">("tools:updateTool"),
    deleteTool: makeFunctionReference<"mutation">("tools:deleteTool"),
    adminRemoveTool: makeFunctionReference<"mutation">("tools:adminRemoveTool"),
  },
  loans: {
    requestBorrow: makeFunctionReference<"mutation">("loans:requestBorrow"),
    respondToRequest: makeFunctionReference<"mutation">("loans:respondToRequest"),
    markLoanReturned: makeFunctionReference<"mutation">("loans:markLoanReturned"),
    listMyRequests: makeFunctionReference<"query">("loans:listMyRequests"),
    listIncomingRequests: makeFunctionReference<"query">("loans:listIncomingRequests"),
    listAllLoansAdmin: makeFunctionReference<"query">("loans:listAllLoansAdmin"),
  },
};

export const CATEGORY_LABELS: Record<string, string> = {
  power_tools: "Power Tools",
  garden: "Garden & Yard",
  kitchen: "Kitchen",
  camping: "Camping & Outdoor",
  electronics: "Electronics",
  automotive: "Automotive",
};

export const CONDITION_LABELS: Record<string, string> = {
  like_new: "Like New",
  good: "Good",
  fair: "Fair",
};
