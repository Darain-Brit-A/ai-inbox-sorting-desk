"use client";

import { useState } from "react";
import { api, errorText } from "./api";

export function SignIn({ googleReady, demo, error }: { googleReady: boolean; demo: boolean; error?: string }) {
  const [message, setMessage] = useState(error);
  const [busy, setBusy] = useState(false);

  async function openDemo() {
    setBusy(true);
    try {
      await api("/api/auth/demo", { method: "POST", body: {} });
      location.assign("/");
    } catch (e) {
      setMessage(errorText(e));
      setBusy(false);
    }
  }

  return (
    <main className="signin">
      <div className="signin-card airmail">
        <h1>Sorting Desk</h1>
        <p>Your mail, sorted by what needs you: urgent items first, replies you owe, deadlines and follow-ups.</p>
        {message && (
          <p className="notice error" role="alert">
            {message}
          </p>
        )}
        <div className="signin-actions">
          {googleReady ? (
            <a className="btn primary" href="/api/auth/google">
              Connect Gmail
            </a>
          ) : (
            <p className="notice">Gmail is not configured on this server yet. See the README to add Google credentials.</p>
          )}
          {demo && (
            <button className="btn" onClick={openDemo} disabled={busy}>
              {busy ? "Opening…" : "Try the sample mailbox"}
            </button>
          )}
        </div>
        <p className="muted small">
          The desk can read, label and archive mail and save drafts. It never sends or deletes email, and never asks for your
          password.
        </p>
      </div>
    </main>
  );
}
