# Sorting Desk

An AI-assisted inbox: Gmail conversations sorted into categories, with priority signals, summaries, reply drafting, labels and a daily dashboard.

## Quick start (sample mailbox, no accounts needed)

Requires Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env.local      # DEMO_MODE=true is already set
npm run dev
```

Open http://localhost:3000 and choose **Try the sample mailbox**. Each visit gets its own made-up mailbox; every action works against it.

## How to use

### 1. Sign in
Choose **Connect Gmail** (after the setup below) or **Try the sample mailbox**. The first load sorts your recent mail, which can take a moment.

### 2. Start on Today
The dashboard shows unread, urgent, awaiting your reply, follow-ups and important conversations, plus deadlines and recent mail. Click any item to open it.

### 3. Work through your mail
- **Inbox**, **Starred**, your labels and each category are in the sidebar. On a phone, open it with the menu button.
- **Search** from the top bar. With Gmail you can use operators such as `from:`, `subject:` and `has:attachment`.
- New mail is checked every two minutes while the page is visible, and the tab title shows the unread count. The circular arrows button checks straight away. Desktop notifications for urgent mail can be turned on in **Settings**.
- The arrows under the list move between pages.
- A red-and-blue striped edge marks urgent mail. Tags show deadlines and mail that needs a reply.

### 4. Read and understand
Open a conversation to see the messages and the insights panel (beside them on a wide screen, below on a narrow one):
- **Priority** says why it needs attention.
- **Summarise conversation** lists the purpose, key information, decisions, deadlines and requested actions.
- Attachments are listed by name and size (open the files in Gmail). Quoted earlier messages are folded away.
- **Categories:** click one to add or remove it. **Restore the original** undoes your changes.

### 5. Reply
1. Pick a tone and, if you like, say what the reply should cover.
2. Choose **Draft reply** or **Short reply**, or write your own and choose **Improve my draft**.
3. Edit the text, then choose **Save draft**.
4. Open Gmail to check and send it. This app never sends mail.

### 6. Organise
- **Done** clears a conversation from your queues until someone writes again. **Snooze** does the same until tomorrow, three days or a week, at 9 a.m. Both change only what this app shows, not Gmail.
- Archive, star, mark read or unread, and add or remove labels from the conversation toolbar.
- Tick several conversations to archive, mark, star, label, re-sort or set a category for all of them at once. **Undo** appears after archiving.
- Create a label with **+** next to *Labels*. The icons beside a label rename or delete it; your emails are kept.
- In **Settings** you can auto-archive promotions, newsletters, low priority or spam. It is off until you turn it on, and each action has an Undo.

### 7. Keyboard shortcuts
| Key | Action |
| --- | --- |
| `j` / `k` | Next / previous conversation |
| `e` | Archive the open conversation |
| `s` | Star or unstar |
| `/` | Search |
| `Esc` | Close the conversation |

### 8. Leave
**Sign out** keeps your categories and settings for next time. **Disconnect** also revokes Google access and erases everything stored for your account.

## Put a sample copy online

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Darain-Brit-A/ai-inbox-sorting-desk)

[render.yaml](render.yaml) sets up a free Render web service with only the made-up sample mailbox. It needs a Render account. The free service sleeps when idle and forgets its data on restart. Do not add real Gmail credentials to it without a persistent disk.

## Connect real Gmail

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Gmail API**.
2. Configure the OAuth consent screen. Add the scopes `openid`, `email`, `https://www.googleapis.com/auth/gmail.modify`, and add yourself as a test user.
3. Create an **OAuth client ID** of type *Web application* with redirect URI `http://localhost:3000/api/auth/google/callback`.
4. In `.env.local` set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `TOKEN_ENCRYPTION_KEY`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

`gmail.modify` is a Google *restricted* scope. Test users can use it straight away; publishing the app to others requires Google's verification and security assessment.

## Turn on Claude

Set `ANTHROPIC_API_KEY` in `.env.local`. The model defaults to `claude-opus-5-6` (`ANTHROPIC_MODEL` overrides it). Requests use structured output and server-side refusal fallbacks.

The sample mailbox stays on keyword rules unless you also set `DEMO_AI=true`, because anyone can open it without signing in.

Without a key the app uses **keyword rules** for classification and summaries and a template for replies. The top bar says which is active. If Claude fails while sorting, the rules take over and a warning is shown.

With a key, conversation text is sent to Anthropic. Check that this fits your privacy obligations before connecting a mailbox. Each newly sorted conversation costs API tokens.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Public origin. Used for the OAuth redirect and the cross-site request check, so open the app at exactly this address |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth client |
| `TOKEN_ENCRYPTION_KEY` | 32 bytes, base64; encrypts OAuth tokens at rest |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Claude (optional) |
| `DEMO_MODE` | `true` offers the sample mailbox. Set `false` in production |
| `DEMO_AI` | `true` lets the sample mailbox use your Claude key. Leave it off on a public copy, or any visitor can spend your credits |
| `DATABASE_PATH` | SQLite file, default `./data/desk.db` |

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` then `npm start` | Production build and server |
| `npm test` | Unit and route tests (Vitest) |
| `npm run test:e2e` | Browser tests against the sample mailbox (Playwright, needs Google Chrome) |
| `npm run lint`, `npm run typecheck` | Static checks |

## Safety rules the code enforces

- There is **no code path that sends or permanently deletes email**. Replies are saved as Gmail drafts.
- When Claude is configured but fails, keyword results are provisional: they never trigger auto-archive and are retried.
- Auto-archive is off until you tick a category in Settings. Only promotions, newsletters, low priority and spam are eligible; starred, urgent and important conversations stay. Each automatic archive is listed with an Undo.
- Manual category changes are never overwritten by re-sorting, and the original can be restored.
- Deleting a label asks first and keeps the emails.
- Passwords are never seen or stored. Sign-in is OAuth with PKCE and a state check.
- Google tokens are encrypted with AES-256-GCM; session cookies are HTTP-only and stored hashed.
- Scripts run only with a per-request nonce (Content Security Policy), and email is shown as plain text only. Draft recipients and subjects come from the conversation, never from the model.
- With any auto-archive rule on, Claude sorts one conversation per request, so one email cannot steer how another is filed (this costs more tokens). Without rules, up to 20 share a request.
- Email text is marked as untrusted in prompts, the model has no tools, and its output is validated against a schema.
- Text a sender controls is parsed in linear time, so one crafted email cannot freeze the app. Request bodies are capped at 300 KB.
- The sample mailbox needs no account, so it is limited: keyword rules only by default, at most 500 copies, 50 labels each.

**Disconnect** revokes Google access and erases that account's stored data. **Sign out** keeps it for next time.

## Architecture

Next.js 16 (App Router), React 19, TypeScript, SQLite through Node's built-in `node:sqlite`.

```
src/app/api/        route handlers (auth, threads, classify, labels, settings, dashboard)
src/components/     inbox UI
src/lib/google/     OAuth and token refresh
src/lib/mail/       MailProvider interface: Gmail REST and the sample mailbox
src/lib/ai/         Claude calls and the keyword-rule fallback
src/lib/server/     database, sessions, encryption, triage and auto-archive
src/lib/insights.ts priority signals and dashboard figures
```

Database tables: `users`, `sessions`, `threads` (headers and preview only), `classifications` (AI result and your override kept apart), `summaries`, `drafts` (Gmail draft ids only), `settings`, `auto_actions`. Message bodies are not stored for Gmail accounts.

## How the priority signals work

- **Awaiting your reply:** someone else wrote last and the message expects an answer. **Unanswered** after 24 hours.
- **Follow-up:** you wrote last and have had nothing back for 3 days (sent mail from the past 30 days is checked).
- Dashboard figures and category views cover the latest 50 inbox conversations and up to 50 sent ones from the past 30 days, refreshed each time the app opens, plus anything you browse afterwards. Unread is Gmail's own inbox count.

## Limits

- Automated tests stand in for Google and Anthropic with mocks. Verify against your own accounts after adding credentials.
- One server process: rate limiting is in memory and the database is a local file. Serverless hosting needs a shared database and limiter.
- "Incoming" mail is sorted when you open the app or browse; there is no Gmail push subscription.
- Classification reads up to 4,000 characters per conversation (newest first); summaries up to 200,000, replies 60,000.
- Attachments are not read. Search in the sample mailbox ignores Gmail operators.
