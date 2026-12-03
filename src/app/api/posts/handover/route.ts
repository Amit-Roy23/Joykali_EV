import { handle } from "@/lib/route";
import { handOver, responsibilities, successorCandidates } from "@/services/postHandoverService";

/** ?from=<employeeId> → what that person holds, and who could take over. */
export const GET = handle(async ({ req }) => {
  const from = new URL(req.url).searchParams.get("from") || "";
  return { ...(await responsibilities(from)), candidates: await successorCandidates(from) };
}, "employee.manage");

/** { fromId, toId, note?, takeManager?, confirmActive? } */
export const POST = handle(async ({ req, user }) => handOver(user, await req.json()), "employee.manage");
