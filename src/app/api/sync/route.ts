import { mailFor } from "@/lib/mail";
import { analyse } from "@/lib/server/desk";
import { rateLimit, route } from "@/lib/server/http";
import { cachedThreads, deleteThreads, needsClassification, saveThreads } from "@/lib/server/store";

/** Pulls recent mail and sorts whatever is new, so the dashboard reflects the mailbox. */
export const POST = route(async (_req, user) => {
  rateLimit(`sync:${user.id}`, 6);
  const mail = mailFor(user);
  const [inbox, sent] = await Promise.all([
    mail.listThreads({ labelId: "INBOX", max: 50 }),
    mail.listThreads({ q: "in:sent older_than:3d newer_than:30d", max: 50 }),
  ]);
  const found = new Map([...sent.threads, ...inbox.threads].map((t) => [t.id, t]));

  // Drop rows this sync did not return: they may have been archived or trashed in Gmail,
  // or aged out of the follow-up window. Manual categories are kept separately.
  deleteThreads(user.id, cachedThreads(user.id, -1).filter((t) => !found.has(t.id)).map((t) => t.id));
  saveThreads(user.id, [...found.values()]);

  const stale = [...found.values()].filter((m) => needsClassification(user.id, m)).map((m) => m.id);
  let warning: string | null = null;
  let archived = 0;
  for (let i = 0; i < stale.length; i += 20) {
    const res = await analyse(user.id, mail, stale.slice(i, i + 20));
    warning ??= res.warning;
    archived += res.archived.length;
  }
  return { synced: found.size, classified: stale.length, archived, warning };
});
