import { handle } from "@/lib/route";
import { updatePartnerLogin } from "@/services/partnerLoginService";

export const PUT = handle(async ({ req, user, params }) => updatePartnerLogin(user, "distributor", params.id, params.loginId, await req.json()));
