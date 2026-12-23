"use client";

import { Archive, ChevronLeft, ChevronRight, Mail, MailOpen, Sparkles, Star } from "lucide-react";
import { useState } from "react";
import { CATEGORIES, CATEGORY_LABELS, type Category, type Label, type ThreadRow } from "@/lib/types";
import { senderName, shortDate } from "./format";
import { Avatar } from "./Avatar";
import { Indicators } from "./Indicators";

interface Props {
  title: string;
  rows: ThreadRow[];
  loading: boolean;
  openId: string | null;
  open: (id: string) => void;
  act: (ids: string[], action: string, labelId?: string) => Promise<string[]>;
  labels: Label[];
  sortRows: (ids: string[]) => Promise<void>;
  setCategory: (ids: string[], category: Category) => Promise<void>;
  pageNumber: number;
  prev: (() => void) | null;
  next: (() => void) | null;
}

export function MailList(p: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const ids = p.rows.filter((r) => selected.has(r.id)).map((r) => r.id);
  const allOn = p.rows.length > 0 && ids.length === p.rows.length;

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  async function bulk(job: () => Promise<unknown>) {
    setBusy(true);
    await job();
    setSelected(new Set());
    setBusy(false);
  }

  return (
    <section className="list" aria-label={p.title}>
      <div className="list-head">
        <input
          type="checkbox"
          aria-label="Select all"
          checked={allOn}
          onChange={() => setSelected(allOn ? new Set() : new Set(p.rows.map((r) => r.id)))}
        />
        <h1>{p.title}</h1>
      </div>
      {ids.length > 0 && (
        <div className="bulk" role="toolbar" aria-label="Actions for selected conversations">
          <span>{ids.length} selected</span>
          <button className="icon" disabled={busy} title="Archive" aria-label="Archive" onClick={() => bulk(() => p.act(ids, "archive"))}>
            <Archive size={16} />
          </button>
          <button className="icon" disabled={busy} title="Mark read" aria-label="Mark read" onClick={() => bulk(() => p.act(ids, "read"))}>
            <MailOpen size={16} />
          </button>
          <button className="icon" disabled={busy} title="Mark unread" aria-label="Mark unread" onClick={() => bulk(() => p.act(ids, "unread"))}>
            <Mail size={16} />
          </button>
          <button className="icon" disabled={busy} title="Star" aria-label="Star" onClick={() => bulk(() => p.act(ids, "star"))}>
            <Star size={16} />
          </button>
          <button className="btn small" disabled={busy} onClick={() => bulk(() => p.sortRows(ids))}>
            <Sparkles size={13} /> Re-sort
          </button>
          <select
            aria-label="Move selected to a category"
            value=""
            disabled={busy}
            onChange={(e) => {
              const category = e.target.value as Category;
              bulk(() => p.setCategory(ids, category));
            }}
          >
            <option value="" disabled>
              Category
            </option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          {p.labels.length > 0 && (
            <select
              aria-label="Add a label to selected"
              value=""
              disabled={busy}
              onChange={(e) => {
                const labelId = e.target.value;
                bulk(() => p.act(ids, "addLabel", labelId));
              }}
            >
              <option value="" disabled>
                Label
              </option>
              {p.labels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <ul className="rows" aria-busy={p.loading}>
        {p.loading && p.rows.length === 0 && <li className="empty">Loading mail…</li>}
        {!p.loading && p.rows.length === 0 && <li className="empty">Nothing here. Sorted mail appears as it arrives.</li>}
        {p.rows.map((r) => (
          <li
            key={r.id}
            className={`row-item${r.unread ? " unread" : ""}${p.openId === r.id ? " active" : ""}`}
          >
            <span className="pick">
              <Avatar from={r.from} />
              <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.subject}`} />
            </span>
            <button className="row-body" onClick={() => p.open(r.id)}>
              <span className="row-top">
                <span className="from">
                  {senderName(r.from)}
                  {r.messageCount > 1 && <span className="muted"> ({r.messageCount})</span>}
                </span>
                <time>{shortDate(r.date)}</time>
              </span>
              <span className="subject">{r.subject}</span>
              <span className="preview">{r.snippet}</span>
              <Indicators row={r} labels={p.labels} />
            </button>
            <button
              className={`icon star${r.starred ? " on" : ""}`}
              aria-label={r.starred ? "Remove star" : "Add star"}
              aria-pressed={r.starred}
              onClick={() => p.act([r.id], r.starred ? "unstar" : "star")}
            >
              <Star size={15} fill={r.starred ? "currentColor" : "none"} />
            </button>
          </li>
        ))}
      </ul>

      <div className="pager">
        <button className="icon" onClick={() => p.prev?.()} disabled={!p.prev} aria-label="Previous page">
          <ChevronLeft size={16} />
        </button>
        <span className="muted small">Page {p.pageNumber}</span>
        <button className="icon" onClick={() => p.next?.()} disabled={!p.next} aria-label="Next page">
          <ChevronRight size={16} />
        </button>
      </div>
    </section>
  );
}
