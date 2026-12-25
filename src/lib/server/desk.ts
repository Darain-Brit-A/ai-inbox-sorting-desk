import { mapLimit } from "@/lib/mail/gmail";
import { toMeta } from "@/lib/mail/mime";
import type { MailProvider } from "@/lib/mail/provider";
import { aiSource, classify } from "@/lib/ai";
import type { Category, Thread } from "@/lib/types";
import {
  getAutoArchive,
  getClassification,
  hasAutoAction,
  needsClassification,
  recordAutoAction,
  saveClassification,
  saveThreads,
} from "./store";

/**
 * Classifies the given conversations and applies the person's auto-archive
 * rules. With no rules configured, nothing in the mailbox changes.
 */
export async function analyse(userId: string, mail: MailProvider, ids: string[], force = false) {
  const threads: Thread[] = await mapLimit(ids, 6, (id) => mail.getThread(id));
  const metas = threads.map((t) => toMeta(t, mail.address));
  saveThreads(userId, metas);

  const stale = threads.filter((_, i) => force || needsClassification(userId, metas[i]));
  // When results can move mail, each conversation gets its own request, so text
  // in one email cannot steer how another is sorted.
  const batches = getAutoArchive(userId).length && aiSource(mail.address) === "claude" ? stale.map((t) => [t]) : [stale];
  const outcomes = await mapLimit(batches, 3, (batch) => classify(batch, mail.address));
  const results = new Map(outcomes.flatMap((o) => [...o.results]));
  const warning = outcomes.find((o) => o.warning)?.warning ?? null;
  for (const meta of metas) {
    const found = results.get(meta.id);
    if (found) saveClassification(userId, meta.id, meta.lastMessageId, found.result, found.source);
  }

  const archived = await applyAutoArchive(userId, mail, metas.map((m) => m.id), threads);
  return { warning, archived };
}

async function applyAutoArchive(userId: string, mail: MailProvider, ids: string[], threads: Thread[]) {
  const rules = getAutoArchive(userId);
  const archived: string[] = [];
  if (!rules.length) return archived;
  for (const thread of threads.filter((t) => ids.includes(t.id))) {
    const meta = toMeta(thread, mail.address);
    const c = getClassification(userId, thread.id);
    if (!c || !meta.inInbox || meta.starred || hasAutoAction(userId, thread.id)) continue;
    // Never move mail on a stand-in keyword guess while Claude is the chosen classifier.
    if (aiSource(mail.address) === "claude" && c.source === "rules" && !c.overridden) continue;
    const category = c.categories.find((x) => rules.includes(x));
    // Anything also marked urgent or important stays put.
    const protectedBy: Category[] = ["urgent", "important"];
    if (!category || c.categories.some((x) => protectedBy.includes(x) && !rules.includes(x))) continue;
    await mail.modifyThread(thread.id, [], ["INBOX"]);
    recordAutoAction(userId, thread.id, meta.subject, category);
    saveThreads(userId, [{ ...meta, inInbox: false, labelIds: meta.labelIds.filter((l) => l !== "INBOX") }]);
    archived.push(thread.id);
  }
  return archived;
}
