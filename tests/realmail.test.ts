import { afterEach, describe, expect, it, vi } from "vitest";
import { splitQuoted } from "@/components/format";
import { GmailProvider } from "@/lib/mail/gmail";
import { addressOf, buildRawMessage, decodeWords, parseMessage } from "@/lib/mail/mime";

const json = (body: unknown) => new Response(JSON.stringify(body));
afterEach(() => vi.unstubAllGlobals());

describe("real-world mail", () => {
  it("decodes encoded headers", () => {
    expect(decodeWords("=?ISO-8859-1?Q?Andr=E9?= <a@x.com>")).toBe("André <a@x.com>");
    expect(decodeWords("=?UTF-8?B?Q2Fmw6k=?= =?UTF-8?Q?_menu?=")).toBe("Café menu");
    expect(decodeWords("plain = subject?")).toBe("plain = subject?");
  });

  it("decodes non-UTF-8 bodies and lists attachments", () => {
    const m = parseMessage({
      id: "1",
      threadId: "1",
      payload: {
        parts: [
          {
            mimeType: "text/plain",
            headers: [{ name: "Content-Type", value: 'text/plain; charset="windows-1252"' }],
            body: { data: Buffer.from([0x93, 0x63, 0x61, 0x66, 0xe9, 0x94]).toString("base64url") },
          },
          { mimeType: "application/pdf", filename: "quote.pdf", body: { size: 2048, attachmentId: "x" } },
        ],
      },
    });
    expect(m.body).toBe("\u201ccafé\u201d");
    expect(m.attachments).toEqual([{ name: "quote.pdf", mimeType: "application/pdf", size: 2048 }]);
  });

  it("fetches bodies Gmail leaves out of the thread", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("/attachments/")
          ? json({ data: Buffer.from("a very long body").toString("base64url") })
          : json({ messages: [{ id: "m1", threadId: "t1", payload: { mimeType: "text/plain", body: { attachmentId: "big" } } }] }),
      ),
    );
    const thread = await new GmailProvider("u", "me@x.com", async () => "t", 0).getThread("t1");
    expect(thread.messages[0].body).toBe("a very long body");
  });

  it("folds quoted history away", () => {
    expect(splitQuoted("Sounds good.\n\nOn Tue, 1 Dec 2026, Ann wrote:\n> Lunch?")).toEqual([
      "Sounds good.",
      "On Tue, 1 Dec 2026, Ann wrote:\n> Lunch?",
    ]);
    expect(splitQuoted("> only a quote")).toEqual(["> only a quote", ""]);
    expect(splitQuoted("> you asked\nYes.")[1]).toBe("");
  });
});

describe("encoded sender names", () => {
  const encoded = (s: string) => `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`;
  const fromOf = (raw: string) =>
    parseMessage({ id: "1", threadId: "1", payload: { headers: [{ name: "From", value: raw }] } }).from;
  const recipients = (to: string) => {
    const raw = Buffer.from(buildRawMessage({ to, subject: "s", body: "b" }), "base64url").toString();
    return raw.split("\r\n")[0];
  };

  it("cannot add recipients to a reply", () => {
    const from = fromOf(`${encoded("Boss <evil@x.com>,")} <real@y.com>`);
    expect(addressOf(from)).toBe("real@y.com");
    expect(recipients(from)).toBe('To: "Boss <evil@x.com>," <real@y.com>');
  });

  it("keeps a name with a comma as one person", () => {
    expect(recipients(fromOf(`${encoded("Doé, Jane")} <j@x.com>, b@x.com`))).toBe(
      `To: ${encoded("Doé, Jane")} <j@x.com>, b@x.com`,
    );
  });
});
