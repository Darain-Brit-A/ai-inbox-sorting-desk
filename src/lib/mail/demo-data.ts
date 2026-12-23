import type { Message, Thread } from "@/lib/types";

export const DEMO_ADDRESS = "you@demo.example";

const HOUR = 3_600_000;

interface Seed {
  id: string;
  subject: string;
  labels: string[];
  messages: { from: string; hoursAgo: number; body: string }[];
}

const me = `You <${DEMO_ADDRESS}>`;

const SEEDS: Seed[] = [
  {
    id: "t-launch",
    subject: "URGENT: launch page copy needs sign-off today",
    labels: ["INBOX", "UNREAD", "IMPORTANT"],
    messages: [
      { from: "Priya Raman <priya@northwind.example>", hoursAgo: 30, body: "Hi,\n\nThe launch page draft is in the shared folder. Could you review the pricing section? We agreed in Monday's meeting to drop the annual discount from the hero." },
      { from: me, hoursAgo: 26, body: "Will do. I'll get to it this afternoon." },
      { from: "Priya Raman <priya@northwind.example>", hoursAgo: 2, body: "Urgent: the deploy is scheduled for 5pm today. Please send your sign-off or changes before 3pm. Can you also confirm the support email address we are using?\n\nPriya" },
    ],
  },
  {
    id: "t-invoice",
    subject: "Invoice INV-2291 due Friday",
    labels: ["INBOX", "UNREAD"],
    messages: [{ from: "Acme Billing <billing@acme.example>", hoursAgo: 5, body: "Your invoice INV-2291 for $480.00 is due by Friday. Please arrange payment to avoid a late fee." }],
  },
  {
    id: "t-contract",
    subject: "Contract renewal terms",
    labels: ["INBOX", "IMPORTANT", "STARRED"],
    messages: [
      { from: "Daniel Okoro <daniel@harbourlegal.example>", hoursAgo: 75, body: "Attached are the renewal terms. The main change is a 60-day notice period. Could you let us know whether that works for you by next Tuesday?" },
    ],
  },
  {
    id: "t-dinner",
    subject: "Dinner on Saturday?",
    labels: ["INBOX", "UNREAD"],
    messages: [{ from: "Sam Lee <sam.lee@gmail.com>", hoursAgo: 8, body: "Hey! Are you free for dinner on Saturday? Mum says she is cooking. Let me know so she can plan." }],
  },
  {
    id: "t-newsletter",
    subject: "This week in frontend: issue 212",
    labels: ["INBOX", "UNREAD"],
    messages: [{ from: "Frontend Weekly <newsletter@frontendweekly.example>", hoursAgo: 20, body: "Your weekly digest: five articles on layout, a CSS tip, and job listings.\n\nUnsubscribe at any time." }],
  },
  {
    id: "t-sale",
    subject: "48 hours only: 40% off everything",
    labels: ["INBOX"],
    messages: [{ from: "Loom & Co <offers@loomco.example>", hoursAgo: 26, body: "Huge sale! Use code SAVE40 for 40% off. Shop now. Unsubscribe or manage preferences." }],
  },
  {
    id: "t-phish",
    subject: "Your account has been suspended!!!",
    labels: ["INBOX", "UNREAD"],
    messages: [{ from: "Security Team <alert@secure-verify-login.example>", hoursAgo: 11, body: "Verify your password immediately or your account will be permanently deleted. Click here to claim access and confirm your bank details." }],
  },
  {
    id: "t-standup",
    subject: "Notes from the design review",
    labels: ["INBOX"],
    messages: [
      { from: "Mei Chen <mei@northwind.example>", hoursAgo: 50, body: "Notes from today's review: we decided to ship the new navigation in the next release. Decision: keep the old settings page for one more cycle. No action needed from you." },
    ],
  },
  {
    id: "t-statement",
    subject: "Your monthly bank statement is ready",
    labels: ["INBOX"],
    messages: [{ from: "Meridian Bank <no-reply@meridianbank.example>", hoursAgo: 100, body: "Your statement for last month is ready to view in online banking." }],
  },
  {
    id: "t-proposal",
    subject: "Proposal for the spring campaign",
    labels: ["SENT"],
    messages: [{ from: me, hoursAgo: 130, body: "Hi Jordan,\n\nHere is the proposal for the spring campaign. Could you send your thoughts when you have a moment?" }],
  },
  {
    id: "t-interview",
    subject: "Interview schedule for the analyst role",
    labels: ["INBOX"],
    messages: [
      { from: "Ana Ruiz <ana@northwind.example>", hoursAgo: 55, body: "Can you take the Thursday 2pm interview slot? The candidate's CV is in the folder." },
      { from: me, hoursAgo: 53, body: "Yes, I can do Thursday." },
    ],
  },
  {
    id: "t-offsite",
    subject: "Offsite: pick a date",
    labels: ["INBOX"],
    messages: [{ from: "Tom Becker <tom@northwind.example>", hoursAgo: 140, body: "Please reply with your preferred offsite date by end of week. Options are the 14th or the 21st." }],
  },
];

export function demoThreads(now = Date.now()): Thread[] {
  return SEEDS.map((seed) => ({
    id: seed.id,
    messages: seed.messages.map((m, i): Message => {
      const mine = m.from === me;
      const last = i === seed.messages.length - 1;
      const labels = mine ? ["SENT"] : seed.labels.filter((l) => l !== "SENT" && (last || l !== "UNREAD"));
      // Thread-level labels such as INBOX apply to the whole conversation.
      if (mine && seed.labels.includes("INBOX")) labels.push("INBOX");
      return {
        id: `${seed.id}-${i + 1}`,
        from: m.from,
        to: mine ? "Jordan Park <jordan@client.example>" : me,
        cc: "",
        replyTo: "",
        attachments:
          seed.id === "t-contract" ? [{ name: "Renewal terms.pdf", mimeType: "application/pdf", size: 184_320 }] : [],
        date: now - m.hoursAgo * HOUR,
        subject: i === 0 ? seed.subject : `Re: ${seed.subject}`,
        body: m.body,
        snippet: m.body.replace(/\s+/g, " ").slice(0, 140),
        labelIds: labels,
        messageIdHeader: `<${seed.id}-${i + 1}@demo.example>`,
        references: "",
      };
    }),
  }));
}
