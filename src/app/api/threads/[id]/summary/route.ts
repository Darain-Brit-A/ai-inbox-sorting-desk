import { summarize } from "@/lib/ai";
import { mailFor } from "@/lib/mail";
import { toMeta } from "@/lib/mail/mime";
import { rateLimit, route } from "@/lib/server/http";
import { getSummary, saveSummary } from "@/lib/server/store";

export const POST = route<{ id: string }>(async (_req, user, { id }) => {
  const mail = mailFor(user);
  const thread = await mail.getThread(id);
  const { lastMessageId } = toMeta(thread, mail.address);
  const cached = getSummary(user.id, id, lastMessageId);
  if (cached) return { summary: cached };
  rateLimit(`ai:${user.id}`, 20);
  const summary = await summarize(thread, mail.address);
  saveSummary(user.id, id, lastMessageId, summary);
  return { summary };
});
