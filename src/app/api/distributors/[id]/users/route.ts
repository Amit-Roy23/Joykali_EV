import { handle } from "@/lib/route";
import { createPartnerLogin, listPartnerLogins } from "@/services/partnerLoginService";

export const GET = handle(async ({ params }) => listPartnerLogins("distributor", params.id), "distributor.view");
/** Create an additional portal login for a distributor: { name, email, phone, password } */
export const POST = handle(async ({ req, user, params }) => createPartnerLogin(user, "distributor", params.id, await req.json()));
