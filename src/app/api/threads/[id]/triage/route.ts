import { z } from "zod";
import { mailFor } from "@/lib/mail";
import { toMeta } from "@/lib/mail/mime";
import { readBody, route } from "@/lib/server/http";
import { getTriage, saveThreads, setTriage } from "@/lib/server/store";

const MAX_SNOOZE_MS = 90 * 86_400_000;

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("done") }),
  z.object({ action: z.literal("clear") }),
  z.object({
    action: z.literal("snooze"),
    until: z.number().int().refine((t) => t > Date.now() && t < Date.now() + MAX_SNOOZE_MS, "Choose a time in the next 90 days."),
  }),
]);

/** Changes only what this app shows; the mailbox is untouched. */
export const PUT = route<{ id: string }>(async (req, user, { id }) => {
  const body = await readBody(req, Body);
  const mail = mailFor(user);
  const meta = toMeta(await mail.getThread(id), mail.address);
  saveThreads(user.id, [meta]);
  setTriage(user.id, meta, body.action === "clear" ? null : { until: body.action === "snooze" ? body.until : null });
  return { handled: getTriage(user.id, meta) };
});
