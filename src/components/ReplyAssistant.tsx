"use client";

import { useState } from "react";
import { TONES, type Tone } from "@/lib/types";
import { api } from "./api";

// Typed text survives switching conversations, until the page is reloaded.
const unsent = new Map<string, string>();

export function ReplyAssistant({ threadId, hasDraft, fail }: { threadId: string; hasDraft: boolean; fail: (e: unknown) => void }) {
  const [tone, setTone] = useState<Tone>("professional");
  const [instructions, setInstructions] = useState("");
  const [draft, setText] = useState(() => unsent.get(threadId) ?? "");
  const [saved, setSaved] = useState(hasDraft);
  const [status, setStatus] = useState(hasDraft ? "A draft is already saved in Gmail. Saving again replaces it." : "");
  const setDraft = (text: string) => {
    unsent.set(threadId, text);
    setText(text);
  };
  const [busy, setBusy] = useState("");
  const base = `/api/threads/${encodeURIComponent(threadId)}`;

  const run = async (name: string, job: () => Promise<void>) => {
    setBusy(name);
    setStatus("");
    try {
      await job();
    } catch (e) {
      fail(e);
    }
    setBusy("");
  };

  const generate = (name: string, length: "short" | "standard", rewrite = false) =>
    run(name, async () => {
      if (!rewrite && draft.trim() && !confirm("Replace the text you have written?")) return;
      const res = await api<{ draft: string; source: string }>(`${base}/reply`, {
        method: "POST",
        body: { tone, length, instructions: instructions || undefined, draft: rewrite ? draft : undefined },
      });
      setDraft(res.draft);
      setStatus(res.source === "claude" ? "Drafted by Claude. Read it before saving." : "Built from a template, since no Claude key is set.");
    });

  return (
    <section className="reply">
      <h3>Reply</h3>
      <div className="reply-options">
        <label>
          Tone
          <select value={tone} onChange={(e) => setTone(e.target.value as Tone)}>
            {TONES.map((t) => (
              <option key={t} value={t}>
                {t[0].toUpperCase() + t.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <input
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          maxLength={1000}
          placeholder="What should it say? (optional)"
          aria-label="Instructions for the reply"
        />
      </div>
      <div className="row wrap">
        <button className="btn" disabled={busy !== ""} onClick={() => generate("full", "standard")}>
          {busy === "full" ? "Writing…" : "Draft reply"}
        </button>
        <button className="btn" disabled={busy !== ""} onClick={() => generate("short", "short")}>
          {busy === "short" ? "Writing…" : "Short reply"}
        </button>
        <button className="btn" disabled={busy !== "" || !draft.trim()} onClick={() => generate("rewrite", "standard", true)}>
          {busy === "rewrite" ? "Rewriting…" : "Improve my draft"}
        </button>
      </div>
      <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={8} placeholder="Write here, or let the desk draft it." aria-label="Reply text" />
      <div className="row wrap">
        <button
          className="btn primary"
          disabled={busy !== "" || !draft.trim()}
          onClick={() =>
            run("save", async () => {
              const res = await api<{ to: string }>(`${base}/draft`, { method: "POST", body: { body: draft } });
              setSaved(true);
              setStatus(`Draft to ${res.to} saved. Nothing was sent.`);
            })
          }
        >
          {busy === "save" ? "Saving…" : saved ? "Update draft" : "Save draft"}
        </button>
        <span className="muted small" role="status">
          {status}
        </span>
      </div>
    </section>
  );
}
