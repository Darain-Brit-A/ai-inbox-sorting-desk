import { DEMO_ADDRESS } from "@/lib/mail/demo-data";
import { env } from "@/lib/server/env";
import { AppError } from "@/lib/server/errors";
import type { Classification, Summary, Thread } from "@/lib/types";
import { classifyWithClaude, replyWithClaude, summarizeWithClaude, type ReplyOptions } from "./claude";
import { classifyByRules, replyByRules, rewriteByRules, summarizeByRules } from "./rules";

export type AiSource = "claude" | "rules";
export const aiSource = (address: string): AiSource => (env.claudeFor(address === DEMO_ADDRESS) ? "claude" : "rules");

/**
 * If Claude fails during classification we fall back to rules and say so.
 */
export async function classify(
  threads: Thread[],
  myAddress: string,
): Promise<{ results: Map<string, { result: Classification; source: AiSource }>; warning: string | null }> {
  const results = new Map<string, { result: Classification; source: AiSource }>();
  let warning: string | null = null;
  if (aiSource(myAddress) === "claude" && threads.length) {
    try {
      for (const { id, ...result } of await classifyWithClaude(threads, myAddress)) {
        const categories = [...new Set(result.categories)].slice(0, 3);
        if (categories.length) results.set(id, { result: { ...result, categories }, source: "claude" });
      }
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      warning = `${error.message} Sorted with keyword rules instead.`;
    }
  }
  for (const t of threads) {
    if (!results.has(t.id)) results.set(t.id, { result: classifyByRules(t, myAddress), source: "rules" });
  }
  return { results, warning };
}

export async function summarize(thread: Thread, myAddress: string): Promise<Summary & { source: AiSource }> {
  if (aiSource(myAddress) === "claude") return { ...(await summarizeWithClaude(thread)), source: "claude" };
  return { ...summarizeByRules(thread), source: "rules" };
}

export async function reply(thread: Thread, myAddress: string, opts: ReplyOptions) {
  if (aiSource(myAddress) === "claude") return { draft: await replyWithClaude(thread, myAddress, opts), source: "claude" as const };
  const draft = opts.draft ? rewriteByRules(opts.draft) : replyByRules(thread, myAddress, opts.tone, opts.length);
  return { draft, source: "rules" as const };
}
