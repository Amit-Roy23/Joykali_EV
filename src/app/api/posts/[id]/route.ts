import { handle } from "@/lib/route";
import { deletePost, savePost } from "@/services/postService";
import { postHolders } from "@/services/postHandoverService";

/** The post with its current, leaving and former holders and past hand-overs. */
export const GET = handle(async ({ params }) => postHolders(params.id), "employee.view");
export const PATCH = handle(async ({ req, user, params }) => savePost(user, await req.json(), params.id), "employee.manage");
export const DELETE = handle(async ({ user, params }) => deletePost(user, params.id), "employee.manage");
