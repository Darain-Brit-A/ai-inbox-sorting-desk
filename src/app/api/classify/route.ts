import { z } from "zod";
import { mailFor } from "@/lib/mail";
import { analyse } from "@/lib/server/desk";
import { rateLimit, readBody, route } from "@/lib/server/http";
import { getClassification } from "@/lib/server/store";

const Body = z.object({ ids: z.array(z.string().min(1).max(100)).min(1).max(25), force: z.boolean().default(false) });

export const POST = route(async (req, user) => {
  const { ids, force } = await readBody(req, Body);
  rateLimit(`classify:${user.id}`, 30);
  const { warning, archived } = await analyse(user.id, mailFor(user), ids, force);
  return {
    classifications: Object.fromEntries(ids.map((id) => [id, getClassification(user.id, id)])),
    archived,
    warning,
  };
});
