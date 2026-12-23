import { describe, expect, it } from "vitest";
import { dashboard, signalsFor } from "@/lib/insights";
import { DemoProvider } from "@/lib/mail/demo";
import { db } from "@/lib/server/db";
import { analyse } from "@/lib/server/desk";
import {
  cachedThreads,
  getClassification,
  getTriage,
  setTriage,
  listAutoActions,
  saveClassification,
  setAutoArchive,
  setUserCategories,
} from "@/lib/server/store";
import type { Classification, ThreadRow } from "@/lib/types";

function demoUser(id: string) {
  db().prepare("INSERT INTO users (id, email, kind, created_at) VALUES (?, 'you@demo.example', 'demo', 0)").run(id);
  return new DemoProvider(id);
}
const result: Classification = { categories: ["work"], needsReply: false, requestsAction: false, deadline: null, reason: "r" };
const ALL = ["t-launch", "t-sale", "t-newsletter", "t-invoice"];

describe("classification overrides", () => {
  it("survive re-sorting and can be reverted", () => {
    demoUser("d-override");
    saveClassification("d-override", "t", "m1", result, "rules");
    expect(setUserCategories("d-override", "t", ["personal"])).toBe(true);
    saveClassification("d-override", "t", "m2", { ...result, categories: ["financial"] }, "claude");
    expect(getClassification("d-override", "t")).toMatchObject({ categories: ["personal"], overridden: true, aiCategories: ["financial"] });
    setUserCategories("d-override", "t", null);
    expect(getClassification("d-override", "t")).toMatchObject({ categories: ["financial"], overridden: false });
  });
});

describe("auto-archive", () => {
  it("changes nothing unless the person turned it on", async () => {
    const mail = demoUser("d-default");
    const { archived } = await analyse("d-default", mail, ALL);
    expect(archived).toEqual([]);
    expect((await mail.listThreads({ labelId: "INBOX" })).threads.map((t) => t.id)).toEqual(expect.arrayContaining(ALL));
  });

  it("archives only the chosen categories, records it, and does not repeat after undo", async () => {
    const mail = demoUser("d-rules");
    setAutoArchive("d-rules", ["promotions", "newsletters"]);
    const { archived } = await analyse("d-rules", mail, ALL);
    expect(archived.sort()).toEqual(["t-newsletter", "t-sale"]);
    expect(listAutoActions("d-rules")).toHaveLength(2);
    await mail.modifyThread("t-sale", ["INBOX"], []);
    expect((await analyse("d-rules", mail, ALL, true)).archived).toEqual([]);
  });
});

describe("priority signals and dashboard", () => {
  const row = (over: Partial<ThreadRow>, categories: Classification["categories"] = [], needsReply = false): ThreadRow => ({
    id: "x", subject: "s", from: "a@b.c", date: Date.now(), snippet: "", messageCount: 1, lastMessageId: "m",
    lastFromMe: false, unread: false, starred: false, important: false, inInbox: true, labelIds: [],
    classification: { ...result, categories, needsReply, source: "rules", overridden: false, aiCategories: categories },
    ...over,
  });
  const old = Date.now() - 5 * 86_400_000;

  it("detects unanswered mail and follow-ups", () => {
    expect(signalsFor(row({ date: old }, ["work"], true))).toMatchObject({ awaitingReply: true, unanswered: true });
    expect(signalsFor(row({ date: old, lastFromMe: true }))).toMatchObject({ followUp: true, awaitingReply: false });
    expect(signalsFor(row({ lastFromMe: true }))).toMatchObject({ followUp: false });
  });
  it("never promotes spam", () => {
    expect(signalsFor(row({}, ["spam", "urgent", "important"], true))).toEqual({
      urgent: false, awaitingReply: false, unanswered: false, followUp: false, important: false,
    });
  });
  it("counts from the sorted mailbox", async () => {
    const mail = demoUser("d-dash");
    const ids = (await mail.listThreads({ max: 50 })).threads.map((t) => t.id);
    await analyse("d-dash", mail, ids);
    const d = dashboard(cachedThreads("d-dash"), await mail.unreadCount());
    expect(d.unread).toBe(5);
    expect(d.urgent.map((t) => t.id)).toContain("t-launch");
    expect(d.followUps.map((t) => t.id)).toContain("t-proposal");
    expect(d.categoryCounts.spam).toBe(1);
    expect(d.recent.length).toBeGreaterThan(0);
  });
});

describe("snooze expiry and new mail", () => {
  it("returns when the snooze ends or someone writes again", () => {
    demoUser("d-triage");
    const meta = { id: "t", lastMessageId: "m1" } as ThreadRow;
    setTriage("d-triage", meta, { until: 2000 });
    expect(getTriage("d-triage", meta, 1000)).toEqual({ until: 2000 });
    expect(getTriage("d-triage", meta, 3000)).toBeNull();
    setTriage("d-triage", meta, { until: null });
    expect(getTriage("d-triage", meta)).toEqual({ until: null });
    expect(getTriage("d-triage", { ...meta, lastMessageId: "m2" })).toBeNull();
  });
});
