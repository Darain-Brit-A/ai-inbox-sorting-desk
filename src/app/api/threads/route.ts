import { mailFor } from "@/lib/mail";
import { route } from "@/lib/server/http";
import { cachedThreads, saveThreads, withClassifications } from "@/lib/server/store";
import type { Category } from "@/lib/types";

export const GET = route(async (req, user) => {
  const params = new URL(req.url).searchParams;
  const category = params.get("category");
  if (category) {
    // Category views are built from what has already been sorted.
    const threads = cachedThreads(user.id).filter((t) => t.inInbox && t.classification?.categories.includes(category as Category));
    return { threads, nextPageToken: null };
  }
  const result = await mailFor(user).listThreads({
    q: params.get("q")?.slice(0, 500) || undefined,
    labelId: params.get("label") || undefined,
    pageToken: params.get("page") || undefined,
  });
  saveThreads(user.id, result.threads);
  return { threads: withClassifications(user.id, result.threads), nextPageToken: result.nextPageToken };
});
