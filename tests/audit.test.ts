import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { announce } from "@/components/useLiveMail";
import { replyWithClaude } from "@/lib/ai/claude";
import { replyByRules, summarizeByRules } from "@/lib/ai/rules";
import { DEMO_ADDRESS, demoThreads } from "@/lib/mail/demo-data";
import { decodeEntities, htmlToText } from "@/lib/mail/mime";
import type { Message, Thread } from "@/lib/types";

const base = demoThreads()[0].messages[0];
const msg = (over: Partial<Message>): Message => ({ ...base, labelIds: ["INBOX"], ...over });
const mine = (over: Partial<Message> = {}) =>
  msg({ id: "mine", from: `Sam <${DEMO_ADDRESS}>`, to: "Priya Nair <priya@example.com>", labelIds: ["SENT"], ...over });

afterEach(() => vi.unstubAllGlobals());

describe("summaries", () => {
  it("leave out your unsent draft and trashed messages", () => {
    const thread: Thread = {
      id: "t",
      messages: [
        msg({ id: "a", body: "Could you send the budget?" }),
        msg({ id: "b", body: "Please ignore this deleted line.", labelIds: ["TRASH"] }),
        mine({ id: "c", body: "We decided to secretly cancel the order.", labelIds: ["DRAFT"] }),
      ],
    };
    const text = JSON.stringify(summarizeByRules(thread));
    expect(text).toContain("budget");
    expect(text).not.toMatch(/cancel|deleted line/);
  });
});

describe("replies", () => {
  it("follow up with the person you wrote to, not with yourself", () => {
    const earlier = msg({ id: "a", from: "Priya Nair <priya@example.com>" });
    for (const messages of [[mine()], [earlier, mine()]]) {
      const draft = replyByRules({ id: "t", messages }, DEMO_ADDRESS, "friendly", "short");
      expect(draft).toMatch(/^Hi Priya,/);
      expect(draft).toMatch(/following up/i);
    }
  });

  it("uses the first name of a 'Last, First' sender", () => {
    const thread = { id: "t", messages: [msg({ from: '"Doe, Jane" <jane@example.com>' })] };
    expect(replyByRules(thread, DEMO_ADDRESS, "professional", "short")).toMatch(/^Hi Jane,/);
  });

  it("asks Claude for a follow-up when you wrote last", async () => {
    const parse = vi.fn(async (_params: { system: string }) => ({ stop_reason: "end_turn", parsed_output: { draft: "ok" } }));
    const client = { beta: { messages: { parse } } } as unknown as Anthropic;
    await replyWithClaude({ id: "t", messages: [mine()] }, DEMO_ADDRESS, { tone: "friendly", length: "short" }, client);
    expect(parse.mock.calls[0][0].system).toMatch(/follow-up/i);
  });
});

describe("HTML mail as text", () => {
  it("drops comments, including ones that contain a >", () => {
    expect(htmlToText("<p>Hello<!-- if total > 0 then show --><!--[if mso]><b>96</b><![endif]--></p>")).toBe("Hello");
  });
  it("decodes the punctuation mail clients write as entities", () => {
    expect(decodeEntities("We&rsquo;re &ldquo;in&rdquo; &mdash; 9&ndash;5&hellip; &euro;5")).toBe("We’re “in” — 9–5… €5");
    expect(decodeEntities("a &constructor; b")).toBe("a &constructor; b");
  });
});

describe("desktop notifications", () => {
  it("do not crash where the browser refuses the constructor (Android Chrome)", () => {
    vi.stubGlobal(
      "Notification",
      class {
        constructor() {
          throw new TypeError("Illegal constructor");
        }
      },
    );
    expect(() => announce("Urgent: Priya", { body: "Launch" })).not.toThrow();
  });
});
