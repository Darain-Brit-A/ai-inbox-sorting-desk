import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { env } from "./env";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('google','demo')),
  tokens TEXT,               -- AES-256-GCM encrypted OAuth tokens
  demo_state TEXT,           -- sample mailbox (demo accounts only)
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
-- Cached headers and preview only; message bodies are never stored.
CREATE TABLE IF NOT EXISTS threads (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  meta TEXT NOT NULL,
  date INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS classifications (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  thread_id TEXT NOT NULL,
  last_message_id TEXT NOT NULL,
  ai TEXT NOT NULL,          -- what the classifier said
  user_categories TEXT,      -- manual override; NULL means "use the AI result"
  source TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, thread_id)
);
CREATE TABLE IF NOT EXISTS summaries (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  thread_id TEXT NOT NULL,
  last_message_id TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user_id, thread_id)
);
-- Which Gmail draft belongs to a conversation, so saving again updates it.
CREATE TABLE IF NOT EXISTS drafts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  thread_id TEXT NOT NULL,
  draft_id TEXT NOT NULL,
  PRIMARY KEY (user_id, thread_id)
);
-- Conversations the owner marked done or snoozed. Lives only in this app.
CREATE TABLE IF NOT EXISTS triage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  thread_id TEXT NOT NULL,
  last_message_id TEXT NOT NULL,
  until INTEGER,
  PRIMARY KEY (user_id, thread_id)
);
CREATE TABLE IF NOT EXISTS settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  auto_archive TEXT NOT NULL DEFAULT '[]'
);
-- What auto-archive did, so it can be undone. A thread is auto-archived at most once.
CREATE TABLE IF NOT EXISTS auto_actions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  thread_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  category TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  undone INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, thread_id)
);
`;

const globalForDb = globalThis as unknown as { deskDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (!globalForDb.deskDb) {
    const file = env.databasePath;
    if (file !== ":memory:") mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    const conn = new DatabaseSync(file);
    conn.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
    conn.exec(SCHEMA);
    globalForDb.deskDb = conn;
  }
  return globalForDb.deskDb;
}
