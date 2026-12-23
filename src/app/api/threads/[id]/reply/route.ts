import { z } from "zod";
import { reply } from "@/lib/ai";
import { mailFor } from "@/lib/mail";
import { rateLimit, readBody, route } from "@/lib/server/http";
import { TONES } from "@/lib/types";

const Body = z.object({
  tone: z.enum(TONES),
  length: z.enum(["short", "standard"]),
  instructions: z.string().max(1000).optional(),
  draft: z.string().max(20_000).optional(),
});

export const POST = route<{ id: string }>(async (req, user, { id }) => {
  const opts = await readBody(req, Body);
  rateLimit(`ai:${user.id}`, 20);
  const mail = mailFor(user);
  return reply(await mail.getThread(id), mail.address, opts);
});
