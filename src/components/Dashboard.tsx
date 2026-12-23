"use client";

import type { Dashboard as Data } from "@/lib/insights";
import type { ThreadRow } from "@/lib/types";
import { senderName, shortDate } from "./format";

function Queue({ title, rows, empty, open, urgent }: { title: string; rows: ThreadRow[]; empty: string; open: (id: string) => void; urgent?: boolean }) {
  return (
    <section className="queue">
      <h2>
        {title} <span className="muted">{rows.length}</span>
      </h2>
      {rows.length === 0 ? (
        <p className="muted small">{empty}</p>
      ) : (
        <ul>
          {rows.slice(0, 8).map((r) => (
            <li key={r.id} className={urgent ? "airmail-edge" : ""}>
              <button onClick={() => open(r.id)}>
                <span className="row-top">
                  <span className="from">{senderName(r.from)}</span>
                  <time>{shortDate(r.date)}</time>
                </span>
                <span className="subject">{r.subject}</span>
                {r.classification?.deadline && <span className="flag deadline">{r.classification.deadline}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 8 && <p className="muted small">{rows.length - 8} more not shown.</p>}
    </section>
  );
}

/** The single conversation to open first: urgent, then owed replies, then dated items. */
function StartHere({ stats, open }: { stats: Data; open: (id: string) => void }) {
  const groups: [string, ThreadRow | undefined][] = [
    ["Start here. It is urgent", stats.urgent[0]],
    // The longest wait comes first.
    ["Start here. They are waiting for your reply", [...stats.awaitingReply].sort((a, b) => a.date - b.date)[0]],
    ["Start here. It has a deadline", stats.deadlines[0]],
  ];
  const [why, row] = groups.find(([, r]) => r) ?? [];
  if (!row) return null;
  return (
    <button className="start airmail" onClick={() => open(row.id)}>
      <span className="why">
        {why} · {senderName(row.from)}, {shortDate(row.date)}
      </span>
      <strong>{row.subject}</strong>
      <p>{/[.!?]$/.test(row.snippet) ? row.snippet : `${row.snippet}…`}</p>
      {row.classification?.deadline && <span className="flag deadline">{row.classification.deadline}</span>}
    </button>
  );
}

export function Dashboard({ stats, sorting, open }: { stats: Data | null; sorting: boolean; open: (id: string) => void }) {
  if (!stats) {
    return (
      <main className="dashboard">
        <p className="muted">{sorting ? "Sorting your recent mail…" : "Loading…"}</p>
      </main>
    );
  }
  const totals: [string, number][] = [
    ["Unread", stats.unread],
    ["Urgent", stats.urgent.length],
    ["Awaiting your reply", stats.awaitingReply.length],
    ["To follow up", stats.followUps.length],
    ["Important or starred", stats.important.length],
  ];
  return (
    <main className="dashboard">
      <h1>Today</h1>
      <p className="muted">
        {sorting ? "Sorting new mail…" : `From ${stats.analysed} recent conversations.`} Unread counts your whole inbox.
      </p>
      <StartHere stats={stats} open={open} />
      <dl className="totals">
        {totals.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="queues">
        <Queue title="Urgent" rows={stats.urgent} empty="Nothing needs action today." open={open} urgent />
        <Queue title="Awaiting your reply" rows={stats.awaitingReply} empty="You are not holding anyone up." open={open} />
        <Queue title="Deadlines" rows={stats.deadlines} empty="No dates to watch." open={open} />
        <Queue title="Other follow-ups" rows={stats.followUps} empty="Nothing to chase." open={open} />
        <Queue title="Important or starred" rows={stats.important} empty="Star a conversation to keep it here." open={open} />
        <Queue title="Recently received" rows={stats.recent} empty="The inbox is empty." open={open} />
      </div>
    </main>
  );
}
