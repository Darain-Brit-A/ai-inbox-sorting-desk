import { afterEach, describe, expect, it, vi } from "vitest";
import { accessToken, storeTokens } from "@/lib/google/oauth";
import { buildRawMessage, toMeta } from "@/lib/mail/mime";
import { db } from "@/lib/server/db";
import { demoThreads, DEMO_ADDRESS } from "@/lib/mail/demo-data";

const rawTo = (to: string) =>
  Buffer.from(buildRawMessage({ to, subject: "s", body: "b" }), "base64url").toString().split("\r\n")[0];

afterEach(() => vi.unstubAllGlobals());

describe("recipient headers", () => {
  it("keeps a quoted 'Last, First' name intact", () => {
    expect(rawTo('"Doe, Jane" <jane@x.com>')).toBe('To: "Doe, Jane" <jane@x.com>');
    expect(rawTo('"Doe, Jane" <jane@x.com>, bob@x.com')).toBe('To: "Doe, Jane" <jane@x.com>, bob@x.com');
    expect(rawTo('"Müller, Jürgen" <j@x.com>')).toMatch(/^To: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <j@x\.com>$/);
  });
});

describe("conversation state", () => {
  it("ignores trashed messages", () => {
    const thread = demoThreads().find((t) => t.id === "t-interview")!;
    thread.messages[1].labelIds.push("TRASH");
    expect(toMeta(thread, DEMO_ADDRESS)).toMatchObject({ lastFromMe: false, messageCount: 1 });
  });
});

describe("token refresh", () => {
  it("does not sign people out over a temporary Google error", async () => {
    db().prepare("INSERT INTO users (id, email, kind, created_at) VALUES ('u-500', 'a@b.c', 'google', 0)").run();
    storeTokens("u-500", { accessToken: "a", refreshToken: "r", expiresAt: 0 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    await expect(accessToken("u-500")).rejects.toMatchObject({ status: 502, code: "oauth" });
  });
});
