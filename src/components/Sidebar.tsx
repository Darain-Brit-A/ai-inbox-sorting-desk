"use client";

import { Inbox, LayoutDashboard, LogOut, Pencil, Plus, Settings, Star, Tag, Trash2, Unplug, X } from "lucide-react";
import { useState } from "react";
import type { Dashboard } from "@/lib/insights";
import { CATEGORIES, CATEGORY_LABELS, type Label } from "@/lib/types";
import { api } from "./api";
import type { View } from "./Desk";

interface Props {
  view: View;
  go: (v: View) => void;
  open: boolean;
  close: () => void;
  labels: Label[];
  stats: Dashboard | null;
  email: string;
  demo: boolean;
  reloadLabels: () => void;
  fail: (e: unknown) => void;
}

export function Sidebar({ view, go, open, close, labels, stats, email, demo, reloadLabels, fail }: Props) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Label | null>(null);
  const [name, setName] = useState("");

  const item = (v: View, label: string, icon: React.ReactNode, count?: number) => {
    const current =
      view.kind === v.kind &&
      (v.kind !== "category" || (view.kind === "category" && view.category === v.category)) &&
      (v.kind !== "label" || (view.kind === "label" && view.id === v.id));
    return (
      <button className="nav-item" aria-current={current ? "page" : undefined} onClick={() => go(v)}>
        {icon}
        <span>{label}</span>
        {count ? <span className="count">{count}</span> : null}
      </button>
    );
  };

  async function submitLabel(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editing) await api(`/api/labels/${encodeURIComponent(editing.id)}`, { method: "PATCH", body: { name } });
      else await api("/api/labels", { method: "POST", body: { name } });
      setAdding(false);
      setEditing(null);
      setName("");
      reloadLabels();
    } catch (err) {
      fail(err);
    }
  }

  async function removeLabel(label: Label) {
    if (!confirm(`Delete the label “${label.name}”? Your emails are kept.`)) return;
    try {
      await api(`/api/labels/${encodeURIComponent(label.id)}`, { method: "DELETE", body: { confirm: true } });
      reloadLabels();
      if (view.kind === "label" && view.id === label.id) go({ kind: "inbox" });
    } catch (err) {
      fail(err);
    }
  }

  async function leave(disconnect: boolean) {
    if (disconnect && !confirm("Disconnect Gmail? This revokes access and erases everything the desk has stored.")) return;
    try {
      await api("/api/auth/logout", { method: "POST", body: { disconnect } });
      location.assign("/");
    } catch (err) {
      fail(err);
    }
  }

  const categoryCount = (c: string) => stats?.categoryCounts[c as keyof typeof stats.categoryCounts];

  return (
    <>
      {open && <div className="scrim" onClick={close} />}
      <nav className={`sidebar${open ? " open" : ""}`} aria-label="Mail">
        <div className="brand">
          <strong>Sorting Desk</strong>
          <button className="icon menu" onClick={close} aria-label="Close navigation">
            <X size={16} />
          </button>
        </div>
        <div className="nav-scroll">
          {item({ kind: "desk" }, "Today", <LayoutDashboard size={16} />)}
          {item({ kind: "inbox" }, "Inbox", <Inbox size={16} />, stats?.unread)}
          {item({ kind: "starred" }, "Starred", <Star size={16} />)}

          <h2>Sorted into</h2>
          {CATEGORIES.map((c) => (
            <div key={c}>
              {item({ kind: "category", category: c }, CATEGORY_LABELS[c], <i className={`dot c-${c}`} />, categoryCount(c))}
            </div>
          ))}

          <div className="nav-head">
            <h2>Labels</h2>
            <button
              className="icon"
              aria-label="Create label"
              onClick={() => {
                setAdding(true);
                setEditing(null);
                setName("");
              }}
            >
              <Plus size={14} />
            </button>
          </div>
          {labels.map((l) => (
            <div className="label-row" key={l.id}>
              {item({ kind: "label", id: l.id, name: l.name }, l.name, <Tag size={14} />)}
              <button
                className="icon"
                aria-label={`Rename ${l.name}`}
                onClick={() => {
                  setEditing(l);
                  setAdding(false);
                  setName(l.name);
                }}
              >
                <Pencil size={13} />
              </button>
              <button className="icon" aria-label={`Delete ${l.name}`} onClick={() => removeLabel(l)}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          {(adding || editing) && (
            <form className="label-form" onSubmit={submitLabel}>
              <input autoFocus required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} aria-label="Label name" placeholder="Label name" />
              <button className="btn small">{editing ? "Rename" : "Create"}</button>
              <button
                type="button"
                className="link"
                onClick={() => {
                  setAdding(false);
                  setEditing(null);
                }}
              >
                Cancel
              </button>
            </form>
          )}
        </div>
        <div className="account">
          {item({ kind: "settings" }, "Settings", <Settings size={16} />)}
          <div className="muted small ellipsis">{demo ? "Sample mailbox" : email}</div>
          <div className="row">
            <button className="link" onClick={() => leave(false)}>
              <LogOut size={13} /> {demo ? "Close sample" : "Sign out"}
            </button>
            {!demo && (
              <button className="link" onClick={() => leave(true)}>
                <Unplug size={13} /> Disconnect
              </button>
            )}
          </div>
        </div>
      </nav>
    </>
  );
}
