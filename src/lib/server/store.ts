import type { Category, Classification, StoredClassification, Summary, ThreadMeta, ThreadRow, Triage } from "@/lib/types";
import { db } from "./db";
import { env } from "./env";

export function saveThreads(userId: string, metas: ThreadMeta[]) {
  const stmt = db().prepare(
    `INSERT INTO threads (user_id, id, meta, date) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id, id) DO UPDATE SET meta = excluded.meta, date = excluded.date`,
  );
  for (const m of metas) stmt.run(userId, m.id, JSON.stringify(m), m.date);
}

export function deleteThreads(userId: string, ids: string[]) {
  const stmt = db().prepare("DELETE FROM threads WHERE user_id = ? AND id = ?");
  for (const id of ids) stmt.run(userId, id);
}

interface ClassificationRow {
  thread_id: string;
  last_message_id: string;
  ai: string;
  user_categories: string | null;
  source: "claude" | "rules";
}

function toStored(row: ClassificationRow): StoredClassification {
  const ai = JSON.parse(row.ai) as Classification;
  const override = row.user_categories ? (JSON.parse(row.user_categories) as Category[]) : null;
  return {
    ...ai,
    categories: override ?? ai.categories,
    aiCategories: ai.categories,
    overridden: override !== null,
    source: row.source,
  };
}

function classificationRow(userId: string, threadId: string) {
  return db()
    .prepare("SELECT * FROM classifications WHERE user_id = ? AND thread_id = ?")
    .get(userId, threadId) as unknown as ClassificationRow | undefined;
}

/** Keyword results are only provisional when Claude is configured (it failed that time). */
const provisional = (userId: string, row: ClassificationRow) =>
  row.source === "rules" && env.claudeFor(userId.startsWith("demo-"));

export function getClassification(userId: string, threadId: string): StoredClassification | null {
  const row = classificationRow(userId, threadId);
  return row ? toStored(row) : null;
}

/** True when there is no result yet, or a newer message arrived since. */
export function needsClassification(userId: string, meta: ThreadMeta): boolean {
  const row = classificationRow(userId, meta.id);
  return !row || row.last_message_id !== meta.lastMessageId || provisional(userId, row);
}

/** Saves the classifier's answer. A manual override is never replaced. */
export function saveClassification(
  userId: string,
  threadId: string,
  lastMessageId: string,
  result: Classification,
  source: "claude" | "rules",
) {
  db()
    .prepare(
      `INSERT INTO classifications (user_id, thread_id, last_message_id, ai, source, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, thread_id) DO UPDATE SET
         last_message_id = excluded.last_message_id, ai = excluded.ai,
         source = excluded.source, updated_at = excluded.updated_at`,
    )
    .run(userId, threadId, lastMessageId, JSON.stringify(result), source, Date.now());
}

/** Pass null to drop the manual choice and go back to the AI result. */
export function setUserCategories(userId: string, threadId: string, categories: Category[] | null): boolean {
  const res = db()
    .prepare("UPDATE classifications SET user_categories = ?, updated_at = ? WHERE user_id = ? AND thread_id = ?")
    .run(categories ? JSON.stringify(categories) : null, Date.now(), userId, threadId);
  return res.changes > 0;
}

export function withClassifications(userId: string, metas: ThreadMeta[]): ThreadRow[] {
  return metas.map((m) => {
    const row = classificationRow(userId, m.id);
    return {
      ...m,
      classification: row ? { ...toStored(row), stale: row.last_message_id !== m.lastMessageId || provisional(userId, row) } : null,
      handled: getTriage(userId, m),
    };
  });
}

export function cachedThreads(userId: string, limit = 500): ThreadRow[] {
  const rows = db()
    .prepare("SELECT meta FROM threads WHERE user_id = ? ORDER BY date DESC LIMIT ?")
    .all(userId, limit) as unknown as { meta: string }[];
  return withClassifications(
    userId,
    rows.map((r) => JSON.parse(r.meta) as ThreadMeta),
  );
}

export function getSummary(userId: string, threadId: string, lastMessageId: string): (Summary & { source: string }) | null {
  const row = db()
    .prepare("SELECT data FROM summaries WHERE user_id = ? AND thread_id = ? AND last_message_id = ?")
    .get(userId, threadId, lastMessageId) as unknown as { data: string } | undefined;
  return row ? JSON.parse(row.data) : null;
}

export function saveSummary(userId: string, threadId: string, lastMessageId: string, data: Summary & { source: string }) {
  db()
    .prepare(
      `INSERT INTO summaries (user_id, thread_id, last_message_id, data) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id, thread_id) DO UPDATE SET last_message_id = excluded.last_message_id, data = excluded.data`,
    )
    .run(userId, threadId, lastMessageId, JSON.stringify(data));
}

export function getAutoArchive(userId: string): Category[] {
  const row = db().prepare("SELECT auto_archive FROM settings WHERE user_id = ?").get(userId) as unknown as
    | { auto_archive: string }
    | undefined;
  return row ? JSON.parse(row.auto_archive) : [];
}

export function setAutoArchive(userId: string, categories: Category[]) {
  db()
    .prepare(
      `INSERT INTO settings (user_id, auto_archive) VALUES (?, ?)
       ON CONFLICT (user_id) DO UPDATE SET auto_archive = excluded.auto_archive`,
    )
    .run(userId, JSON.stringify(categories));
}

export interface AutoAction {
  threadId: string;
  subject: string;
  category: Category;
  createdAt: number;
  undone: boolean;
}

export function hasAutoAction(userId: string, threadId: string): boolean {
  return Boolean(db().prepare("SELECT 1 FROM auto_actions WHERE user_id = ? AND thread_id = ?").get(userId, threadId));
}

export function recordAutoAction(userId: string, threadId: string, subject: string, category: Category) {
  db()
    .prepare(
      "INSERT OR IGNORE INTO auto_actions (user_id, thread_id, subject, category, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(userId, threadId, subject, category, Date.now());
}

export function markUndone(userId: string, threadId: string) {
  db().prepare("UPDATE auto_actions SET undone = 1 WHERE user_id = ? AND thread_id = ?").run(userId, threadId);
}

export function listAutoActions(userId: string): AutoAction[] {
  const rows = db()
    // Everything still undoable comes first.
    .prepare("SELECT * FROM auto_actions WHERE user_id = ? ORDER BY undone, created_at DESC LIMIT 500")
    .all(userId) as unknown as { thread_id: string; subject: string; category: Category; created_at: number; undone: number }[];
  return rows.map((r) => ({
    threadId: r.thread_id,
    subject: r.subject,
    category: r.category,
    createdAt: r.created_at,
    undone: Boolean(r.undone),
  }));
}

export function canUndo(userId: string, threadId: string): boolean {
  return Boolean(
    db().prepare("SELECT 1 FROM auto_actions WHERE user_id = ? AND thread_id = ? AND undone = 0").get(userId, threadId),
  );
}

export function getDraftId(userId: string, threadId: string): string | undefined {
  const row = db().prepare("SELECT draft_id FROM drafts WHERE user_id = ? AND thread_id = ?").get(userId, threadId) as unknown as
    | { draft_id: string }
    | undefined;
  return row?.draft_id;
}

export function saveDraftId(userId: string, threadId: string, draftId: string) {
  db()
    .prepare(
      `INSERT INTO drafts (user_id, thread_id, draft_id) VALUES (?, ?, ?)
       ON CONFLICT (user_id, thread_id) DO UPDATE SET draft_id = excluded.draft_id`,
    )
    .run(userId, threadId, draftId);
}

export function getTriage(userId: string, meta: ThreadMeta, now = Date.now()): Triage | null {
  const row = db()
    .prepare("SELECT last_message_id, until FROM triage WHERE user_id = ? AND thread_id = ?")
    .get(userId, meta.id) as unknown as { last_message_id: string; until: number | null } | undefined;
  if (!row || row.last_message_id !== meta.lastMessageId) return null;
  return row.until !== null && row.until <= now ? null : { until: row.until };
}

/** Pass null to bring the conversation back. */
export function setTriage(userId: string, meta: ThreadMeta, triage: Triage | null) {
  if (!triage) {
    db().prepare("DELETE FROM triage WHERE user_id = ? AND thread_id = ?").run(userId, meta.id);
    return;
  }
  db()
    .prepare(
      `INSERT INTO triage (user_id, thread_id, last_message_id, until) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id, thread_id) DO UPDATE SET last_message_id = excluded.last_message_id, until = excluded.until`,
    )
    .run(userId, meta.id, meta.lastMessageId, triage.until);
}
