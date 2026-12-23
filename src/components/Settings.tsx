"use client";

import { useEffect, useState } from "react";
import type { AutoAction } from "@/lib/server/store";
import { CATEGORY_LABELS, type Category } from "@/lib/types";
import { api } from "./api";
import { longDate } from "./format";
import { NOTIFY_KEY } from "./useLiveMail";

const ELIGIBLE: Category[] = ["promotions", "newsletters", "low_priority", "spam"];

export function Settings({ demo, fail, changed }: { demo: boolean; fail: (e: unknown) => void; changed: () => void }) {
  const [rules, setRules] = useState<Category[] | null>(null);
  const [actions, setActions] = useState<AutoAction[]>([]);
  const [ai, setAi] = useState("");
  const [version, setVersion] = useState(0);
  // Settings is only ever opened by a click, so reading the browser here is safe.
  const [notify, setNotify] = useState(
    () => typeof Notification !== "undefined" && Notification.permission === "granted" && localStorage.getItem(NOTIFY_KEY) === "on",
  );

  async function toggleNotify() {
    if (notify) {
      localStorage.setItem(NOTIFY_KEY, "off");
      return setNotify(false);
    }
    const permission = typeof Notification === "undefined" ? "denied" : await Notification.requestPermission();
    if (permission !== "granted") return fail(new Error("Your browser is blocking notifications for this site."));
    localStorage.setItem(NOTIFY_KEY, "on");
    setNotify(true);
  }

  useEffect(() => {
    api<{ autoArchive: Category[]; actions: AutoAction[]; ai: string }>("/api/settings")
      .then((d) => {
        setRules(d.autoArchive);
        setActions(d.actions);
        setAi(d.ai);
      })
      .catch(fail);
  }, [version, fail]);

  async function toggle(c: Category) {
    if (!rules) return;
    const next = rules.includes(c) ? rules.filter((x) => x !== c) : [...rules, c];
    try {
      await api("/api/settings", { method: "PUT", body: { autoArchive: next } });
      setRules(next);
    } catch (e) {
      fail(e);
    }
  }

  async function undo(threadId: string) {
    try {
      await api("/api/settings/undo", { method: "POST", body: { threadId } });
      setVersion((v) => v + 1);
      changed();
    } catch (e) {
      fail(e);
    }
  }

  return (
    <main className="dashboard settings">
      <h1>Settings</h1>
      <h2>Notifications</h2>
      <p>While this page is open it checks for new mail every two minutes.</p>
      <label className="check">
        <input type="checkbox" checked={notify} onChange={toggleNotify} />
        Show a desktop notification for new urgent mail
      </label>
      <h2>Auto-archive</h2>
      <p>
        Off until you choose. Newly sorted mail in a ticked category leaves the inbox; starred, urgent and important mail stays.
        Nothing is ever deleted.
      </p>
      {rules === null ? (
        <p className="muted">Loading…</p>
      ) : (
        ELIGIBLE.map((c) => (
          <label className="check" key={c}>
            <input type="checkbox" checked={rules.includes(c)} onChange={() => toggle(c)} />
            {CATEGORY_LABELS[c]}
          </label>
        ))
      )}
      <h2>Auto-archive history</h2>
      {actions.length === 0 ? (
        <p className="muted">Nothing has been archived automatically.</p>
      ) : (
        <ul className="history">
          {actions.map((a) => (
            <li key={a.threadId}>
              <span>
                <strong>{a.subject}</strong>
                <span className="muted small">
                  {" "}
                  {CATEGORY_LABELS[a.category]}, {longDate(a.createdAt)}
                </span>
              </span>
              {a.undone ? (
                <span className="muted small">Back in inbox</span>
              ) : (
                <button className="btn small" onClick={() => undo(a.threadId)}>
                  Undo
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <h2>About your data</h2>
      <p>
        {demo ? "This is made-up sample mail. " : ""}The desk stores subjects, senders, previews, categories and summaries, not
        message bodies. {ai === "claude" ? "Conversation text is sent to Claude to sort, summarise and draft." : "No email text leaves this server for AI."}
      </p>
    </main>
  );
}
