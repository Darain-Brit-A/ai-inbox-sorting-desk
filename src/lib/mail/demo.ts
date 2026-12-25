import { db } from "@/lib/server/db";
import { AppError } from "@/lib/server/errors";
import { randomToken } from "@/lib/server/crypto";
import type { Label, Thread } from "@/lib/types";
import { DEMO_ADDRESS, demoThreads } from "./demo-data";
import { toMeta } from "./mime";
import type { DraftInput, MailProvider } from "./provider";

interface State {
  threads: Thread[];
  labels: Label[];
  drafts: Record<string, DraftInput>;
}

const SYSTEM: Label[] = ["INBOX", "SENT", "UNREAD", "STARRED", "IMPORTANT"].map((id) => ({ id, name: id, type: "system" }));

/** A sample mailbox that behaves like Gmail, kept in SQLite per demo session. */
export class DemoProvider implements MailProvider {
  address = DEMO_ADDRESS;
  constructor(private userId: string) {}

  private load(): State {
    const row = db().prepare("SELECT demo_state FROM users WHERE id = ?").get(this.userId) as unknown as
      | { demo_state: string | null }
      | undefined;
    if (row?.demo_state) return JSON.parse(row.demo_state);
    const state: State = { threads: demoThreads(), labels: [{ id: "L-clients", name: "Clients", type: "user" }], drafts: {} };
    this.save(state);
    return state;
  }

  private save(state: State) {
    db().prepare("UPDATE users SET demo_state = ? WHERE id = ?").run(JSON.stringify(state), this.userId);
  }

  async listThreads(opts: { q?: string; labelId?: string; pageToken?: string; max?: number }) {
    let q = (opts.q ?? "").toLowerCase();
    const sentOnly = /\bin:sent\b/.test(q);
    // Gmail operators other than in:sent are ignored here.
    q = q.replace(/\b\w+:\S+/g, "").trim();
    const matches = this.load()
      .threads.filter((t) => {
        const meta = toMeta(t, this.address);
        if (opts.labelId && !meta.labelIds.includes(opts.labelId)) return false;
        if (sentOnly && !meta.labelIds.includes("SENT")) return false;
        const text = t.messages.map((m) => `${m.from} ${m.subject} ${m.body}`).join(" ").toLowerCase();
        return q.split(/\s+/).every((word) => text.includes(word));
      })
      .map((t) => toMeta(t, this.address))
      .sort((a, b) => b.date - a.date);
    const start = Number(opts.pageToken ?? 0) || 0;
    const end = start + (opts.max ?? 25);
    return { threads: matches.slice(start, end), nextPageToken: end < matches.length ? String(end) : null };
  }

  private find(state: State, id: string): Thread {
    const thread = state.threads.find((t) => t.id === id);
    if (!thread) throw new AppError("That conversation no longer exists.", 404, "not_found");
    return thread;
  }

  async getThread(id: string) {
    return this.find(this.load(), id);
  }

  async modifyThread(id: string, add: string[], remove: string[]) {
    const state = this.load();
    for (const m of this.find(state, id).messages) {
      m.labelIds = [...new Set([...m.labelIds, ...add])].filter((l) => !remove.includes(l));
    }
    this.save(state);
  }

  async unreadCount() {
    const metas = this.load().threads.map((t) => toMeta(t, this.address));
    return metas.filter((m) => m.inInbox && m.unread).length;
  }

  async listLabels() {
    return [...SYSTEM, ...this.load().labels];
  }

  private assertUnique(state: State, name: string) {
    if (state.labels.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      throw new AppError("A label with that name already exists.", 409, "conflict");
    }
  }

  async createLabel(name: string) {
    const state = this.load();
    this.assertUnique(state, name);
    if (state.labels.length >= 50) throw new AppError("The sample mailbox holds at most 50 labels.");
    const label: Label = { id: `L-${randomToken(8)}`, name, type: "user" };
    state.labels.push(label);
    this.save(state);
    return label;
  }

  async renameLabel(id: string, name: string) {
    const state = this.load();
    const label = state.labels.find((l) => l.id === id);
    if (!label) throw new AppError("Label not found.", 404, "not_found");
    this.assertUnique(state, name);
    label.name = name;
    this.save(state);
    return label;
  }

  async deleteLabel(id: string) {
    const state = this.load();
    if (!state.labels.some((l) => l.id === id)) throw new AppError("Label not found.", 404, "not_found");
    state.labels = state.labels.filter((l) => l.id !== id);
    for (const t of state.threads) for (const m of t.messages) m.labelIds = m.labelIds.filter((l) => l !== id);
    this.save(state);
  }

  async saveDraft(draft: DraftInput) {
    const state = this.load();
    this.find(state, draft.threadId);
    const draftId = draft.draftId ?? `d-${randomToken(8)}`;
    state.drafts[draftId] = draft;
    this.save(state);
    return { draftId };
  }
}
