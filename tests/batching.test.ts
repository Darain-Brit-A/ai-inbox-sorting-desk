import { describe, expect, it, vi } from "vitest";

const { classify } = vi.hoisted(() => ({ classify: vi.fn(async (_threads: unknown[]) => ({ results: new Map(), warning: null })) }));
vi.mock("@/lib/ai", () => ({ classify, aiSource: () => "claude" }));

import { DemoProvider } from "@/lib/mail/demo";
import { db } from "@/lib/server/db";
import { analyse } from "@/lib/server/desk";
import { setAutoArchive } from "@/lib/server/store";

describe("classification batching", () => {
  it("isolates each conversation once results can move mail", async () => {
    db().prepare("INSERT INTO users (id, email, kind, created_at) VALUES ('d-batch', 'you@demo.example', 'demo', 0)").run();
    const mail = new DemoProvider("d-batch");
    await analyse("d-batch", mail, ["t-sale", "t-invoice"]);
    expect(classify.mock.calls.map((c) => c[0].length)).toEqual([2]);
    classify.mockClear();
    setAutoArchive("d-batch", ["promotions"]);
    await analyse("d-batch", mail, ["t-sale", "t-invoice"], true);
    expect(classify.mock.calls.map((c) => c[0].length)).toEqual([1, 1]);
  });
});
