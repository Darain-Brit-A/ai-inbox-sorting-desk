export const CATEGORIES = [
  "important",
  "urgent",
  "work",
  "personal",
  "financial",
  "promotions",
  "newsletters",
  "follow_up",
  "low_priority",
  "spam",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  important: "Important",
  urgent: "Urgent",
  work: "Work",
  personal: "Personal",
  financial: "Financial",
  promotions: "Promotions",
  newsletters: "Newsletters",
  follow_up: "Follow-up required",
  low_priority: "Low priority",
  spam: "Spam or suspicious",
};

export const TONES = ["professional", "friendly", "concise", "formal", "apologetic", "assertive"] as const;
export type Tone = (typeof TONES)[number];

export interface Classification {
  categories: Category[];
  needsReply: boolean;
  requestsAction: boolean;
  deadline: string | null;
  reason: string;
}

export interface Summary {
  purpose: string;
  keyPoints: string[];
  decisions: string[];
  deadlines: string[];
  actions: string[];
}

export interface Attachment {
  name: string;
  mimeType: string;
  size: number;
}

export interface Message {
  id: string;
  from: string;
  to: string;
  cc: string;
  replyTo: string;
  attachments: Attachment[];
  date: number;
  subject: string;
  body: string;
  snippet: string;
  labelIds: string[];
  messageIdHeader: string;
  references: string;
}

export interface Thread {
  id: string;
  messages: Message[];
}

/** One row of the inbox list: the newest state of a conversation. */
export interface ThreadMeta {
  id: string;
  subject: string;
  from: string;
  date: number;
  snippet: string;
  messageCount: number;
  lastMessageId: string;
  lastFromMe: boolean;
  unread: boolean;
  starred: boolean;
  important: boolean;
  inInbox: boolean;
  labelIds: string[];
}

export interface StoredClassification extends Classification {
  source: "claude" | "rules";
  overridden: boolean;
  aiCategories: Category[];
  /** A newer message has arrived since this was sorted. */
  stale?: boolean;
}

/** Set aside by the owner: `until` is null for "done", or when a snooze ends. */
export interface Triage {
  until: number | null;
}

export interface ThreadRow extends ThreadMeta {
  classification: StoredClassification | null;
  /** Cleared again when a newer message arrives or the snooze ends. */
  handled?: Triage | null;
}

export interface Label {
  id: string;
  name: string;
  type: "system" | "user";
}
