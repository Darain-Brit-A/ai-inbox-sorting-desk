import { z } from "zod";
import { revokeAndForget } from "@/lib/google/oauth";
import { db } from "@/lib/server/db";
import { readBody, route } from "@/lib/server/http";
import { endSession } from "@/lib/server/session";

/** `disconnect` also revokes Google access and erases everything stored for the account. */
export const POST = route(async (req, user) => {
  const { disconnect } = await readBody(req, z.object({ disconnect: z.boolean().default(false) }));
  await endSession();
  if (disconnect && user.kind === "google") await revokeAndForget(user.id);
  else if (user.kind === "demo") db().prepare("DELETE FROM users WHERE id = ?").run(user.id);
});
