import { handle } from "@/lib/route";
import { userCan } from "@/lib/grants";
import { errorResponse } from "@/lib/apiHelper";
import { openingBalances, setOpeningBalance } from "@/services/accountsService";

/** Opening balance of every cash and bank account. */
export const GET = handle(async ({ user }) => ({ accounts: await openingBalances(), canManage: await userCan(user, "accounts.manage") }), "accounts.view");

/** { id, openingRupees, openingDate, note? } */
export const PATCH = handle(async ({ req, user }) => {
  if (!(await userCan(user, "accounts.manage"))) return errorResponse("Not allowed", 403);
  const b = await req.json();
  return setOpeningBalance(user, b.id, b);
}, "accounts.view");
