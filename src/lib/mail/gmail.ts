import { accessToken } from "@/lib/google/oauth";
import { AppError } from "@/lib/server/errors";
import type { Label } from "@/lib/types";
import { buildRawMessage, parseMessage, toMeta, type GmailMessage, type GmailPart } from "./mime";
import type { MailProvider } from "./provider";

const BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

/** Runs `fn` over `items` a few at a time to stay inside Gmail's per-user quota. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]);
      }
    }),
  );
  return results;
}

export class GmailProvider implements MailProvider {
  constructor(
    private userId: string,
    public address: string,
    private getToken: (userId: string) => Promise<string> = accessToken,
    private retryDelayMs = 500,
  ) {}

  private async call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const method = init.method ?? "GET";
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${BASE}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${await this.getToken(this.userId)}`,
          ...(init.body ? { "content-type": "application/json" } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
      const detail = await res.text();
      const limited = res.status === 429 || (res.status === 403 && /rateLimitExceeded/i.test(detail));
      // Retrying a POST after a 5xx could create a second draft or label.
      if (attempt < 2 && (limited || (method === "GET" && res.status >= 500))) {
        await new Promise((r) => setTimeout(r, this.retryDelayMs * 2 ** attempt));
        continue;
      }
      if (limited) throw new AppError("Gmail is rate limiting requests. Try again shortly.", 429, "rate_limit");
      if (res.status === 401) throw new AppError("Gmail access expired. Connect Gmail again.", 401, "reauth");
      if (res.status === 404) throw new AppError("That item no longer exists in Gmail.", 404, "not_found");
      if (res.status === 409) throw new AppError("A label with that name already exists.", 409, "conflict");
      if (res.status === 400) throw new AppError("Gmail rejected the request.", 400, "gmail");
      throw new AppError(`Gmail request failed (${res.status}).`, 502, "gmail");
    }
  }

  async listThreads(opts: { q?: string; labelId?: string; pageToken?: string; max?: number }) {
    const params = new URLSearchParams({ maxResults: String(opts.max ?? 25) });
    if (opts.q) params.set("q", opts.q);
    if (opts.labelId) params.set("labelIds", opts.labelId);
    if (opts.pageToken) params.set("pageToken", opts.pageToken);
    const data = await this.call<{ threads?: { id: string }[]; nextPageToken?: string }>(`/threads?${params}`);
    const headers = ["From", "To", "Subject", "Date"].map((h) => `&metadataHeaders=${h}`).join("");
    const threads = await mapLimit(data.threads ?? [], 6, async ({ id }) => {
      const t = await this.call<{ messages: GmailMessage[] }>(`/threads/${encodeURIComponent(id)}?format=metadata${headers}`);
      return toMeta({ id, messages: t.messages.map(parseMessage) }, this.address);
    });
    return { threads, nextPageToken: data.nextPageToken ?? null };
  }

  async getThread(id: string) {
    const t = await this.call<{ messages: GmailMessage[] }>(`/threads/${encodeURIComponent(id)}?format=full`);
    await mapLimit(t.messages, 4, (m) => this.fillLargeBodies(m.id, m.payload));
    return { id, messages: t.messages.map(parseMessage) };
  }

  /** Gmail leaves long text bodies out of the thread and serves them separately. */
  private async fillLargeBodies(messageId: string, part: GmailPart | undefined): Promise<void> {
    if (!part) return;
    const isText = part.mimeType === "text/plain" || part.mimeType === "text/html";
    if (isText && !part.filename && !part.body?.data && part.body?.attachmentId) {
      const res = await this.call<{ data: string }>(
        `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(part.body.attachmentId)}`,
      );
      part.body.data = res.data;
    }
    for (const child of part.parts ?? []) await this.fillLargeBodies(messageId, child);
  }

  async modifyThread(id: string, add: string[], remove: string[]) {
    await this.call(`/threads/${encodeURIComponent(id)}/modify`, {
      method: "POST",
      body: { addLabelIds: add, removeLabelIds: remove },
    });
  }

  async unreadCount() {
    const label = await this.call<{ threadsUnread?: number }>("/labels/INBOX");
    return label.threadsUnread ?? 0;
  }

  async listLabels() {
    const data = await this.call<{ labels?: Label[] }>("/labels");
    return (data.labels ?? []).map((l) => ({ id: l.id, name: l.name, type: l.type }));
  }

  async createLabel(name: string) {
    const l = await this.call<Label>("/labels", { method: "POST", body: { name } });
    return { id: l.id, name: l.name, type: "user" as const };
  }

  async renameLabel(id: string, name: string) {
    const l = await this.call<Label>(`/labels/${encodeURIComponent(id)}`, { method: "PATCH", body: { name } });
    return { id: l.id, name: l.name, type: "user" as const };
  }

  /** Removes the label only; the messages that carried it are kept. */
  async deleteLabel(id: string) {
    await this.call(`/labels/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  async saveDraft(d: Parameters<MailProvider["saveDraft"]>[0]) {
    const body = { message: { threadId: d.threadId, raw: buildRawMessage(d) } };
    const res = await this.call<{ id: string }>(d.draftId ? `/drafts/${encodeURIComponent(d.draftId)}` : "/drafts", {
      method: d.draftId ? "PUT" : "POST",
      body,
    });
    return { draftId: res.id };
  }
}
