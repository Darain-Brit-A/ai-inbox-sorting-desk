import { isLive, isMine } from "@/lib/mail/mime";
import type { Category, Classification, Message, Summary, Thread, Tone } from "@/lib/types";

/** Keyword rules used when no Claude API key is configured, or the API is unavailable. */

const sentences = (text: string) =>
  text
    // Greeting lines ("Hi Sam,") carry no information.
    // [ \t], not \s: with \s a run of blank lines takes minutes to get through.
    .replace(/^[ \t]*(hi|hello|hey|dear)\b[^\n]{0,40}[,!]?[ \t\r]*$/gim, "")
    .replace(/^[ \t]*(hi|hello|hey|dear)\b( +[\w.]+){0,2} *[,!]/gim, "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);

const DEADLINE =
  /\b(?:(?:by|before|due|until|deadline:?)\s+(?:by\s+)?(?:today|tonight|tomorrow|eod|end of (?:day|week|month)|(?:next\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2}(?::\d{2})?\s?(?:am|pm)|the \d{1,2}(?:st|nd|rd|th)|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)|due (?:today|tomorrow))\b/i;
const REQUEST = /\b(can you|could you|would you|please|let (?:me|us) know|kindly|need you to|are you)\b|\?/i;

export function incoming(thread: Thread, myAddress: string): Message[] {
  return thread.messages.filter((m) => isLive(m) && !isMine(m, myAddress));
}

export function classifyByRules(thread: Thread, myAddress: string): Classification {
  const theirs = incoming(thread, myAddress);
  const sent = thread.messages.filter(isLive);
  const last = theirs[theirs.length - 1] ?? sent[sent.length - 1] ?? thread.messages[0];
  const lastIsMine = sent[sent.length - 1]?.id !== last.id || theirs.length === 0;
  const from = last.from.toLowerCase();
  const text = `${thread.messages[0].subject}\n${last.body}`.toLowerCase();

  const spam = /verify your (password|account)|account (has been )?suspended|claim (your|access)|bank details|lottery|wire transfer/.test(text);
  const bulk = /unsubscribe|manage preferences/.test(text) || /no-?reply|newsletter|offers@|marketing/.test(from);
  const newsletter = !spam && /newsletter|digest|issue \d+|weekly/.test(`${from} ${text}`) && bulk;
  const promo = !spam && !newsletter && /\bsale\b|% off|discount code|use code|limited time|shop now/.test(text);
  const financial = /invoice|payment|receipt|statement|billing|refund|\$\d/.test(text) && !spam && !promo;
  const automated = bulk || spam;

  const deadline = automated ? null : (last.body.match(DEADLINE)?.[0] ?? null);
  const requestsAction = !automated && !lastIsMine && REQUEST.test(last.body);
  const urgent = !automated && (/\burgent\b|\basap\b|immediately/.test(text) || (requestsAction && /\btoday\b/.test(text)) || /\b(today|tonight)\b/i.test(deadline ?? ""));
  const personal = /@(gmail|yahoo|outlook|hotmail|icloud)\./.test(from) && !automated;
  const work = !automated && !personal && /meeting|review|project|proposal|contract|release|deploy|interview|campaign|offsite|client/.test(text);

  const categories: Category[] = [];
  if (spam) categories.push("spam");
  if (urgent) categories.push("urgent");
  if (!automated && (last.labelIds.includes("IMPORTANT") || /contract|sign-?off|deadline/.test(text))) categories.push("important");
  if (financial) categories.push("financial");
  if (work) categories.push("work");
  if (personal) categories.push("personal");
  if (newsletter) categories.push("newsletters");
  if (promo) categories.push("promotions");
  if (requestsAction) categories.push("follow_up");
  if (categories.length === 0 || newsletter || promo) categories.push("low_priority");

  const reason = spam
    ? "Asks for credentials or payment details with alarming language."
    : urgent
      ? "Mentions urgency or a deadline today."
      : requestsAction
        ? "Asks you something and has no reply yet."
        : bulk
          ? "Looks like bulk or automated mail."
          : "Matched by keyword rules.";

  return { categories: [...new Set(categories)].slice(0, 3), needsReply: requestsAction, requestsAction, deadline, reason };
}

export function summarizeByRules(thread: Thread): Summary {
  // Your unsent draft is not part of what was said.
  const live = thread.messages.filter(isLive);
  const all = live.flatMap((m) => sentences(m.body));
  const pick = (pattern: RegExp) => [...new Set(all.filter((s) => pattern.test(s)))].slice(0, 5);
  const last = sentences(live[live.length - 1]?.body ?? "");
  return {
    purpose: thread.messages[0].subject,
    keyPoints: [...new Set([sentences(thread.messages[0].body)[0], ...last.slice(0, 2)].filter(Boolean))],
    decisions: pick(/\b(decided|agreed|decision|approved|confirmed)\b/i),
    deadlines: pick(DEADLINE),
    actions: pick(/\b(can you|could you|please|let (me|us) know|need you to)\b/i),
  };
}

/** The given name of the first address in a header, for a greeting. */
function firstName(header: string) {
  const name = header.match(/^\s*"([^"]*)"/)?.[1] ?? header.split("<")[0];
  const [before, after] = name.split(",");
  // "Doe, Jane" is written family name first.
  const given = after?.trim() && !before.trim().includes(" ") ? after : before;
  const first = given.trim().split(/\s+/)[0];
  return first && !first.includes("@") ? first : "there";
}

const OPENERS: Record<Tone, string> = {
  professional: "Thank you for your message.",
  friendly: "Thanks so much for getting in touch!",
  concise: "Thanks.",
  formal: "Thank you for your correspondence.",
  apologetic: "Apologies for the delay in getting back to you.",
  assertive: "Thanks for this. Here is where I stand.",
};

export function replyByRules(thread: Thread, myAddress: string, tone: Tone, length: "short" | "standard"): string {
  const live = thread.messages.filter(isLive);
  const last = live[live.length - 1] ?? thread.messages[0];
  // You wrote last, so this chases the person you wrote to.
  const followUp = isMine(last, myAddress);
  const name = firstName(followUp ? last.to : last.from);
  const subject = thread.messages[0].subject;
  const middle = followUp
    ? `Just following up on "${subject}". ${length === "short" ? "Any news?" : "Could you let me know where things stand? [Add any detail here]"}`
    : `${OPENERS[tone]} ${
        length === "short"
          ? "Noted - I'll come back to you shortly."
          : `I've read your note about "${subject}" and will follow up with the details shortly. [Add your answer here]`
      }`;
  const greeting = `${tone === "formal" ? "Dear" : "Hi"} ${name},`;
  return `${greeting}\n\n${middle}\n\n${tone === "formal" ? "Yours sincerely," : "Best regards,"}`;
}

export function rewriteByRules(draft: string): string {
  return draft
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim().replace(/\bi\b/g, "I").replace(/^([a-z])/, (c) => c.toUpperCase()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
