import type { Label, Thread, ThreadMeta } from "@/lib/types";

export interface ListResult {
  threads: ThreadMeta[];
  nextPageToken: string | null;
}

export interface DraftInput {
  threadId: string;
  to: string;
  subject: string;
  body: string;
  inReplyTo: string;
  references: string;
  draftId?: string;
}

/** Everything the app can do to a mailbox. Deliberately has no send and no delete-mail. */
export interface MailProvider {
  address: string;
  listThreads(opts: { q?: string; labelId?: string; pageToken?: string; max?: number }): Promise<ListResult>;
  getThread(id: string): Promise<Thread>;
  modifyThread(id: string, add: string[], remove: string[]): Promise<void>;
  unreadCount(): Promise<number>;
  listLabels(): Promise<Label[]>;
  createLabel(name: string): Promise<Label>;
  renameLabel(id: string, name: string): Promise<Label>;
  deleteLabel(id: string): Promise<void>;
  saveDraft(draft: DraftInput): Promise<{ draftId: string }>;
}
