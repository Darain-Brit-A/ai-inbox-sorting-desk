import { z } from "zod";
import { mailFor } from "@/lib/mail";
import { readBody, route } from "@/lib/server/http";

const Body = z.object({ name: z.string().trim().min(1).max(100) });

export const GET = route(async (_req, user) => ({ labels: await mailFor(user).listLabels() }));

export const POST = route(async (req, user) => {
  const { name } = await readBody(req, Body);
  return { label: await mailFor(user).createLabel(name) };
});
