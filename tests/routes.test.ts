import { beforeAll, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    delete: (name: string) => jar.delete(name),
  }),
}));

import { POST as demo } from "@/app/api/auth/demo/route";
import { GET as callback } from "@/app/api/auth/google/callback/route";
import { POST as classifyRoute } from "@/app/api/classify/route";
import { DELETE as deleteLabel } from "@/app/api/labels/[id]/route";
import { GET as labels, POST as createLabel } from "@/app/api/labels/route";
import { PUT as settings } from "@/app/api/settings/route";
import { POST as actions } from "@/app/api/threads/actions/route";
import { POST as draft } from "@/app/api/threads/[id]/draft/route";
import { PUT as override } from "@/app/api/threads/[id]/classification/route";
import { GET as list } from "@/app/api/threads/route";
import { POST as summary } from "@/app/api/threads/[id]/summary/route";
import { PUT as triage } from "@/app/api/threads/[id]/triage/route";
import { GET as dash } from "@/app/api/dashboard/route";

const ORIGIN = "http://localhost:3000";
const req = (path: string, method = "GET", body?: unknown, origin = ORIGIN) =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: { origin, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = <P>(params: P) => ({ params: Promise.resolve(params) });
const none = ctx({} as Record<string, never>);

describe("API routes", () => {
  it("requires a session", async () => {
    expect((await list(req("/api/threads"), none)).status).toBe(401);
  });

  describe("signed in to the sample mailbox", () => {
    beforeAll(async () => {
      const res = await demo(req("/api/auth/demo", "POST", {}));
      jar.set("desk_session", res.cookies.get("desk_session")!.value);
    });

    it("blocks cross-site writes", async () => {
      const res = await createLabel(req("/api/labels", "POST", { name: "x" }, "https://evil.example"), none);
      expect(res.status).toBe(403);
    });

    it("lists and searches mail", async () => {
      const found = await (await list(req("/api/threads?label=INBOX&q=invoice"), none)).json();
      expect(found.threads.map((t: { id: string }) => t.id)).toEqual(["t-invoice"]);
    });

    it("classifies, lets the person change it, and summarises", async () => {
      const sorted = await (await classifyRoute(req("/api/classify", "POST", { ids: ["t-invoice"] }), none)).json();
      expect(sorted.classifications["t-invoice"].categories).toContain("financial");
      const changed = await override(req("/x", "PUT", { categories: ["personal"] }), ctx({ id: "t-invoice" }));
      expect((await changed.json()).classification.categories).toEqual(["personal"]);
      const res = await summary(req("/x", "POST", {}), ctx({ id: "t-invoice" }));
      expect((await res.json()).summary.purpose).toBe("Invoice INV-2291 due Friday");
    });

    it("validates input", async () => {
      expect((await actions(req("/x", "POST", { ids: ["t-sale"], action: "delete" }), none)).status).toBe(422);
      expect((await settings(req("/x", "PUT", { autoArchive: ["urgent"] }), none)).status).toBe(422);
    });

    it("applies bulk actions and refuses system labels", async () => {
      const done = await (await actions(req("/x", "POST", { ids: ["t-sale", "missing"], action: "star" }), none)).json();
      expect(done).toMatchObject({ done: ["t-sale"], failed: ["missing"] });
      const trash = await (await actions(req("/x", "POST", { ids: ["t-sale"], action: "addLabel", labelId: "TRASH" }), none)).json();
      expect(trash.done).toEqual([]);
    });

    it("deletes a label only with confirmation", async () => {
      expect((await deleteLabel(req("/x", "DELETE", {}), ctx({ id: "L-clients" }))).status).toBe(422);
      expect((await deleteLabel(req("/x", "DELETE", { confirm: true }), ctx({ id: "L-clients" }))).status).toBe(200);
      const left = await (await labels(req("/api/labels"), none)).json();
      expect(left.labels.some((l: { id: string }) => l.id === "L-clients")).toBe(false);
    });

    it("saves a draft addressed from the conversation", async () => {
      const res = await draft(req("/x", "POST", { body: "Saturday works.", to: "evil@example.com" }), ctx({ id: "t-dinner" }));
      expect(await res.json()).toMatchObject({ to: "Sam Lee <sam.lee@gmail.com>", subject: "Re: Dinner on Saturday?" });
    });
  });

  it("rejects an OAuth callback with the wrong state", async () => {
    jar.set("desk_oauth", "expected.verifier");
    const res = await callback(req("/api/auth/google/callback?code=c&state=other"));
    expect(res.headers.get("location")).toBe(`${ORIGIN}/?error=state`);
  });
});

describe("draft reuse", () => {
  it("updates the same Gmail draft when saved twice", async () => {
    const res = await demo(req("/api/auth/demo", "POST", {}));
    jar.set("desk_session", res.cookies.get("desk_session")!.value);
    const save = async (body: string) => (await draft(req("/x", "POST", { body }), ctx({ id: "t-dinner" }))).json();
    expect((await save("one")).draftId).toBe((await save("two")).draftId);
  });
});

describe("triage", () => {
  const put = (id: string, body: unknown) => triage(req("/x", "PUT", body), ctx({ id }));
  const waiting = async () =>
    (await (await dash(req("/api/dashboard"), none)).json()).awaitingReply.map((t: { id: string }) => t.id);

  it("clears a conversation from the queues until it is brought back", async () => {
    const res = await demo(req("/api/auth/demo", "POST", {}));
    jar.set("desk_session", res.cookies.get("desk_session")!.value);
    await classifyRoute(req("/api/classify", "POST", { ids: ["t-dinner"] }), none);
    expect(await waiting()).toContain("t-dinner");
    await put("t-dinner", { action: "done" });
    expect(await waiting()).not.toContain("t-dinner");
    await put("t-dinner", { action: "clear" });
    expect(await waiting()).toContain("t-dinner");
    expect((await put("t-dinner", { action: "snooze", until: 1 })).status).toBe(422);
  });
});
