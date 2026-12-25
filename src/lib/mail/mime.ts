import type { Attachment, Message, Thread, ThreadMeta } from "@/lib/types";

export interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPart[];
}
export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", zwnj: "",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…",
  bull: "•", middot: "·", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, e: string) => {
    if (e[0] !== "#") return Object.hasOwn(ENTITIES, e.toLowerCase()) ? ENTITIES[e.toLowerCase()] : match;
    const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

/** HTML mail becomes plain text, so no markup, scripts or tracking pixels reach the page. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      // Comments first: a ">" inside one would otherwise leave half of it on screen.
      // Every pattern here must stay linear: the sender chooses this text.
      .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
      .replace(/<(style|script|title)\b[\s\S]*?(?:<\/\1>|$)/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
      .replace(/<[^<>]*>/g, ""),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

/** Mail is not always UTF-8; unknown charset names fall back to it. */
function decodeBytes(bytes: Buffer, charset: string | undefined): string {
  try {
    return new TextDecoder(charset || "utf-8").decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}

/** RFC 2047 encoded words, e.g. =?ISO-8859-1?Q?Andr=E9?= */
export function decodeWords(value: string): string {
  return value
    .replace(/(\?=)\s+(?==\?)/g, "$1")
    .replace(/=\?([^?*]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/gi, (_m, charset: string, encoding: string, text: string) => {
      const bytes =
        encoding.toLowerCase() === "b"
          ? Buffer.from(text, "base64")
          : Buffer.from(
              text.replace(/_/g, " ").replace(/=([0-9a-f]{2})/gi, (_h, hex: string) => String.fromCharCode(parseInt(hex, 16))),
              "latin1",
            );
      return decodeBytes(bytes, charset);
    });
}

const partHeader = (part: GmailPart, name: string) =>
  part.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";

function findAttachments(part: GmailPart | undefined): Attachment[] {
  if (!part) return [];
  if (part.filename) {
    return [{ name: decodeWords(part.filename), mimeType: part.mimeType ?? "", size: part.body?.size ?? 0 }];
  }
  return (part.parts ?? []).flatMap(findAttachments);
}

function findBody(part: GmailPart | undefined, mime: string): string | null {
  if (!part) return null;
  if (part.mimeType === mime && part.body?.data && !part.filename) {
    const charset = partHeader(part, "content-type").match(/charset="?([\w.:-]+)/i)?.[1];
    return decodeBytes(Buffer.from(part.body.data, "base64url"), charset);
  }
  for (const child of part.parts ?? []) {
    const found = findBody(child, mime);
    if (found !== null) return found;
  }
  return null;
}

const rawHeader = (msg: GmailMessage, name: string) => partHeader(msg.payload ?? {}, name.toLowerCase());

export const header = (msg: GmailMessage, name: string) => decodeWords(rawHeader(msg, name));

/**
 * Splits before decoding, and quotes any decoded name that has punctuation, so
 * an encoded name can never pass itself off as an extra address.
 */
function addressHeader(msg: GmailMessage, name: string): string {
  // Far longer than real recipient lists, and short enough that parsing stays quick.
  return splitAddresses(rawHeader(msg, name).slice(0, 20_000))
    .map((entry) => {
      const parts = entry.trim().match(/^(.*?)\s*(<[^>]+>)$/);
      if (!parts) return entry.includes("=?") ? decodeWords(entry.trim()).replace(/[<>,"]/g, " ") : entry.trim();
      if (!parts[1].includes("=?")) return entry.trim();
      const shown = decodeWords(parts[1].replace(/^"|"$/g, "")).replace(/[\r\n]+/g, " ");
      return `${/[",<>@\\]/.test(shown) ? `"${shown.replace(/["\\]/g, "\\$&")}"` : shown} ${parts[2]}`;
    })
    .filter(Boolean)
    .join(", ");
}

export function parseMessage(msg: GmailMessage): Message {
  const plain = findBody(msg.payload, "text/plain");
  const html = plain === null ? findBody(msg.payload, "text/html") : null;
  const snippet = decodeEntities(msg.snippet ?? "");
  return {
    id: msg.id,
    from: addressHeader(msg, "From"),
    to: addressHeader(msg, "To"),
    cc: addressHeader(msg, "Cc"),
    replyTo: addressHeader(msg, "Reply-To"),
    attachments: findAttachments(msg.payload),
    date: Number(msg.internalDate ?? 0),
    subject: header(msg, "Subject") || "(no subject)",
    body: plain ?? (html !== null ? htmlToText(html) : snippet),
    snippet,
    labelIds: msg.labelIds ?? [],
    messageIdHeader: header(msg, "Message-ID"),
    references: header(msg, "References"),
  };
}

export function addressOf(from: string): string {
  return (from.replace(/"(?:\\.|[^"\\])*"/g, "").match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
}

/** Unsent drafts and trashed messages are not part of the conversation. */
export const isLive = (m: Message) => !m.labelIds.includes("DRAFT") && !m.labelIds.includes("TRASH");

export function isMine(m: Message, myAddress: string): boolean {
  return m.labelIds.includes("SENT") || addressOf(m.from) === myAddress.toLowerCase();
}

export function toMeta(thread: Thread, myAddress: string): ThreadMeta {
  const sent = thread.messages.filter(isLive);
  const messages = sent.length ? sent : thread.messages;
  const last = messages[messages.length - 1];
  const labels = [...new Set(messages.flatMap((m) => m.labelIds))];
  const lastFromMe = isMine(last, myAddress);
  return {
    id: thread.id,
    subject: messages[0].subject,
    from: last.from,
    date: last.date,
    snippet: last.snippet,
    messageCount: messages.length,
    lastMessageId: last.id,
    lastFromMe,
    unread: labels.includes("UNREAD"),
    starred: labels.includes("STARRED"),
    important: labels.includes("IMPORTANT"),
    inInbox: labels.includes("INBOX"),
    labelIds: labels,
  };
}

/** Header values must stay on one line, or they could inject extra headers (e.g. Bcc). */
const oneLine = (value: string) => value.replace(/[\r\n]+/g, " ").trim();

const encodeWord = (value: string) =>
  /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;

/** Splits on commas that are outside quotes and angle brackets ("Doe, Jane" is one name). */
function splitAddresses(value: string): string[] {
  return value.match(/(?:"(?:\\.|[^"\\])*"|<[^>]*>|[^,"<])+/g) ?? [];
}

function encodeAddressList(value: string): string {
  return splitAddresses(oneLine(value))
    .map((entry) => {
      const parts = entry.trim().match(/^(.*?)\s*(<[^>]+>)$/);
      if (!parts) return entry.trim();
      const name = parts[1].replace(/^"|"$/g, "").replace(/\\(.)/g, "$1").trim();
      if (!name) return parts[2];
      const shown = /^[\x20-\x7e]*$/.test(name) ? `"${name.replace(/["\\]/g, "\\$&")}"` : encodeWord(name);
      return `${shown} ${parts[2]}`;
    })
    .filter(Boolean)
    .join(", ");
}

export function buildRawMessage(input: {
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
}): string {
  const headers = [
    `To: ${encodeAddressList(input.to)}`,
    `Subject: ${encodeWord(oneLine(input.subject))}`,
    ...(input.inReplyTo ? [`In-Reply-To: ${oneLine(input.inReplyTo)}`] : []),
    ...(input.references ? [`References: ${oneLine(input.references)}`] : []),
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ];
  const body = Buffer.from(input.body, "utf8").toString("base64").replace(/.{76}/g, "$&\r\n");
  return Buffer.from(`${headers.join("\r\n")}\r\n\r\n${body}`, "utf8").toString("base64url");
}
