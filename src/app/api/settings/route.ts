import { z } from "zod";
import { aiSource } from "@/lib/ai";
import { readBody, route } from "@/lib/server/http";
import { getAutoArchive, listAutoActions, setAutoArchive } from "@/lib/server/store";

/** Urgent and important mail can never be auto-archived. */
const Body = z.object({
  autoArchive: z.array(z.enum(["promotions", "newsletters", "low_priority", "spam"])).max(4),
});

export const GET = route(async (_req, user) => ({
  autoArchive: getAutoArchive(user.id),
  actions: listAutoActions(user.id),
  ai: aiSource(user.email),
}));

export const PUT = route(async (req, user) => {
  const { autoArchive } = await readBody(req, Body);
  setAutoArchive(user.id, autoArchive);
  return { autoArchive };
});
