import { z } from "zod";
import { AppError } from "@/lib/server/errors";
import { readBody, route } from "@/lib/server/http";
import { getClassification, setUserCategories } from "@/lib/server/store";
import { CATEGORIES } from "@/lib/types";

/** `categories: null` restores what the classifier originally said. */
const Body = z.object({ categories: z.array(z.enum(CATEGORIES)).max(CATEGORIES.length).nullable() });

export const PUT = route<{ id: string }>(async (req, user, { id }) => {
  const { categories } = await readBody(req, Body);
  if (!setUserCategories(user.id, id, categories)) throw new AppError("Sort this conversation first.", 404, "not_found");
  return { classification: getClassification(user.id, id) };
});
