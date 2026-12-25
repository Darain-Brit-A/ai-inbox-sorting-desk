import { Desk } from "@/components/Desk";
import { SignIn } from "@/components/SignIn";
import { aiSource } from "@/lib/ai";
import { env } from "@/lib/server/env";
import { currentUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  not_configured: "Google sign-in is not set up yet. Add the Google variables from .env.example.",
  denied: "Gmail access was cancelled.",
  state: "The sign-in request expired. Try again.",
  scope: "Tick the Gmail permission on Google's screen so the desk can read and organise mail.",
  oauth: "Google sign-in failed. Try again.",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await currentUser();
  if (user) return <Desk email={user.email} demo={user.kind === "demo"} ai={aiSource(user.email)} />;
  const { error } = await searchParams;
  return <SignIn googleReady={env.googleConfigured} demo={env.demoEnabled} error={error ? ERRORS[error] : undefined} />;
}
