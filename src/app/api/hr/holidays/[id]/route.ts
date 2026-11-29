import { handle } from "@/lib/route";
import { removeHoliday } from "@/services/hrService";
import { updateHoliday } from "@/services/masterDataService";

export const DELETE = handle(async ({ user, params }) => removeHoliday(user, params.id), "hr.manage");

/** Edit a coming holiday: { date?, name?, kind? } */
export const PUT = handle(async ({ req, user, params }) => updateHoliday(user, params.id, await req.json()));
