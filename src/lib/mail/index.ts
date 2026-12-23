import type { User } from "@/lib/server/session";
import { DemoProvider } from "./demo";
import { GmailProvider } from "./gmail";
import type { MailProvider } from "./provider";

export function mailFor(user: User): MailProvider {
  return user.kind === "demo" ? new DemoProvider(user.id) : new GmailProvider(user.id, user.email);
}
