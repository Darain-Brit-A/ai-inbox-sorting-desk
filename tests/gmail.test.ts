import { afterEach, describe, expect, it, vi } from "vitest";
import { GmailProvider } from "@/lib/mail/gmail";
import { buildRawMessage, htmlToText, parseMessage } from "@/lib/mail/mime";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const provider = () => new GmailProvider("u", "me@example.com", async () => "token", 0);
const message = (from: string, labels: string[]) => ({
  id: "m1",
  threadId: "t1",
  labelIds: labels,
  snippet: "Hi &amp; bye",
  internalDate: "1700000000000",
  payload: { headers: [{ name: "From", value: from }, { name: "Subject", value: "Hello" }] },
});

afterEach(() => vi.unstubAllGlobals());

describe("Gmail provider", () => {
  it("lists conversations with search and pagination", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("/threads?")
        ? json({ threads: [{ id: "t1" }], nextPageToken: "p2" })
        : json({ messages: [message("Ann <ann@example.com>", ["INBOX", "UNREAD"])] }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const out = await provider().listThreads({ q: "from:ann", labelId: "INBOX", pageToken: "p1" });
    const listUrl = new URL(fetchMock.mock.calls[0][0]);
    expect(listUrl.searchParams.get("q")).toBe("from:ann");
    expect(listUrl.searchParams.get("pageToken")).toBe("p1");
    expect(out.nextPageToken).toBe("p2");
    expect(out.threads[0]).toMatchObject({ subject: "Hello", snippet: "Hi & bye", unread: true, inInbox: true, lastFromMe: false });
  });

  it("sends label changes", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json({}));
    vi.stubGlobal("fetch", fetchMock);
    await provider().modifyThread("t1", [], ["UNREAD"]);
    expect(fetchMock.mock.calls[0][0]).toContain("/threads/t1/modify");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ addLabelIds: [], removeLabelIds: ["UNREAD"] });
  });

  it("creates, renames and deletes labels", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "DELETE" ? new Response(null, { status: 204 }) : json({ id: "L1", name: "Clients" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await provider().createLabel("Clients");
    await provider().renameLabel("L1", "Customers");
    await provider().deleteLabel("L1");
    expect(fetchMock.mock.calls.map((c) => c[1]?.method)).toEqual(["POST", "PATCH", "DELETE"]);
  });

  it("saves a draft through the drafts endpoint and never the send endpoint", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json({ id: "d1" }));
    vi.stubGlobal("fetch", fetchMock);
    const draft = { threadId: "t1", to: "ann@example.com", subject: "Re: Hello", body: "Sure", inReplyTo: "<a@x>", references: "<a@x>" };
    await provider().saveDraft(draft);
    await provider().saveDraft({ ...draft, draftId: "d1" });
    expect(fetchMock.mock.calls.map((c) => [c[1]?.method, new URL(c[0]).pathname.split("/me")[1]])).toEqual([
      ["POST", "/drafts"],
      ["PUT", "/drafts/d1"],
    ]);
  });

  it("retries rate limits, then explains", async () => {
    const fetchMock = vi.fn(async () => json({ error: "rateLimitExceeded" }, 429));
    vi.stubGlobal("fetch", fetchMock);
    await expect(provider().unreadCount()).rejects.toMatchObject({ status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not repeat a write after a server error", async () => {
    const fetchMock = vi.fn(async () => json({}, 500));
    vi.stubGlobal("fetch", fetchMock);
    await expect(provider().createLabel("x")).rejects.toMatchObject({ status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [401, "reauth"],
    [404, "not_found"],
    [409, "conflict"],
  ])("maps %i to %s", async (status, code) => {
    vi.stubGlobal("fetch", vi.fn(async () => json({}, status)));
    await expect(provider().getThread("t1")).rejects.toMatchObject({ code });
  });
});

describe("MIME handling", () => {
  it("prefers plain text and strips markup from HTML-only mail", () => {
    const parsed = parseMessage({
      id: "1",
      threadId: "1",
      payload: { mimeType: "multipart/alternative", parts: [{ mimeType: "text/html", body: { data: b64("<p>Hello<script>steal()</script></p><img src=x>") } }] },
    });
    expect(parsed.body).toBe("Hello");
    expect(htmlToText("a &lt;b&gt; &#39;c&#39;")).toBe("a <b> 'c'");
  });

  it("cannot be tricked into adding headers", () => {
    const raw = Buffer.from(
      buildRawMessage({ to: "a@example.com\r\nBcc: evil@example.com", subject: "Hi\nBcc: evil@example.com", body: "x" }),
      "base64url",
    ).toString();
    expect(raw.split("\r\n\r\n")[0].split("\r\n").some((l) => l.startsWith("Bcc:"))).toBe(false);
  });

  it("encodes non-ASCII subjects, names and bodies", () => {
    const raw = Buffer.from(buildRawMessage({ to: "Zoë <zoe@example.com>", subject: "Café", body: "naïve" }), "base64url").toString();
    expect(raw).toContain("To: =?UTF-8?B?");
    expect(raw).toContain("<zoe@example.com>");
    expect(raw).toContain("Subject: =?UTF-8?B?");
    expect(Buffer.from(raw.split("\r\n\r\n")[1], "base64").toString()).toBe("naïve");
  });
});
