import { z } from "zod";
import { mailFor } from "@/lib/mail";
import { toMeta } from "@/lib/mail/mime";
import { AppError } from "@/lib/server/errors";
import { readBody, route } from "@/lib/server/http";
import { canUndo, markUndone, saveThreads } from "@/lib/server/store";

export const POST = route(async (req, user) => {
  const { threadId } = await readBody(req, z.object({ threadId: z.string().min(1).max(100) }));
  if (!canUndo(user.id, threadId)) {
    throw new AppError("Nothing to undo.", 404, "not_found");
  }
  const mail = mailFor(user);
  await mail.modifyThread(threadId, ["INBOX"], []);
  markUndone(user.id, threadId);
  saveThreads(user.id, [toMeta(await mail.getThread(threadId), mail.address)]);
});
