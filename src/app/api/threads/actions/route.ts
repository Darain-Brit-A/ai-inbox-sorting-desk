import { z } from "zod";
import { mailFor } from "@/lib/mail";
import { mapLimit } from "@/lib/mail/gmail";
import { toMeta } from "@/lib/mail/mime";
import { readBody, route } from "@/lib/server/http";
import { saveThreads } from "@/lib/server/store";

const ACTIONS = {
  archive: [[], ["INBOX"]],
  unarchive: [["INBOX"], []],
  read: [[], ["UNREAD"]],
  unread: [["UNREAD"], []],
  star: [["STARRED"], []],
  unstar: [[], ["STARRED"]],
} as const;

const Body = z.object({
  ids: z.array(z.string().min(1).max(100)).min(1).max(100),
  action: z.enum(["archive", "unarchive", "read", "unread", "star", "unstar", "addLabel", "removeLabel"]),
  labelId: z.string().max(200).optional(),
});

export const POST = route(async (req, user) => {
  const { ids, action, labelId } = await readBody(req, Body);
  const mail = mailFor(user);
  let add: string[];
  let remove: string[];
  if (action === "addLabel" || action === "removeLabel") {
    // Only the person's own labels: never TRASH or SPAM through this door.
    const label = (await mail.listLabels()).find((l) => l.id === labelId && l.type === "user");
    if (!label) return { done: [], failed: ids, error: "Choose one of your labels." };
    add = action === "addLabel" ? [label.id] : [];
    remove = action === "removeLabel" ? [label.id] : [];
  } else {
    add = [...ACTIONS[action][0]];
    remove = [...ACTIONS[action][1]];
  }

  const done: string[] = [];
  const failed: string[] = [];
  let error: string | null = null;
  await mapLimit(ids, 5, async (id) => {
    try {
      await mail.modifyThread(id, add, remove);
      done.push(id);
    } catch (e) {
      failed.push(id);
      error = e instanceof Error ? e.message : "Failed";
    }
  });
  // Refresh the cached state the dashboard is built from.
  await mapLimit(done, 5, async (id) => {
    try {
      saveThreads(user.id, [toMeta(await mail.getThread(id), mail.address)]);
    } catch {
      // The change itself succeeded; the cache catches up on the next sync.
    }
  });
  return { done, failed, error };
});
