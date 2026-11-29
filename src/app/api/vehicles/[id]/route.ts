import { handle } from "@/lib/route";
import { updateVehicleDetails } from "@/services/masterDataService";

/** Correct chassis / motor / battery number or colour of an unsold vehicle: { ..., reason } */
export const PUT = handle(async ({ req, user, params }) => updateVehicleDetails(user, params.id, await req.json()));
