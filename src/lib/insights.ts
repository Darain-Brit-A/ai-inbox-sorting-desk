import { CATEGORIES, type Category, type ThreadRow } from "@/lib/types";

export const FOLLOW_UP_AFTER_MS = 3 * 24 * 3_600_000;
export const UNANSWERED_AFTER_MS = 24 * 3_600_000;

export interface Signals {
  urgent: boolean;
  awaitingReply: boolean;
  unanswered: boolean;
  followUp: boolean;
  important: boolean;
}

const has = (t: ThreadRow, c: string) => t.classification?.categories.includes(c as Category) ?? false;

export function signalsFor(t: ThreadRow, now = Date.now()): Signals {
  const spam = has(t, "spam");
  const important = !spam && (has(t, "important") || t.starred);
  // Done or snoozed: nothing is asked of you until a new message or the snooze ends.
  if (t.handled) return { urgent: false, awaitingReply: false, unanswered: false, followUp: false, important };
  // They wrote last and are waiting on you.
  const awaitingReply = !spam && !t.lastFromMe && Boolean(t.classification?.needsReply);
  // You wrote last and have heard nothing for a few days.
  const stale = t.lastFromMe && now - t.date > FOLLOW_UP_AFTER_MS;
  return {
    urgent: !spam && has(t, "urgent"),
    awaitingReply,
    unanswered: awaitingReply && now - t.date > UNANSWERED_AFTER_MS,
    followUp: !spam && (stale || (!awaitingReply && !t.lastFromMe && has(t, "follow_up"))),
    important,
  };
}

export function dashboard(rows: ThreadRow[], unread: number, now = Date.now()) {
  // Archived conversations drop off, except sent mail that still awaits an answer.
  const active = rows.filter((t) => t.inInbox || (t.lastFromMe && signalsFor(t, now).followUp));
  const pick = (test: (s: Signals) => boolean) => active.filter((t) => test(signalsFor(t, now)));
  return {
    unread,
    categoryCounts: Object.fromEntries(
      CATEGORIES.map((c) => [c, rows.filter((t) => t.inInbox && has(t, c)).length]),
    ) as Record<Category, number>,
    analysed: active.filter((t) => t.classification).length,
    urgent: pick((s) => s.urgent),
    awaitingReply: pick((s) => s.awaitingReply),
    followUps: pick((s) => s.followUp),
    important: pick((s) => s.important),
    recent: rows.filter((t) => t.inInbox).slice(0, 8),
    deadlines: active.filter((t) => t.classification?.deadline && !has(t, "spam") && !t.handled),
  };
}
export type Dashboard = ReturnType<typeof dashboard>;
