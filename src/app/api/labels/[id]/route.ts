import { z } from "zod";
import { mailFor } from "@/lib/mail";
import { AppError } from "@/lib/server/errors";
import { readBody, route } from "@/lib/server/http";
import type { MailProvider } from "@/lib/mail/provider";

async function userLabel(mail: MailProvider, id: string) {
  const label = (await mail.listLabels()).find((l) => l.id === id);
  if (!label || label.type !== "user") throw new AppError("Only your own labels can be changed.", 404, "not_found");
}

export const PATCH = route<{ id: string }>(async (req, user, { id }) => {
  const { name } = await readBody(req, z.object({ name: z.string().trim().min(1).max(100) }));
  const mail = mailFor(user);
  await userLabel(mail, id);
  return { label: await mail.renameLabel(id, name) };
});

export const DELETE = route<{ id: string }>(async (req, user, { id }) => {
  await readBody(req, z.object({ confirm: z.literal(true) }));
  const mail = mailFor(user);
  await userLabel(mail, id);
  await mail.deleteLabel(id);
});
