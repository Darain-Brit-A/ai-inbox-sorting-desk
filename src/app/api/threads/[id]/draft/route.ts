import { z } from "zod";
import { mailFor } from "@/lib/mail";
import { isLive, isMine } from "@/lib/mail/mime";
import type { DraftInput } from "@/lib/mail/provider";
import { AppError } from "@/lib/server/errors";
import { readBody, route } from "@/lib/server/http";
import { getDraftId, saveDraftId } from "@/lib/server/store";

const Body = z.object({ body: z.string().trim().min(1).max(50_000) });

/** Saves a Gmail draft. Nothing here can send it. */
export const POST = route<{ id: string }>(async (req, user, { id }) => {
  const { body } = await readBody(req, Body);
  const mail = mailFor(user);
  const thread = await mail.getThread(id);
  const messages = thread.messages.filter(isLive);
  const last = messages[messages.length - 1];
  if (!last) throw new AppError("Nothing to reply to.", 404, "not_found");
  // Recipient and subject come from the conversation, not from the client or the model.
  const to = isMine(last, mail.address) ? last.to : last.replyTo || last.from;
  const subject = /^re:/i.test(last.subject) ? last.subject : `Re: ${last.subject}`;
  const input: DraftInput = {
    threadId: id,
    to,
    subject,
    body,
    draftId: getDraftId(user.id, id),
    inReplyTo: last.messageIdHeader,
    references: [last.references, last.messageIdHeader].filter(Boolean).join(" "),
  };
  let saved: { draftId: string };
  try {
    saved = await mail.saveDraft(input);
  } catch (error) {
    // The earlier draft was sent or discarded in Gmail: start a new one.
    if (!(input.draftId && error instanceof AppError && error.code === "not_found")) throw error;
    saved = await mail.saveDraft({ ...input, draftId: undefined });
  }
  saveDraftId(user.id, id, saved.draftId);
  return { ...saved, to, subject };
});
