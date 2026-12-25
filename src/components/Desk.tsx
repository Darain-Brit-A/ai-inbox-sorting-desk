"use client";

import { Menu, Moon, RefreshCw, Search, Sun } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Dashboard as DashboardData } from "@/lib/insights";
import { CATEGORY_LABELS, type Category, type Label, type StoredClassification, type ThreadRow } from "@/lib/types";
import { api, errorText } from "./api";
import { Dashboard } from "./Dashboard";
import { MailList } from "./MailList";
import { Reader } from "./Reader";
import { Settings } from "./Settings";
import { Sidebar } from "./Sidebar";
import { useLiveMail } from "./useLiveMail";

export type View =
  | { kind: "desk" }
  | { kind: "inbox" }
  | { kind: "starred" }
  | { kind: "category"; category: Category }
  | { kind: "label"; id: string; name: string }
  | { kind: "settings" };

export const viewTitle = (v: View) =>
  v.kind === "category"
    ? CATEGORY_LABELS[v.category]
    : v.kind === "label"
      ? v.name
      : { desk: "Today", inbox: "Inbox", starred: "Starred", settings: "Settings" }[v.kind];

export function Desk({ email, demo, ai }: { email: string; demo: boolean; ai: "claude" | "rules" }) {
  const [view, setView] = useState<View>({ kind: "desk" });
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [pages, setPages] = useState<string[]>([""]);
  const [rows, setRows] = useState<ThreadRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sorting, setSorting] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [stats, setStats] = useState<DashboardData | null>(null);
  const [labels, setLabels] = useState<Label[]>([]);
  const [notice, setNotice] = useState<{ text: string; error?: boolean; undo?: () => void } | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const request = useRef(0);
  const searchBox = useRef<HTMLInputElement>(null);

  const fail = useCallback((e: unknown) => setNotice({ text: errorText(e), error: true }), []);
  const page = pages[pages.length - 1];

  const loadStats = useCallback(() => api<DashboardData>("/api/dashboard").then(setStats).catch(fail), [fail]);
  const loadLabels = useCallback(
    () => api<{ labels: Label[] }>("/api/labels").then((d) => setLabels(d.labels.filter((l) => l.type === "user"))).catch(fail),
    [fail],
  );

  const applyClassifications = useCallback((map: Record<string, StoredClassification | null>, archived: string[] = []) => {
    setRows((current) =>
      current
        .filter((r) => !archived.includes(r.id))
        .map((r) => (map[r.id] !== undefined ? { ...r, classification: map[r.id] } : r)),
    );
  }, []);

  const classify = useCallback(
    async (ids: string[], force = false) => {
      for (let i = 0; i < ids.length; i += 20) {
        const res = await api<{
          classifications: Record<string, StoredClassification | null>;
          archived: string[];
          warning: string | null;
        }>("/api/classify", { method: "POST", body: { ids: ids.slice(i, i + 20), force } });
        applyClassifications(res.classifications, res.archived);
        if (res.warning) setNotice({ text: res.warning, error: true });
        if (res.archived.length) setNotice({ text: `Auto-archived ${res.archived.length}. Undo in Settings.` });
      }
    },
    [applyClassifications],
  );

  const sync = useCallback(
    () =>
      api<{ warning: string | null }>("/api/sync", { method: "POST", body: {} })
        .then((r) => r.warning && setNotice({ text: r.warning, error: true }))
        .catch((e) => e.code !== "rate_limit" && fail(e))
        .finally(() => {
          setSorting(false);
          loadStats();
          setReload((n) => n + 1);
        }),
    [fail, loadStats],
  );

  // First load: pull recent mail and sort what is new, then show the desk.
  useEffect(() => {
    loadLabels();
    sync();
  }, [loadLabels, sync]);

  useLiveMail(sync, stats);

  const listed = view.kind !== "desk" && view.kind !== "settings";

  useEffect(() => {
    if (!listed) return;
    const id = ++request.current;
    const params = new URLSearchParams();
    if (view.kind === "category") params.set("category", view.category);
    else {
      params.set("label", view.kind === "starred" ? "STARRED" : view.kind === "label" ? view.id : "INBOX");
      if (search) params.set("q", search);
      if (page) params.set("page", page);
    }
    api<{ threads: ThreadRow[]; nextPageToken: string | null }>(`/api/threads?${params}`)
      .then(async (data) => {
        if (id !== request.current) return;
        setRows(data.threads);
        setNext(data.nextPageToken);
        setLoading(false);
        const unsorted = data.threads.filter((t) => !t.classification || t.classification.stale).map((t) => t.id);
        if (unsorted.length) {
          await classify(unsorted);
          loadStats();
        }
      })
      .catch((e) => {
        if (id !== request.current) return;
        setLoading(false);
        fail(e);
      });
  }, [view, listed, search, page, reload, classify, fail, loadStats]);

  // Inbox shortcuts: j/k move, e archive, s star, / search, Esc close.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || target.closest("input:not([type=checkbox]), textarea, select")) return;
      if (e.key === "/") {
        e.preventDefault();
        searchBox.current?.focus();
        return;
      }
      if (!listed) return;
      const index = rows.findIndex((r) => r.id === openId);
      if (e.key === "j" || e.key === "k") {
        const row = rows[index < 0 ? 0 : index + (e.key === "j" ? 1 : -1)];
        if (row) setOpenId(row.id);
      } else if (e.key === "Escape") setOpenId(null);
      else if (openId && !e.repeat && e.key === "e") act([openId], "archive");
      else if (index >= 0 && !e.repeat && e.key === "s") act([rows[index].id], rows[index].starred ? "unstar" : "star");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function go(v: View) {
    setView(v);
    setPages([""]);
    setRows([]);
    setLoading(true);
    setOpenId(null);
    setNavOpen(false);
    setSearch("");
    setQuery("");
    if (v.kind === "desk") loadStats();
  }

  const turnPage = (stack: (p: string[]) => string[]) => {
    setLoading(true);
    setPages(stack);
  };

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setReload((n) => n + 1);
    if (!listed || view.kind === "category") setView({ kind: "inbox" });
    setPages([""]);
    setOpenId(null);
    setSearch(query.trim());
  }

  async function act(ids: string[], action: string, labelId?: string): Promise<string[]> {
    try {
      const res = await api<{ done: string[]; failed: string[]; error: string | null }>("/api/threads/actions", {
        method: "POST",
        body: { ids, action, labelId },
      });
      if (res.failed.length) setNotice({ text: `${res.failed.length} could not be changed. ${res.error ?? ""}`, error: true });
      else if (action === "archive") {
        setNotice({
          text: `Archived ${res.done.length}.`,
          undo: () => {
            setNotice(null);
            act(res.done, "unarchive");
          },
        });
      }
      if (action === "archive" && openId && res.done.includes(openId)) setOpenId(null);
      setReload((n) => n + 1);
      loadStats();
      return res.done;
    } catch (e) {
      fail(e);
      return [];
    }
  }

  async function setCategories(threadId: string, categories: Category[] | null) {
    const res = await api<{ classification: StoredClassification }>(`/api/threads/${encodeURIComponent(threadId)}/classification`, {
      method: "PUT",
      body: { categories },
    });
    applyClassifications({ [threadId]: res.classification });
    loadStats();
    return res.classification;
  }

  function toggleTheme() {
    const value = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = value;
    try {
      localStorage.setItem("desk-theme", value);
    } catch {
      // Private windows may refuse storage; the theme still applies for this visit.
    }
  }

  const open = (id: string) => {
    if (!listed) setView({ kind: "inbox" });
    setOpenId(id);
  };

  return (
    <div className={`shell${openId ? " reading" : ""}`}>
      <Sidebar
        view={view}
        go={go}
        open={navOpen}
        close={() => setNavOpen(false)}
        labels={labels}
        stats={stats}
        email={email}
        demo={demo}
        reloadLabels={loadLabels}
        fail={fail}
      />
      <header className="topbar">
        <button className="icon menu" onClick={() => setNavOpen(true)} aria-label="Open navigation">
          <Menu size={18} />
        </button>
        <form className="search" onSubmit={submitSearch} role="search">
          <Search size={16} aria-hidden />
          <input
            ref={searchBox}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={demo ? "Search mail" : "Search mail (from:, subject:, has:attachment)"}
            aria-label="Search mail"
          />
        </form>
        <span className="engine" title={ai === "claude" ? "Claude sorts and drafts" : "Claude is not in use for this mailbox"}>
          {sorting ? "Sorting new mail…" : ai === "claude" ? "Sorting with Claude" : "Sorting with keyword rules"}
        </span>
        <button
          className="icon refresh"
          disabled={sorting}
          onClick={() => {
            setSorting(true);
            sync();
          }}
          title="Check for new mail"
          aria-label="Check for new mail"
        >
          <RefreshCw size={17} />
        </button>
        <button className="icon" onClick={toggleTheme} aria-label="Switch between light and dark mode">
          <Sun size={18} className="on-dark" />
          <Moon size={18} className="on-light" />
        </button>
      </header>

      {notice && (
        <div className={`toast${notice.error ? " error" : ""}`} role={notice.error ? "alert" : "status"}>
          <span>{notice.text}</span>
          {notice.undo && (
            <button className="link" onClick={notice.undo}>
              Undo
            </button>
          )}
          <button className="link" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      {view.kind === "desk" ? (
        <Dashboard stats={stats} sorting={sorting} open={open} />
      ) : view.kind === "settings" ? (
        <Settings demo={demo} fail={fail} changed={loadStats} />
      ) : (
        <>
          <MailList
            title={
              search
                ? `Results for “${search}”`
                : // A label may have been renamed since it was opened.
                  ((view.kind === "label" && labels.find((l) => l.id === view.id)?.name) || viewTitle(view))
            }
            rows={rows}
            loading={loading}
            openId={openId}
            open={setOpenId}
            act={act}
            labels={labels}
            sortRows={(ids) => classify(ids, true).then(() => void loadStats()).catch(fail)}
            setCategory={async (ids, category) => {
              try {
                for (const id of ids) await setCategories(id, [category]);
              } catch (e) {
                fail(e);
              }
            }}
            pageNumber={pages.length}
            prev={pages.length > 1 ? () => turnPage((p) => p.slice(0, -1)) : null}
            next={next ? () => turnPage((p) => [...p, next]) : null}
          />
          <Reader
            key={openId ?? "none"}
            id={openId}
            row={rows.find((r) => r.id === openId) ?? null}
            labels={labels}
            back={() => setOpenId(null)}
            act={act}
            classify={(id) => classify([id], true)}
            setCategories={setCategories}
            fail={fail}
            changed={() => {
              setReload((n) => n + 1);
              loadStats();
            }}
          />
        </>
      )}
    </div>
  );
}
