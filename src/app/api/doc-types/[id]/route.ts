import { handle } from "@/lib/route";
import { deleteDocType, updateDocType } from "@/services/docTypeService";

export const PATCH = handle(async ({ req, user, params }) => updateDocType(user, params.id, await req.json()));
export const DELETE = handle(async ({ user, params }) => deleteDocType(user, params.id));
