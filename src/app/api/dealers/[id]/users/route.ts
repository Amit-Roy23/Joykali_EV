import { handle } from "@/lib/route";
import { createPartnerLogin, listPartnerLogins } from "@/services/partnerLoginService";

export const GET = handle(async ({ params }) => listPartnerLogins("dealer", params.id), "dealer.view");
/** { name, email, phone, password, mustChangePassword? } */
export const POST = handle(async ({ req, user, params }) => createPartnerLogin(user, "dealer", params.id, await req.json()));
