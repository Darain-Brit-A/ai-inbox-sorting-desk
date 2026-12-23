"use client";

import { Archive, ArrowLeft, Mail, Paperclip, Star } from "lucide-react";
import { useEffect, useState } from "react";
import type { Category, Label, Message, StoredClassification, Summary, ThreadRow } from "@/lib/types";
import { api } from "./api";
import { addressOf } from "@/lib/mail/mime";
import { fileSize, longDate, senderName, splitQuoted } from "./format";
import { Insights } from "./Insights";
import { ReplyAssistant } from "./ReplyAssistant";
import { TriageControls, type TriageChange } from "./Triage";

interface Props {
  id: string | null;
  row: ThreadRow | null;
  labels: Label[];
  back: () => void;
  act: (ids: string[], action: string, labelId?: string) => Promise<string[]>;
  classify: (id: string) => Promise<void>;
  setCategories: (id: string, categories: Category[] | null) => Promise<StoredClassification>;
  fail: (e: unknown) => void;
  /** Something that affects the lists or dashboard changed. */
  changed: () => void;
}

interface Detail {
  messages: Message[];
  meta: ThreadRow;
  summary: (Summary & { source: string }) | null;
  hasDraft: boolean;
}

function MessageBody({ text }: { text: string }) {
  const [fresh, quoted] = splitQuoted(text);
  return (
    <>
      <div className="body">{fresh}</div>
      {quoted && (
        <details>
          <summary className="muted small">Earlier messages quoted in this email</summary>
          <div className="body muted">{quoted}</div>
        </details>
      )}
    </>
  );
}

export function Reader({ id, row, labels, back, act, classify, setCategories, fail, changed }: Props) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!id) return;
    let live = true;
    api<Detail>(`/api/threads/${encodeURIComponent(id)}`)
      .then((d) => live && setDetail(d))
      .catch((e) => {
        if (!live) return;
        setError(true);
        fail(e);
      });
    return () => {
      live = false;
    };
    // A new message in the open conversation reloads it.
  }, [id, version, row?.lastMessageId, fail]);

  if (!id) {
    return (
      <section className="reader placeholder">
        <div className="envelope airmail" aria-hidden="true">
          <svg viewBox="0 0 112 72" preserveAspectRatio="none">
            <path d="M0 0 56 40 112 0" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </div>
        <p>Choose a conversation to read it.</p>
        <p className="small keys">
          <span>
            <kbd>j</kbd> <kbd>k</kbd> move
          </span>
          <span>
            <kbd>e</kbd> archive
          </span>
          <span>
            <kbd>s</kbd> star
          </span>
          <span>
            <kbd>/</kbd> search
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
        </p>
      </section>
    );
  }
  if (!detail) {
    return (
      <section className="reader placeholder">
        <p>{error ? "This conversation could not be opened." : "Opening conversation…"}</p>
        <button className="btn" onClick={back}>
          Back to the list
        </button>
      </section>
    );
  }

  const meta = {
    ...detail.meta,
    ...(row ?? {}),
    classification: row?.classification ?? detail.meta.classification,
    // The list row can lag behind a change made here.
    handled: detail.meta.handled,
  };
  const triage = async (body: TriageChange) => {
    try {
      await api(`/api/threads/${encodeURIComponent(id)}/triage`, { method: "PUT", body });
      changed();
      setVersion((v) => v + 1);
    } catch (e) {
      fail(e);
    }
  };
  const change = async (action: string, labelId?: string) => {
    await act([id], action, labelId);
    setVersion((v) => v + 1);
  };

  return (
    <div className="reader-wrap">
      <article className="reader" aria-label={meta.subject}>
        <div className="reader-tools">
          <button className="icon back" onClick={back} aria-label="Back to the list">
            <ArrowLeft size={18} />
          </button>
          <TriageControls handled={meta.handled} change={triage} />
          <button className="btn small" onClick={() => change("archive")} disabled={!meta.inInbox}>
            <Archive size={14} /> {meta.inInbox ? "Archive" : "Archived"}
          </button>
          {!meta.inInbox && (
            <button className="btn small" onClick={() => change("unarchive")}>
              Move to inbox
            </button>
          )}
          <button className="btn small" onClick={() => change(meta.unread ? "read" : "unread")}>
            <Mail size={14} /> Mark {meta.unread ? "read" : "unread"}
          </button>
          <button className="btn small" onClick={() => change(meta.starred ? "unstar" : "star")} aria-pressed={meta.starred}>
            <Star size={14} fill={meta.starred ? "currentColor" : "none"} /> {meta.starred ? "Starred" : "Star"}
          </button>
          {labels.length > 0 && (
            <select
              aria-label="Add or remove a label"
              value=""
              onChange={(e) => change(meta.labelIds.includes(e.target.value) ? "removeLabel" : "addLabel", e.target.value)}
            >
              <option value="" disabled>
                Labels
              </option>
              {labels.map((l) => (
                <option key={l.id} value={l.id}>
                  {meta.labelIds.includes(l.id) ? `Remove ${l.name}` : `Add ${l.name}`}
                </option>
              ))}
            </select>
          )}
        </div>
        <h2>{meta.subject}</h2>
        {detail.messages.map((m) => (
          <div className="message" key={m.id}>
            <header>
              <strong>{senderName(m.from)}</strong>
              <time className="muted small">{longDate(m.date)}</time>
              <div className="muted small ellipsis">
                {/* The address is shown so a familiar name cannot hide an unfamiliar sender. */}
                from {addressOf(m.from)} to {m.to}
              </div>
            </header>
            <MessageBody text={m.body} />
            {m.attachments?.length > 0 && (
              <ul className="attachments" aria-label="Attachments">
                {m.attachments.map((a, i) => (
                  <li key={i}>
                    <Paperclip size={13} aria-hidden /> {a.name} <span className="muted">{fileSize(a.size)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        <ReplyAssistant threadId={id} hasDraft={detail.hasDraft} fail={fail} />
      </article>
      <Insights
        key={detail.meta.lastMessageId}
        row={meta}
        initialSummary={detail.summary}
        classify={() => classify(id).then(() => setVersion((v) => v + 1))}
        setCategories={async (c) => {
          await setCategories(id, c);
          setVersion((v) => v + 1);
        }}
        fail={fail}
      />
    </div>
  );
}
