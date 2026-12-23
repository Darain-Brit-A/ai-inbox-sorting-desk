import { mailFor } from "@/lib/mail";
import { isLive, toMeta } from "@/lib/mail/mime";
import { route } from "@/lib/server/http";
import { getClassification, getDraftId, getSummary, saveThreads } from "@/lib/server/store";

export const GET = route<{ id: string }>(async (_req, user, { id }) => {
  const mail = mailFor(user);
  const thread = await mail.getThread(id);
  const meta = toMeta(thread, mail.address);
  saveThreads(user.id, [meta]);
  return {
    messages: thread.messages.filter(isLive),
    meta: { ...meta, classification: getClassification(user.id, id) },
    summary: getSummary(user.id, id, meta.lastMessageId),
    hasDraft: Boolean(getDraftId(user.id, id)),
  };
});
