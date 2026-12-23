"use client";

import { useState } from "react";
import { signalsFor } from "@/lib/insights";
import { CATEGORIES, CATEGORY_LABELS, type Category, type Summary, type ThreadRow } from "@/lib/types";
import { api } from "./api";

type Stored = Summary & { source: string };

interface Props {
  row: ThreadRow;
  initialSummary: Stored | null;
  classify: () => Promise<void>;
  setCategories: (categories: Category[] | null) => Promise<void>;
  fail: (e: unknown) => void;
}

export function Insights({ row, initialSummary, classify, setCategories, fail }: Props) {
  const [summary, setSummary] = useState(initialSummary);
  const [busy, setBusy] = useState("");
  const c = row.classification;
  const s = signalsFor(row);

  const run = async (name: string, job: () => Promise<unknown>) => {
    setBusy(name);
    try {
      await job();
    } catch (e) {
      fail(e);
    }
    setBusy("");
  };

  const toggle = (category: Category) => {
    if (!c) return;
    const next = c.categories.includes(category) ? c.categories.filter((x) => x !== category) : [...c.categories, category];
    run("edit", () => setCategories(next));
  };

  const priority = row.handled ? (row.handled.until ? "Snoozed" : "Done") : s.urgent ? "Act today" : s.awaitingReply ? "Reply owed" : s.followUp ? "Follow up" : s.important ? "Important" : "No rush";

  const sections: [string, string[]][] = summary
    ? [
        ["Key information", summary.keyPoints],
        ["Decisions", summary.decisions],
        ["Deadlines", summary.deadlines],
        ["Requested actions", summary.actions],
      ]
    : [];

  return (
    <aside className="insights" aria-label="Insights">
      <div className={`priority${s.urgent ? " urgent airmail" : ""}`}>
        <strong>{priority}</strong>
        {c && <p>{c.reason}</p>}
        {c?.deadline && <p>Deadline: {c.deadline}</p>}
        {s.unanswered && <p>This has waited more than a day for your reply.</p>}
        {row.lastFromMe && s.followUp && <p>You wrote last and have had no answer for over three days.</p>}
        {c?.requestsAction && <p>Someone is asking you to do something.</p>}
      </div>

      <h3>Summary</h3>
      {summary ? (
        <>
          <p>{summary.purpose}</p>
          {sections
            .filter(([, items]) => items.length)
            .map(([title, items]) => (
              <div key={title}>
                <h4>{title}</h4>
                <ul>
                  {items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          <p className="muted small">{summary.source === "claude" ? "Written by Claude. Check important details." : "Picked out by keyword rules."}</p>
        </>
      ) : (
        <button
          className="btn"
          disabled={busy === "summary"}
          onClick={() =>
            run("summary", async () => {
              const res = await api<{ summary: Stored }>(`/api/threads/${encodeURIComponent(row.id)}/summary`, {
                method: "POST",
                body: {},
              });
              setSummary(res.summary);
            })
          }
        >
          {busy === "summary" ? "Summarising…" : "Summarise conversation"}
        </button>
      )}

      <h3>Categories</h3>
      {c ? (
        <>
          <div className="chips">
            {CATEGORIES.map((category) => (
              <button
                key={category}
                className="chip"
                aria-pressed={c.categories.includes(category)}
                disabled={busy !== ""}
                onClick={() => toggle(category)}
              >
                <i className={`dot c-${category}`} />
                {CATEGORY_LABELS[category]}
              </button>
            ))}
          </div>
          <p className="muted small">
            {c.overridden ? (
              <>
                Changed by you.{" "}
                <button className="link" onClick={() => run("edit", () => setCategories(null))}>
                  Restore the original: {c.aiCategories.map((x) => CATEGORY_LABELS[x]).join(", ")}
                </button>
              </>
            ) : (
              `Sorted by ${c.source === "claude" ? "Claude" : "keyword rules"}. Click a category to change it.`
            )}
          </p>
        </>
      ) : (
        <button className="btn" disabled={busy === "sort"} onClick={() => run("sort", classify)}>
          {busy === "sort" ? "Sorting…" : "Sort this conversation"}
        </button>
      )}
    </aside>
  );
}
