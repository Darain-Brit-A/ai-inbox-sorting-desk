import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as demo } from "@/app/api/auth/demo/route";
import { splitQuoted } from "@/components/format";
import { aiSource } from "@/lib/ai";
import { summarizeByRules } from "@/lib/ai/rules";
import { DemoProvider } from "@/lib/mail/demo";
import { DEMO_ADDRESS, demoThreads } from "@/lib/mail/demo-data";
import { htmlToText, parseMessage } from "@/lib/mail/mime";
import { db } from "@/lib/server/db";
import { readBody } from "@/lib/server/http";
import { z } from "zod";

afterEach(() => vi.unstubAllEnvs());

const quickly = (work: () => unknown) => {
  const start = performance.now();
  work();
  expect(performance.now() - start).toBeLessThan(1000);
};

describe("a crafted email cannot freeze the app", () => {
  const K = 100_000;
  it.each([
    ["unclosed comments", "<!--".repeat(K / 4)],
    ["unclosed style tags", "<style ".repeat(K / 7)],
    ["unclosed tags", "<".repeat(K)],
  ])("turns %s into text quickly", (_name, html) => quickly(() => htmlToText(html)));

  it("summarises a wall of blank lines quickly", () => {
    const thread = demoThreads()[0];
    thread.messages = [{ ...thread.messages[0], body: "\n".repeat(K) + "x" }];
    quickly(() => summarizeByRules(thread));
  });

  it("splits a long quoted block quickly", () => {
    quickly(() => splitQuoted("x\n" + ">\n".repeat(K / 2) + "y"));
  });

  it("reads an oversized sender header quickly", () => {
    const value = "a" + " ".repeat(K) + "b";
    quickly(() => parseMessage({ id: "1", threadId: "1", payload: { headers: [{ name: "From", value }] } }));
  });
});

describe("visitors to the sample mailbox", () => {
  it("do not spend the owner's Claude credits unless the owner allows it", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    expect(aiSource(DEMO_ADDRESS)).toBe("rules");
    expect(aiSource("someone@gmail.com")).toBe("claude");
    vi.stubEnv("DEMO_AI", "true");
    expect(aiSource(DEMO_ADDRESS)).toBe("claude");
  });

  it("cannot fill the disk with sample accounts", async () => {
    const insert = db().prepare("INSERT INTO users (id, email, kind, created_at) VALUES (?, 'x', 'demo', ?)");
    for (let i = 0; i < 520; i++) insert.run(`demo-old-${i}`, Date.now() - 1000 + i);
    const res = await demo(
      new Request("http://localhost:3000/api/auth/demo", { method: "POST", headers: { origin: "http://localhost:3000" } }),
    );
    expect(res.status).toBe(200);
    const { n } = db().prepare("SELECT COUNT(*) AS n FROM users WHERE kind = 'demo'").get() as { n: number };
    expect(n).toBe(500);
  });

  it("cannot grow one sample mailbox without end", async () => {
    db().prepare("INSERT INTO users (id, email, kind, created_at) VALUES ('demo-l', 'x', 'demo', ?)").run(Date.now());
    const mail = new DemoProvider("demo-l");
    for (let i = 0; i < 49; i++) await mail.createLabel(`label ${i}`);
    await expect(mail.createLabel("one too many")).rejects.toMatchObject({ status: 400 });
  });
});

it("stops reading a request body that is too large", async () => {
  let sent = 0;
  const endless = new ReadableStream({
    pull(controller) {
      sent += 65_536;
      if (sent > 50_000_000) controller.close();
      else controller.enqueue(new Uint8Array(65_536).fill(97));
    },
  });
  const req = new Request("http://localhost:3000/x", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: endless,
    duplex: "half",
  } as RequestInit);
  await expect(readBody(req, z.unknown())).rejects.toMatchObject({ status: 413 });
  expect(sent).toBeLessThan(1_000_000);
});
