import { handle } from "@/lib/route";
import { warrantyForVehicle } from "@/services/warrantyService";

/** The live warranty for a vehicle (sale and vehicle pages), or null. */
export const GET = handle(async ({ user, params }) => ({ warranty: await warrantyForVehicle(user, params.vehicleId) }), "warranty.view");
