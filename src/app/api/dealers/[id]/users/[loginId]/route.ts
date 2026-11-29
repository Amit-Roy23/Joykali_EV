import { handle } from "@/lib/route";
import { updatePartnerLogin } from "@/services/partnerLoginService";

/** { password? , status? } — reset the password (they change it at sign-in) or switch the login on / off. */
export const PUT = handle(async ({ req, user, params }) => updatePartnerLogin(user, "dealer", params.id, params.loginId, await req.json()));
