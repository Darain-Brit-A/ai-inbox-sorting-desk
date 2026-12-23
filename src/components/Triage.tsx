"use client";

import { Check, Undo2 } from "lucide-react";
import type { Triage } from "@/lib/types";
import { longDate } from "./format";

/** 9 a.m., this many days from today, in the reader's own time zone. */
function morningIn(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

export type TriageChange = { action: "done" } | { action: "clear" } | { action: "snooze"; until: number };

export function TriageControls({ handled, change }: { handled?: Triage | null; change: (c: TriageChange) => void }) {
  if (handled) {
    return (
      <button className="btn small" onClick={() => change({ action: "clear" })}>
        <Undo2 size={14} /> {handled.until ? `Snoozed until ${longDate(handled.until)}. Wake now` : "Done. Bring back"}
      </button>
    );
  }
  return (
    <>
      <button className="btn small" onClick={() => change({ action: "done" })} title="Clear from your queues until someone writes again">
        <Check size={14} /> Done
      </button>
      <select
        aria-label="Snooze"
        value=""
        onChange={(e) => change({ action: "snooze", until: morningIn(Number(e.target.value)) })}
      >
        <option value="" disabled>
          Snooze
        </option>
        <option value="1">Until tomorrow</option>
        <option value="3">For three days</option>
        <option value="7">For a week</option>
      </select>
    </>
  );
}
