import { handle } from "@/lib/route";
import { updateTerritory } from "@/services/masterDataService";

/** { name?, code?, state?, isActive? } */
export const PUT = handle(async ({ req, user, params }) => updateTerritory(user, params.id, await req.json()));
