"use client";

import { useEffect, useRef } from "react";
import type { Dashboard } from "@/lib/insights";
import { senderName } from "./format";

export const REFRESH_MS = 2 * 60_000;
export const NOTIFY_KEY = "desk-notify";

const wanted = () => {
  try {
    return localStorage.getItem(NOTIFY_KEY) === "on" && Notification.permission === "granted";
  } catch {
    return false;
  }
};

/** Android Chrome has Notification but throws when it is constructed, which would take the page down. */
export function announce(title: string, options: NotificationOptions) {
  try {
    new Notification(title, options);
  } catch {
    // The unread count in the tab title still shows there is mail.
  }
}

/** Checks for mail while the tab is visible, shows the unread count, and announces new urgent items. */
export function useLiveMail(sync: () => unknown, stats: Dashboard | null) {
  const last = useRef(0);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    last.current = Date.now();
    function check() {
      if (document.visibilityState !== "visible" || Date.now() - last.current < REFRESH_MS) return;
      last.current = Date.now();
      sync();
    }
    const timer = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [sync]);

  useEffect(() => {
    if (!stats) return;
    document.title = stats.unread ? `(${stats.unread}) Sorting Desk` : "Sorting Desk";
    // Nothing is announced for what was already there when the page opened.
    if (!stats.analysed) return;
    const keys = stats.urgent.map((t) => `${t.id}:${t.lastMessageId}`);
    if (seen.current && wanted()) {
      stats.urgent.forEach((t, i) => {
        if (!seen.current!.has(keys[i])) announce(`Urgent: ${senderName(t.from)}`, { body: t.subject, tag: t.id });
      });
    }
    seen.current = new Set([...(seen.current ?? []), ...keys]);
  }, [stats]);
}
